// Synchronous storage failures during a join and download must leave the local books intact.
// Simulated words, isolated browser storage, headless and muted.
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
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'sync-storage-shots-'))); mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'sync-storage-'));
if (!resolve(dir).startsWith(resolve(tmpdir()) + sep)) throw new Error('unexpected temporary directory');
for (const file of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, file), join(dir, file));
cpSync(join(repo, 'dist'), join(dir, 'dist'), { recursive: true });
const port = process.env.PORT || '8090', base = `http://127.0.0.1:${port}/`;
const env = { ...process.env, PORT: port, SYNC_DIR: join(dir, 'data') }; delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1"; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, cwd: dir, stdio: 'ignore', windowsHide: true });
const cfg = { groupId: 'storage01', token: 'storage_token_123456789', code: '654321' };
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const wait = async (fn, limit = 7000) => { const end = Date.now() + limit; do { if (await fn()) return true; await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < end); return false; };
const state = (page) => page.evaluate(() => new Promise((done, fail) => {
  const r = indexedDB.open('sangha-bol'); r.onerror = () => fail(r.error);
  r.onsuccess = () => {
    const tx = r.result.transaction(['kv', 'log']), kv = tx.objectStore('kv');
    const group = kv.get('group'), session = kv.get('session'), sync = kv.get('sync'), log = tx.objectStore('log').getAll();
    tx.oncomplete = () => { done({ group: group.result, log: log.result, session: session.result, sync: sync.result }); r.result.close(); }; tx.onerror = () => fail(tx.error);
  };
}));
const type = async (page, text) => { const input = page.locator('form.sim input'); await input.fill(text); await input.press('Enter'); await page.waitForTimeout(100); };
const prepare = async (page, lang, amount) => {
  await page.goto(base + '?sim&lang=' + lang); await page.locator('[data-start]').waitFor();
  await type(page, 'start meeting'); await type(page, 'all present'); await type(page, 'next');
  await type(page, 'savings ' + amount); await type(page, 'yes'); await type(page, 'yes'); await page.locator('.bigname', { hasText: 'Lakshmi' }).waitFor();
};
const upload = async (page) => {
  const { group, log } = await state(page);
  const response = await fetch(base + 'api/sync/' + cfg.groupId, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...cfg, backup: { group, log } }) });
  if (!response.ok) throw new Error('fixture upload failed: ' + response.status);
  return { group, log };
};
try {
  if (!(await wait(async () => { try { return (await fetch(base + 'healthz')).ok; } catch { return false; } }))) throw new Error('server did not start');
  browser = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--mute-audio'] });
  const source = await browser.newPage({ serviceWorkers: 'block' }); await prepare(source, 'en', 233); let shared = await upload(source);
  const link = base + '?join=' + cfg.groupId + '.' + cfg.token + '&sim';
  for (const [lang, storageText] of [['te', 'ఫోన్‌లో చోటు లేదు'], ['hi', 'फ़ोन में जगह नहीं है'], ['en', 'Device storage is full']]) {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    const page = await context.newPage(), errors = [], alerts = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => { if (d.type() === 'alert') alerts.push(d.message()); return d.accept(d.type() === 'prompt' ? cfg.code : undefined); });
    try {
      await prepare(page, lang, 777); const before = await state(page);
      await context.addInitScript(() => {
        window.failSyncKey = sessionStorage.getItem('joinQuotaUsed') ? undefined : 'sync';
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
          if (this.name === 'kv' && key === window.failSyncKey) {
            if (key === 'sync') { sessionStorage.setItem('joinQuotaUsed', 'yes'); window.failSyncKey = undefined; }
            throw new DOMException('full', 'QuotaExceededError');
          }
          return put.call(this, value, key);
        };
      });
      await page.goto(link + '&lang=' + lang); await page.locator('.bigname').waitFor();
      check(alerts.some((message) => message.includes(storageText)), `${lang}: failed join explains storage exhaustion`);
      check(JSON.stringify(await state(page)) === JSON.stringify(before), `${lang}: failed join preserves every entry, position and sync setting`);
      await page.screenshot({ path: join(out, lang + '-join-kept.png'), fullPage: true });
      await page.goto(link + '&lang=' + lang); await page.locator('.syncchip.synced').waitFor();
      check(JSON.stringify((await state(page)).log) === JSON.stringify(shared.log), `${lang}: retry joins the full shared books`);
      const joined = await state(page); await page.evaluate(() => { window.failSyncKey = 'group'; });
      await type(source, 'savings 399'); await type(source, 'yes'); shared = await upload(source);
      await page.locator('.syncchip.storage').waitFor();
      check(JSON.stringify(await state(page)) === JSON.stringify(joined), `${lang}: failed download preserves the previous books and position`);
      await page.screenshot({ path: join(out, lang + '-download-kept.png'), fullPage: true });
      await page.evaluate(() => { window.failSyncKey = undefined; });
      check(await wait(async () => JSON.stringify((await state(page)).log) === JSON.stringify(shared.log)), `${lang}: download retries and converges without duplicate entries`);
      check(verifyBackup(await state(page)), `${lang}: recovered books have a verified chain`);
      check(errors.length === 0, `${lang}: failed sync writes produce no browser error (${errors.join('; ')})`);
    } catch (e) { check(false, `${lang}: ${e.message}`); await page.screenshot({ path: join(out, lang + '-failure.png'), fullPage: true }); }
    await context.close();
  }
} finally {
  await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; }
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Synthetic storage faults only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
