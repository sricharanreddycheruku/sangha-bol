// Original books must survive sample playback, competing tabs and reload recovery.
// Simulated words only, with no external speech calls. Headless and muted.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyBackup } from '../../sync.mjs';
const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'sample-shots-'))); mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'sample-races-'));
if (!resolve(dir).startsWith(resolve(tmpdir()) + sep)) throw new Error('unexpected temporary directory');
for (const file of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, file), join(dir, file));
cpSync(join(repo, 'dist'), join(dir, 'dist'), { recursive: true });
const port = process.env.PORT || '8090', base = `http://127.0.0.1:${port}/`;
const env = { ...process.env, PORT: port, SYNC_DIR: join(dir, 'data') }; delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1"; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, cwd: dir, stdio: 'ignore', windowsHide: true });
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const wait = async (fn, limit = 6000) => { const end = Date.now() + limit; do { if (await fn()) return true; await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < end); return false; };
const state = (page) => page.evaluate(() => new Promise((done, fail) => {
  const r = indexedDB.open('sangha-bol'); r.onerror = () => fail(r.error);
  r.onsuccess = () => {
    const tx = r.result.transaction(['kv', 'log']), kv = tx.objectStore('kv');
    const group = kv.get('group'), session = kv.get('session'), held = kv.get('demoBackup'), log = tx.objectStore('log').getAll();
    tx.oncomplete = () => { done({ group: group.result, log: log.result, session: session.result, held: held.result }); r.result.close(); }; tx.onerror = () => fail(tx.error);
  };
}));
const books = ({ group, log, session }) => ({ group, log, session });
const type = async (page, text) => { const input = page.locator('form.sim input'); await input.fill(text); await input.press('Enter'); await page.waitForTimeout(100); };
const home = async (page) => { if (await page.locator('.bar .hbtn').count()) await page.locator('.bar .hbtn').first().click(); await page.locator('[data-start]').waitFor(); };
const settings = async (page) => { if (!(await page.locator('.card.settings').isVisible())) await page.getByRole('button', { name: /Settings|సెట్టింగ్స్|सेटिंग्स/ }).click(); };
const play = async (page) => { await settings(page); await page.getByRole('button', { name: /Play sample meeting|నమూనా మీటింగ్ ప్లే|नमूना बैठक चलाएं/ }).first().click(); };
try {
  if (!(await wait(async () => { try { return (await fetch(base + 'healthz')).ok; } catch { return false; } }))) throw new Error('server did not start');
  browser = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--mute-audio'] });
  for (const lang of ['te', 'hi', 'en']) {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' }), errors = [];
    await context.addInitScript(() => {
      const later = window.setTimeout.bind(window); window.sampleSteps = [];
      window.setTimeout = (fn, ms, ...args) => {
        if (window.holdSampleSteps && ms >= 450 && ms <= 3200) { window.sampleSteps.push(() => fn(...args)); return 0; }
        return later(fn, window.fastSampleSteps && ms >= 450 && ms <= 3200 ? 180 : ms, ...args);
      };
    });
    const page = await context.newPage(); page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept());
    try {
      await page.goto(base + '?sim&lang=' + lang); await page.locator('[data-start]').waitFor();
      await type(page, 'start meeting'); await type(page, 'all present'); await type(page, 'next');
      await type(page, 'savings 233'); await type(page, 'yes'); await page.locator('.bigname', { hasText: 'Lakshmi' }).waitFor(); await home(page);
      const original = books(await state(page)); check(verifyBackup(original), `${lang}: the retained fixture has a verified recorded payment`);
      await page.evaluate(() => { window.fastSampleSteps = true; }); await play(page);
      check(await wait(async () => (await state(page)).held !== undefined && (await state(page)).log.length > 0), `${lang}: sample playback has created its own entries`);
      const recovering = await context.newPage(); recovering.on('pageerror', (e) => errors.push(e.message)); recovering.on('dialog', (d) => d.accept());
      await recovering.goto(base + '?sim&lang=' + lang); await recovering.locator('.turn, .home, .screen').first().waitFor();
      const stopped = await wait(async () => await page.locator('button.demobar').count() === 0, 10000);
      check(stopped, `${lang}: restoring from another tab stops the old sample script`);
      check(JSON.stringify(books(await state(recovering))) === JSON.stringify(original), `${lang}: a stale sample cannot change the restored entries or meeting position`);
      await page.screenshot({ path: join(out, `${lang}-reloaded-sample.png`), fullPage: true });
      if (await page.locator('button.demobar').count()) await page.locator('button.demobar').click();
      await home(page); await home(recovering);
      const beforeClaims = books(await state(page));
      await Promise.all([page.evaluate(() => { window.holdSampleSteps = true; }), recovering.evaluate(() => { window.holdSampleSteps = true; })]);
      await Promise.all([play(page), play(recovering)]); await page.waitForTimeout(250);
      const owners = (await Promise.all([page, recovering].map(async (p) => await p.locator('button.demobar').count()))).reduce((a, b) => a + b, 0);
      const claimed = await state(page);
      check(owners === 1, `${lang}: concurrent sample requests have exactly one owner`);
      check(claimed.held && JSON.stringify(books(claimed.held)) === JSON.stringify(beforeClaims), `${lang}: a competing sample never overwrites the original backup`);
      const owner = await page.locator('button.demobar').count() ? page : recovering;
      const other = owner === page ? recovering : page;
      await home(other); await type(other, 'start meeting'); await other.waitForTimeout(150);
      check((await state(other)).log.length === 0, `${lang}: the other tab cannot save real entries into the held sample books`);
      await owner.locator('button.demobar').click();
      check(await wait(async () => (await state(owner)).held === undefined && JSON.stringify(books(await state(owner))) === JSON.stringify(beforeClaims)), `${lang}: stopping the owned sample restores the whole original snapshot`);
      await owner.evaluate(() => { window.holdSampleSteps = false; const steps = window.sampleSteps.splice(0); steps.forEach((fn) => fn()); });
      check(errors.length === 0, `${lang}: sample races produce no browser error (${errors.join('; ')})`);
      await owner.screenshot({ path: join(out, `${lang}-sample-owner.png`), fullPage: true });
    } catch (e) { check(false, `${lang}: ${e.message}`); await page.screenshot({ path: join(out, `${lang}-failure.png`), fullPage: true }); }
    await context.close();
  }
} finally {
  await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; }
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Synthetic sample races only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
