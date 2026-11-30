// Offline end to end: load once online so the service worker caches the app, cut the network, reload,
// run a meeting with typed words, save turns, and check the books are still there after another reload.
// Run after npm run build, with PLAYWRIGHT_CORE and CHROME set if needed. PORT default 8093. Headless and muted.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const port = process.env.PORT || '8093';
const out = process.env.OUT || tmpdir();
const env = { ...process.env, PORT: port, SYNC_DIR: mkdtempSync(join(tmpdir(), 'offline-data-')), NO_ENV_FILE: '1' };
delete env.SARVAM_API_KEY; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(repo, 'server.mjs')], { env, cwd: repo, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const wait = async (f, limit = 8000) => { const until = Date.now() + limit; do { if (await f()) return true; await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < until); return false; };
const data = (page) => page.evaluate(() => new Promise((done) => {
  const r = indexedDB.open('sangha-bol'); r.onsuccess = () => { const tx = r.result.transaction(['log', 'kv']); const log = tx.objectStore('log').getAll(), group = tx.objectStore('kv').get('group'); tx.oncomplete = () => { done({ group: group.result, log: log.result }); r.result.close(); }; };
}));
const type = async (page, text) => { const box = page.locator('input[aria-label="simulate speech"]'); await box.fill(text); await box.press('Enter'); await page.waitForTimeout(90); };
const count = async (page, type) => (await data(page)).log.filter((e) => e.type === type).length;

try {
  if (!(await wait(async () => { try { return (await fetch(base + 'healthz')).ok; } catch { return false; } }))) throw new Error('server did not start');
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(base + '?sim&lang=en'); await page.locator('[data-start]').waitFor();
  const ready = await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(() => true),
    new Promise((r) => setTimeout(() => r(false), 15000)),
  ]));
  check(ready, 'online: service worker installed and active');
  // the first load is not controlled yet; one more online load puts it under the worker
  await page.reload(); await page.locator('[data-start]').waitFor();
  check(await wait(() => page.evaluate(() => !!navigator.serviceWorker.controller)), 'online: page is controlled by the worker');

  await ctx.setOffline(true);
  check(await fetch(base + 'healthz').then((r) => r.ok, () => false) && !(await page.evaluate(() => fetch('/healthz').then(() => true, () => false))), 'network is cut for the page');
  await page.reload(); await page.locator('[data-start]').waitFor({ timeout: 10000 });
  check(true, 'offline: app opens from the cache');

  await type(page, 'start meeting');
  const n = (await data(page)).group.members.length;
  for (let i = 0; i < n; i++) {
    await type(page, 'present');
    if (!(await wait(async () => (await count(page, 'attendance')) === i + 1))) throw new Error(`roll call stalled at ${i + 1}`);
  }
  await page.locator('.turn .bigname').waitFor();
  for (let i = 0; i < 2; i++) {
    const name = await page.locator('.turn .bigname').innerText();
    await type(page, 'yes'); await type(page, 'yes');
    if (!(await wait(async () => (await count(page, 'turn')) === i + 1))) throw new Error(`turn ${i + 1} did not save offline`);
    await wait(async () => (await page.locator('.turn .bigname').innerText().catch(() => name)) !== name);
  }
  check(true, `offline: roll call of ${n} and 2 turns saved with typed words`);

  await page.reload(); await page.locator('body').waitFor();
  await page.waitForTimeout(1500);
  const after = await data(page);
  check(after.log.filter((e) => e.type === 'turn').length === 2 && after.log.filter((e) => e.type === 'attendance').length === n, 'offline: books still hold the roll call and both turns after a reload');
  const body = await page.locator('body').innerText();
  check(body.trim().length > 0, 'offline: app renders after the reload');
  await page.screenshot({ path: join(out, 'offline.png') });
  await ctx.setOffline(false);
  check(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  await ctx.close();
} catch (e) { check(false, e.message); } finally {
  await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; }
}
console.log(failed ? `${failed} check(s) failed.` : 'All offline checks passed.'); process.exitCode = failed ? 1 : 0;
