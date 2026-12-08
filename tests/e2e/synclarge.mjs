// Large synthetic books in two isolated headless browsers. No real users or speech.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyBackup } from '../../sync.mjs';
const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'large-sync-shots-'))); mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'large-sync-server-'));
if (!resolve(dir).startsWith(resolve(tmpdir()) + sep)) throw new Error('unexpected temporary directory');
for (const file of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, file), join(dir, file));
cpSync(join(repo, 'dist'), join(dir, 'dist'), { recursive: true });
const port = process.env.PORT || '8090', base = `http://127.0.0.1:${port}/`;
const env = { ...process.env, PORT: port, SYNC_DIR: join(dir, 'data') }; delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1"; delete env.GEMINI_API_KEY;
let server, browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const start = async () => {
  server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + 'healthz')).ok) return; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('server did not start');
};
const stop = async () => { if (server && server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; } };
const books = (page) => page.evaluate(() => new Promise((done) => {
  const r = indexedDB.open('sangha-bol'); r.onsuccess = () => { const tx = r.result.transaction(['log', 'kv']); const log = tx.objectStore('log').getAll(), group = tx.objectStore('kv').get('group'); tx.oncomplete = () => { done({ group: group.result, log: log.result }); r.result.close(); }; };
}));
const canonical = (v) => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}' : JSON.stringify(v);
const sha = (v) => createHash('sha256').update(v).digest('hex');
try {
  await start(); browser = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--mute-audio'] });
  const ownerContext = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
  const owner = await ownerContext.newPage(), errors = []; owner.on('pageerror', (e) => errors.push(e.message));
  await owner.goto(base + '?sim&lang=en'); await owner.locator('[data-start]').waitFor();
  const group = (await books(owner)).group, { lang, ...setup } = group, digest = sha(canonical(setup)), log = [];
  const add = (meetingId, date, type, member, values) => {
    const body = { id: 'large-' + log.length, seq: log.length, meetingId, time: date + 'T10:00:00Z', type, member, values, alternatives: [], chosenText: '', mode: 'keypad', corrects: null };
    const prevHash = log.at(-1)?.hash || '0'.repeat(64); log.push({ ...body, prevHash, hash: sha(prevHash + canonical(body)) });
  };
  for (let i = 0; i < 120; i++) {
    const date = `${2015 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-01`, id = 'meeting-' + i;
    add(id, date, 'start', null, { date, groupHash: digest });
    for (const m of group.members) add(id, date, 'attendance', m.id, { status: 'present' });
    for (const m of group.members) add(id, date, 'turn', m.id, { savings: 100 + i, principal: 0, interest: 0, fine: 0, applied: 0 });
    add(id, date, 'close', null, { totals: { present: 12, savings: (100 + i) * 12, principal: 0, interest: 0, fines: 0, loansGiven: 0, cash: (100 + i) * 12 } });
  }
  check(log.length === 3120 && verifyBackup({ group, log }), 'large fixture has 3,120 valid entries across 120 synthetic meetings');
  await owner.evaluate(({ group, log }) => new Promise((done, fail) => {
    const r = indexedDB.open('sangha-bol'); r.onsuccess = () => { const tx = r.result.transaction(['kv', 'log'], 'readwrite'); const store = tx.objectStore('log'); store.clear(); for (const e of log) store.add(e); tx.objectStore('kv').put(group, 'group'); tx.objectStore('kv').delete('session'); tx.oncomplete = () => { r.result.close(); done(); }; tx.onerror = () => fail(tx.error); };
  }), { group, log });
  await owner.reload(); await owner.locator('[data-start]').waitFor();
  await owner.getByRole('button', { name: /Settings/ }).first().click();
  const uploadAt = Date.now(); await owner.locator('.card.sync button', { hasText: 'Turn on' }).click(); await owner.locator('input.synclink').waitFor();
  console.log(`MEASURE large upload: ${Date.now() - uploadAt} ms in desktop Chromium`);
  const link = await owner.locator('input.synclink').inputValue(), code = await owner.locator('input.groupcode').inputValue();
  const peerContext = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
  const peer = await peerContext.newPage(); peer.on('pageerror', (e) => errors.push(e.message)); peer.on('dialog', (d) => d.accept(d.type() === 'prompt' ? code : undefined));
  const joinAt = Date.now(); await peer.goto(link.replace('#', '?sim&lang=en#')); await peer.locator('[data-start]').waitFor({ timeout: 60000 });
  console.log(`MEASURE large join: ${Date.now() - joinAt} ms in desktop Chromium`);
  const received = await books(peer);
  check(received.log.length === 3120 && verifyBackup(received) && JSON.stringify(received.log) === JSON.stringify(log), 'peer received the complete large log with the same verified hash chain');
  for (const [label, page] of [['owner', owner], ['peer', peer]]) {
    await page.getByRole('button', { name: /Records/ }).first().click(); await page.locator('.cashbox').waitFor();
    check((await page.locator('.cashbox .num').innerText()).includes('2,628'), `${label}: Records renders the last synthetic meeting cash correctly`);
    const cash = await page.locator('.cashbox').boundingBox(), dock = await page.locator('.dock').boundingBox(), selected = await page.locator('.pane > h1 + .row.wrap > .pill.on').boundingBox();
    check(cash && dock && cash.y >= 0 && cash.y + cash.height <= dock.y && selected && selected.x >= 0 && selected.x + selected.width <= 360, `${label}: selected date and cash stay visible at 360 px with 120 meetings`);
    await page.screenshot({ path: join(out, `large-${label}-records-360.png`) });
    await page.getByRole('button', { name: /2020-01-01/ }).click();
    const olderVisible = await page.waitForFunction(() => { const box = document.querySelector('.pane > h1 + .row.wrap > .pill.on')?.getBoundingClientRect(); return box && box.left >= 0 && box.right <= innerWidth; }, null, { timeout: 3000 }).then(() => true, () => false);
    check(olderVisible && (await page.locator('.cashbox .num').innerText()).includes('1,920'), `${label}: choosing an older meeting keeps its date visible and shows its own cash`);
    await page.screenshot({ path: join(out, `large-${label}-older-360.png`) });
  }
  await stop(); await start(); await owner.reload(); await peer.reload();
  await owner.locator('.syncchip.synced').waitFor({ timeout: 60000 }); await peer.locator('.syncchip.synced').waitFor({ timeout: 60000 });
  check((await books(owner)).log.length === 3120 && (await books(peer)).log.length === 3120, 'server restart and both reloads preserve all 3,120 entries');
  check(errors.length === 0, 'no browser page errors with the large books');
} catch (e) { check(false, e.stack || e.message); }
finally { await browser?.close(); await stop(); rmSync(dir, { recursive: true, force: true }); }
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Synthetic books only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
