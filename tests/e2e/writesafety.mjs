// Storage failure recovery and repeated actions in a real browser, with simulated words only.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyBackup } from '../../sync.mjs';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'write-shots-'))); mkdirSync(out, { recursive: true });
const port = process.env.PORT || '8090', base = `http://127.0.0.1:${port}/`;
const env = { ...process.env, PORT: port }; delete env.SARVAM_API_KEY; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(repo, 'server.mjs')], { env, cwd: repo, stdio: 'ignore', windowsHide: true });
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const wait = async (fn, limit = 6000) => { const end = Date.now() + limit; do { if (await fn()) return true; await new Promise((r) => setTimeout(r, 40)); } while (Date.now() < end); return false; };
const books = (page) => page.evaluate(() => new Promise((done, fail) => {
  const r = indexedDB.open('sangha-bol'); r.onerror = () => fail(r.error);
  r.onsuccess = () => {
    const tx = r.result.transaction(['kv', 'log']), group = tx.objectStore('kv').get('group'), log = tx.objectStore('log').getAll(), session = tx.objectStore('kv').get('session');
    tx.oncomplete = () => { done({ group: group.result, log: log.result, session: session.result }); r.result.close(); }; tx.onerror = () => fail(tx.error);
  };
}));
const type = async (page, text) => { const input = page.locator('input[aria-label="simulate speech"]'); await input.fill(text); await input.press('Enter'); await page.waitForTimeout(100); };
const failNext = (page, type) => page.evaluate((type) => { window.failEntryType = type; }, type);
try {
  if (!(await wait(async () => { try { return (await fetch(base + 'healthz')).ok; } catch { return false; } }))) throw new Error('server did not start');
  browser = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--mute-audio'] });
  for (const lang of ['te', 'hi', 'en']) {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    await context.addInitScript(() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (value, ...args) {
        if (this.name === 'log' && value.type === window.failEntryType) { window.failEntryType = null; throw new DOMException('test storage full', 'QuotaExceededError'); }
        return add.call(this, value, ...args);
      };
    });
    const page = await context.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(base + '?sim&lang=' + lang); await page.locator('[data-start]').waitFor();
      await type(page, 'start meeting'); await failNext(page, 'attendance'); await type(page, 'present');
      check((await books(page)).log.filter((e) => e.type === 'attendance').length === 0 && await page.locator('.bigname', { hasText: 'Saraswathi' }).isVisible(), `${lang}: failed attendance does not advance the member`);
      await type(page, 'present');
      check(await wait(async () => (await books(page)).log.filter((e) => e.type === 'attendance').length === 1), `${lang}: attendance retries after storage failure`);
      await type(page, 'all present'); await type(page, 'next'); await page.locator('.turn').waitFor();
      await type(page, 'savings 200'); await failNext(page, 'turn'); await type(page, 'yes');
      check((await books(page)).log.filter((e) => e.type === 'turn').length === 0 && await page.locator('.turn .bigname', { hasText: 'Saraswathi' }).isVisible(), `${lang}: failed payment keeps the current member`);
      await type(page, 'yes');
      check(await wait(async () => (await books(page)).log.filter((e) => e.type === 'turn').length === 1), `${lang}: payment retries exactly once after storage failure`);
      await page.locator('.stepper button').nth(2).click();
      await type(page, 'Venkayamma loan 1000 for goats ten months'); await type(page, 'give');
      await failNext(page, 'loan'); await type(page, 'yes');
      check((await books(page)).log.filter((e) => e.type === 'loan').length === 0 && await page.locator('.readback[role="status"]').isVisible(), `${lang}: failed loan keeps its confirmation and saves no disbursement`);
      await page.screenshot({ path: join(out, `${lang}-loan-failed.png`), fullPage: true });
      await type(page, 'yes');
      check(await wait(async () => (await books(page)).log.filter((e) => e.type === 'loan').length === 1), `${lang}: loan confirmation retries after storage failure`);
      const current = await books(page);
      check(verifyBackup(current) && current.log.filter((e) => e.type === 'loan').length === 1, `${lang}: recovery keeps one loan and a valid hash chain`);
      check(errors.length === 0, `${lang}: storage failures produce no unhandled browser errors (${errors.join('; ')})`);
      await page.screenshot({ path: join(out, `${lang}-recovered.png`), fullPage: true });
    } catch (e) { check(false, `${lang}: ${e.message}`); await page.screenshot({ path: join(out, `${lang}-failure.png`), fullPage: true }); }
    await context.close();
  }
} finally { await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; } }
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Simulated storage failures only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
