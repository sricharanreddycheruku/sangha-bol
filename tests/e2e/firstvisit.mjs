// Browser check of a judge's first visit. Not part of `npx vitest run`.
// Run after `npm run build`:  node tests/e2e/firstvisit.mjs
// Env: PLAYWRIGHT_CORE (path to a playwright-core install), CHROME (Chromium binary),
// DIST (built app folder, default dist/), OUT (folder for screenshots, default the temp folder).
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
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

// server.mjs serves the dist folder next to it, so run a copy beside a link to the chosen build
const freePort = () => new Promise((res, rej) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});
const port = await freePort();
const dir = mkdtempSync(join(tmpdir(), 'sangha-e2e-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'meeting-rules.mjs', 'http-guard.mjs', 'sync-delta.mjs', 'static-path.mjs', 'build-readiness.mjs']) copyFileSync(join(repo, f), join(dir, f));
mkdirSync(join(dir, 'public'), { recursive: true });
copyFileSync(join(repo, 'public/byte-range.mjs'), join(dir, 'public/byte-range.mjs'));
symlinkSync(dist, join(dir, 'dist'), 'junction');
const env = { ...process.env, PORT: String(port) };
delete env.SARVAM_API_KEY;
delete env.GEMINI_API_KEY;
env.SYNC_DIR = join(dir, 'data');
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;

let browser;
const fresh = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(e.message));
  return page;
};
const type = async (page, text) => {
  const box = page.locator('input[aria-label="simulate speech"]');
  if (!(await box.isVisible())) await page.locator('button', { hasText: '⌨' }).first().click();
  await box.fill(text);
  await box.press('Enter');
  await page.waitForTimeout(300);
};

try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
    if (i > 50) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ ...(chrome ? { executablePath: chrome } : {}), args: ['--headless', '--mute-audio'] });

  // 1. the sample meeting plays by itself and ends on Records
  const play = await fresh();
  await play.goto(base + '?play&lang=en');
  await play.locator('.demobar.done, .demobar.failed').waitFor({ timeout: 150000 });
  const done = await play.locator('.demobar.done').count() === 1;
  await play.waitForTimeout(500);
  await play.screenshot({ path: join(out, 'firstvisit-play.png') });
  check(done, 'sample meeting finished (green done bar)');
  check(/4,850/.test(await play.locator('body').innerText()), 'Records shows cash to withdraw Rs 4,850');
  const savedDemo = await play.evaluate(() => new Promise((done, fail) => {
    const open = indexedDB.open('sangha-bol');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const q = db.transaction('log').objectStore('log').getAll();
      q.onerror = () => { db.close(); fail(q.error); };
      q.onsuccess = () => { const rows = q.result; db.close(); done(rows); };
    };
  }));
  check(savedDemo.filter((e) => e.type === 'start').length === 1, 'demo has exactly one meeting start');
  check(savedDemo.at(-1)?.type === 'close', 'demo persisted the final close');
  check(savedDemo.at(-1)?.values?.reconciliation?.status === 'matched' && savedDemo.at(-1)?.values?.reconciliation?.actual === -4850, 'demo recorded and confirmed the simulated cash count');
  check(new Set(savedDemo.map((e) => e.id)).size === savedDemo.length, 'demo transaction IDs are unique');
  // Sharing is a separate, explicit user decision; the first tap never exports.
  await play.evaluate(()=>{
    window.__shareCalls=[];
    Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
    Object.defineProperty(navigator,'share',{configurable:true,value:async payload=>{window.__shareCalls.push(payload.files[0].name);}});
  });
  const sendFile=play.getByRole('button',{name:/Send file \(CSV\)/});
  await sendFile.waitFor({state:'visible'});
  await sendFile.click();
  const review=play.getByRole('group',{name:'Review before sharing the meeting CSV.'});
  await review.waitFor();
  check(await play.evaluate(()=>window.__shareCalls.length===0),'initial share request never exports financial data');
  await review.getByRole('button',{name:'Back',exact:true}).click();
  check(await review.count()===0,'cancelling CSV review closes the pending request');
  await sendFile.click();
  await review.getByRole('button',{name:'Confirm sharing CSV'}).click();
  await play.waitForFunction(()=>window.__shareCalls.length===1);
  check(await play.evaluate(()=>window.__shareCalls[0].includes('_SAMPLE_')),'confirmed share includes explicit sample filename');
  await play.locator('.demobar.done, .demobar.failed').click();
  await play.locator('.demobar').waitFor({ state: 'detached' });
  const restoredCount = await play.evaluate(() => new Promise((done, fail) => {
    const open = indexedDB.open('sangha-bol');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => { const db = open.result; const q = db.transaction('log').objectStore('log').count(); q.onsuccess = () => { db.close(); done(q.result); }; q.onerror = () => { db.close(); fail(q.error); }; };
  }));
  check(restoredCount === 0, 'leaving demo restores the original empty ledger');
  check(play.errs.length === 0, `no page errors during the sample (${play.errs.length})`);
  await play.context().close();

  // 2. a verified member statement exports only after replay and closed meetings
  const statement = await fresh();
  await statement.goto(base + '?screen=records&member=Bhavani&lang=en');
  await statement.locator('.statement-table').waitFor({ timeout: 10000 });
  check(await statement.locator('.statement-table tbody tr').count() > 0, 'member statement lists effective financial entries');
  check((await statement.locator('body').innerText()).includes('Source ledger head'), 'member statement identifies its source ledger head');
  check((await statement.locator('body').innerText()).includes('Sample group, not real data'), 'sample member statement is visibly marked as synthetic');
  const exportButton = statement.locator('button', { hasText: 'Export CSV' });
  await exportButton.waitFor({ state: 'visible' });
  await statement.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent?.includes('Export CSV') && !b.disabled), null, { timeout: 10000 });
  const statementDownload = statement.waitForEvent('download');
  await exportButton.click();
  const statementFile = await statementDownload;
  check(/_SAMPLE_statement\.csv$/i.test(statementFile.suggestedFilename()), 'verified member statement downloads as a separate CSV');
  const statementCsv = readFileSync(await statementFile.path(), 'utf8');
  check(statementCsv.includes('SAMPLE DATA — NOT REAL') && statementCsv.includes('entry_hash'), 'sample CSV declares its synthetic status and includes ledger event hashes');
  check(statement.errs.length === 0, 'no page errors on the member statement');
  await statement.context().close();

  // 3. the verified closed-meeting cashbook exports a clearly marked sample CSV
  const cashbook = await fresh();
  await cashbook.goto(base + '?screen=reports&lang=en');
  await cashbook.locator('.evidence-report').waitFor({ timeout: 10000 });
  check(await cashbook.locator('.evidence-readback button').count() === 1, 'verified report includes explicit spoken summary control');
  const cashbookButton = cashbook.locator('button', { hasText: 'Download meeting cashbook CSV' });
  await cashbook.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent?.includes('Download meeting cashbook CSV') && !b.disabled), null, { timeout: 10000 });
  const cashbookDownload = cashbook.waitForEvent('download');
  await cashbookButton.click();
  const cashbookFile = await cashbookDownload;
  check(/_SAMPLE_cashbook\.csv$/i.test(cashbookFile.suggestedFilename()), 'sample cashbook filename is visibly synthetic');
  const cashbookCsv = readFileSync(await cashbookFile.path(), 'utf8');
  check(cashbookCsv.includes('SAMPLE DATA — NOT REAL') && cashbookCsv.includes('close_hash') && cashbookCsv.includes('not_counted'), 'cashbook CSV marks sample data and includes source hashes and uncounted status');
  check(cashbook.errs.length === 0, 'no page errors on the cashbook report');
  // The installed application must work with no connection, including lazy report chunks.
  await cashbook.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout: 30000});
  await cashbook.context().setOffline(true);
  await cashbook.reload({waitUntil:'domcontentloaded'});
  await cashbook.locator('.evidence-report').waitFor({timeout: 15000});
  check((await cashbook.locator('body').innerText()).includes('Sample data only'), 'verified report reloads offline with sample provenance');
  await cashbook.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent?.includes('Download meeting cashbook CSV') && !b.disabled), null, {timeout: 10000});
  const offlineDownload = cashbook.waitForEvent('download');
  await cashbook.locator('button', {hasText:'Download meeting cashbook CSV'}).click();
  const offlineFile = await offlineDownload;
  check(readFileSync(await offlineFile.path(), 'utf8') === cashbookCsv, 'offline cashbook exactly matches online cashbook');
  const isolation = await cashbook.evaluate(async () => {
    const results = await Promise.all((await caches.keys()).filter(k => k.startsWith('sangha-bol-v')).map(async k => (await (await caches.open(k)).keys()).map(r => new URL(r.url).pathname)));
    return results.flat().every(p => p !== '/api' && !p.startsWith('/api/') && p !== '/healthz' && p !== '/readyz');
  });
  check(isolation, 'offline cache contains no API or health responses');
  check(cashbook.errs.length === 0, 'no page errors on offline reload');
  await cashbook.context().close();

  // 4. a typed turn on the ordinary page ends in a read-back
  const own = await fresh();
  await own.goto(base + '?lang=en');
  await own.waitForTimeout(800);
  await type(own, 'start meeting');
  await type(own, 'all present');
  await own.locator('button', { hasText: /Go to turns/ }).first().click();
  await own.waitForTimeout(500);
  await type(own, 'savings 100');
  const read = own.locator('.readback', { hasText: /100/ });
  const heard = await read.first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  const text = heard ? await read.first().innerText() : '';
  await own.screenshot({ path: join(out, 'firstvisit-turn.png') });
  check(heard, `typed turn read back the amounts ("${text.replace(/\s+/g, ' ').slice(0, 80)}")`);
  // 5. naming another member at the open read-back moves the sentence to her, with her own dues
  await type(own, 'Lakshmi savings 200');
  const moved = own.locator('.readback', { hasText: /Lakshmi, savings 200, instalment 1,000, interest 70/ });
  check(await moved.first().waitFor({ timeout: 5000 }).then(() => true, () => false), 'another member named at the read-back gets her own dues');
  check(own.errs.length === 0, `no page errors on the typed turn (${own.errs.length})`);
  const count = (page) => page.evaluate(() => new Promise((done, fail) => {
    const open = indexedDB.open('sangha-bol');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => { const db = open.result; const q = db.transaction('log').objectStore('log').count(); q.onsuccess = () => { db.close(); done(q.result); }; q.onerror = () => { db.close(); fail(q.error); }; };
  }));
  const before = await count(own);
  await own.goto(base + '?screen=close&say=yes%7C%7Cyes&play&error=network&lang=en');
  await own.waitForTimeout(1800);
  check(await count(own) === before, 'URL simulation cannot modify an existing sample ledger');
  check(await own.locator('.demobar').count() === 0, 'URL playback is disabled for existing books');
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
