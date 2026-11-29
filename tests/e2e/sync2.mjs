// Browser check of live sync between two devices. Not part of `npx vitest run`.
// Run after `npm run build`:  node tests/e2e/sync2.mjs
// A phone turns sync on, starts the meeting and marks the roll call; a laptop opens the link and types a turn;
// the phone must show it within 3 s, and a turn typed on the phone must reach the laptop the same way.
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT as in firstvisit.mjs.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const pwPath = process.env.PLAYWRIGHT_CORE;
const chrome = process.env.CHROME;
const dist = resolve(process.env.DIST || join(repo, 'dist'));
const out = resolve(process.env.OUT || tmpdir());
mkdirSync(out, { recursive: true });

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require(pwPath || 'playwright')); }
catch (e) {
  if (pwPath) throw e;
  try { ({ chromium } = require('playwright-core')); }
  catch { throw new Error('Browser tests require Playwright. Run npm install --no-save --package-lock=false playwright and npx playwright install chromium.'); }
}

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };

const freePort = () => new Promise((res, rej) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});
const port = await freePort();
const dir = mkdtempSync(join(tmpdir(), 'sangha-sync-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'meeting-rules.mjs', 'http-guard.mjs', 'sync-delta.mjs', 'static-path.mjs', 'build-readiness.mjs']) copyFileSync(join(repo, f), join(dir, f));
mkdirSync(join(dir, 'public'), { recursive: true });
copyFileSync(join(repo, 'public/byte-range.mjs'), join(dir, 'public/byte-range.mjs'));
symlinkSync(dist, join(dir, 'dist'), 'junction');
const env = { ...process.env, PORT: String(port), SYNC_DIR: join(dir, 'data') };
delete env.SARVAM_API_KEY;
delete env.GEMINI_API_KEY;
env.SYNC_DIR = join(dir, 'data');
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;

let browser;
const device = async (width, height) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(e.message));
  page.on('dialog', (d) => d.accept());
  return page;
};
const type = async (page, text) => {
  const box = page.locator('input[aria-label="simulate speech"]');
  if (!(await box.isVisible())) await page.locator('button', { hasText: /⌨\s*Type/ }).first().click();
  await box.fill(text);
  await box.press('Enter');
  await page.waitForTimeout(400);
};
// turn entries saved in this device's own storage
const turns = (page) => page.evaluate(() => new Promise((done) => {
  const r = indexedDB.open('sangha-bol');
  r.onsuccess = () => {
    const q = r.result.transaction('log').objectStore('log').getAll();
    q.onsuccess = () => { done(q.result.filter((e) => e.type === 'turn').map((e) => e.member)); r.result.close(); };
  };
}));
// ms until the page holds n turns, or -1 after the limit
const waitTurns = async (page, n, limit) => {
  const t0 = Date.now();
  while (Date.now() - t0 < limit) {
    if ((await turns(page)).length >= n) return Date.now() - t0;
    await page.waitForTimeout(100);
  }
  return -1;
};

try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
    if (i > 50) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), args: ['--headless', '--mute-audio'] });

  // phone: turn sync on in Settings, then start the meeting and mark everyone present
  const phone = await device(390, 844);
  await phone.goto(base + '?lang=en');
  await phone.waitForTimeout(800);
  await phone.locator('button', { hasText: 'Settings' }).first().click();
  await phone.locator('.card.sync button', { hasText: 'Turn on' }).click();
  const show = phone.getByRole('button', { name: 'Show private link' });
  await show.waitFor({ timeout: 5000 });
  check(await phone.locator('.card.sync input.synclink').count() === 0, 'phone: invite secret hidden by default');
  await show.click();
  const linkBox = phone.locator('.card.sync input.synclink');
  check(await linkBox.waitFor({ timeout: 5000 }).then(() => true, () => false), 'phone: sync turned on and shows a link');
  const link = await linkBox.inputValue();
  check(/#join=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(link), `link has a join code (${link.replace(/\.[^.]+$/, '.<token>')})`);
  await phone.screenshot({ path: join(out, 'sync-1-phone-link.png') });
  await type(phone, 'start meeting');
  await type(phone, 'all present');
  await phone.locator('button', { hasText: /Go to turns/ }).first().click();
  await phone.waitForTimeout(500);

  // laptop: open the link and land on the same meeting
  const laptop = await device(1280, 800);
  const invite = new URL(link);
  invite.searchParams.set('lang', 'en');
  await laptop.goto(invite.toString());
  await laptop.waitForTimeout(1500);
  check(!(await laptop.url()).includes('join='), 'laptop: join code removed from the address bar');
  const lapText = await laptop.locator('body').innerText();
  check(/Saraswathi/.test(lapText) && /savings/i.test(lapText), 'laptop: opened on the turns of the phone meeting');
  await laptop.screenshot({ path: join(out, 'sync-2-laptop-joined.png') });

  // laptop types Saraswathi's turn; the phone gets it
  await type(laptop, 'savings 100');
  await type(laptop, 'yes');
  check(await waitTurns(laptop, 1, 3000) >= 0, 'laptop: turn saved');
  const t1 = await waitTurns(phone, 1, 3000);
  check(t1 >= 0, `phone: laptop turn arrived (${t1} ms after the laptop saved)`);
  await phone.waitForTimeout(300);
  const phoneText = await phone.locator('body').innerText();
  await phone.screenshot({ path: join(out, 'sync-3-phone-got-turn.png') });
  check(/Synced/.test(phoneText), 'phone: status says Synced');

  // and back: the phone types Lakshmi's turn; the laptop gets it
  await type(phone, 'Lakshmi savings 200');
  await type(phone, 'yes');
  check(await waitTurns(phone, 2, 3000) >= 0, 'phone: second turn saved');
  const t2 = await waitTurns(laptop, 2, 3000);
  check(t2 >= 0, `laptop: phone turn arrived (${t2} ms after the phone saved)`);
  await laptop.waitForTimeout(300);
  await laptop.screenshot({ path: join(out, 'sync-4-laptop-got-turn.png') });
  const [pt, lt] = [await turns(phone), await turns(laptop)];
  check(JSON.stringify(pt) === JSON.stringify(lt) && pt.length === 2, `both devices hold the same turns (${pt.join(',')} / ${lt.join(',')})`);

  // offline: the laptop types while the server is out of reach, then catches up
  await laptop.context().setOffline(true);
  await type(laptop, 'Padma savings 300');
  await type(laptop, 'yes');
  await laptop.waitForTimeout(2500);
  check(/Offline/.test(await laptop.locator('body').innerText()), 'laptop: status says Offline while the network is off');
  await laptop.screenshot({ path: join(out, 'sync-5-laptop-offline.png') });
  await laptop.context().setOffline(false);
  const t3 = await waitTurns(phone, 3, 6000);
  check(t3 >= 0, `phone: offline turn arrived after the laptop came back (${t3} ms)`);
  check(phone.errs.length === 0 && laptop.errs.length === 0, `no page errors (${phone.errs.length + laptop.errs.length})`);
} catch (e) {
  check(false, 'run: ' + e.message);
} finally {
  await browser?.close().catch(() => {});
  if (server.exitCode === null && server.signalCode === null) {
    await new Promise((done) => { server.once('exit', done); server.kill(); });
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}

console.log(failed ? `${failed} check(s) failed. Screenshots in ${out}` : `All checks passed. Screenshots in ${out}`);
process.exit(failed ? 1 : 0);
