// Two isolated devices, optional sync, code privacy, offline forks and restart recovery.
// Run after npm run build. Set PLAYWRIGHT_CORE and CHROME when they are not installed locally.
// PORT defaults to 8090. Screenshots are written to OUT, or a temporary folder.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyBackup } from '../../sync.mjs';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const chrome = process.env.CHROME || (process.platform === 'win32'
  ? ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync)
  : undefined);
const dist = resolve(process.env.DIST || join(repo, 'dist'));
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'sync-shots-')));
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'sangha-sync-'));
if (!resolve(dir).startsWith(resolve(tmpdir()) + sep)) throw new Error('unexpected temporary directory');
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, f), join(dir, f));
cpSync(dist, join(dir, 'dist'), { recursive: true });
const port = Number(process.env.PORT || 8090);
const base = `http://127.0.0.1:${port}/`;
const env = { ...process.env, PORT: String(port), SYNC_DIR: join(dir, 'data') };
delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1"; delete env.GEMINI_API_KEY;
let server, browser, staticServer, failed = 0;
const pages = [];
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const start = async () => {
  server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error('server stopped before becoming ready');
    try { if ((await fetch(base + 'healthz')).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
};
const stop = async () => { if (server && server.exitCode === null) { const ended = once(server, 'exit'); server.kill(); await ended; } };
const device = async (width = 360, height = 800, code = '') => {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  const page = await ctx.newPage(); pages.push(page);
  page.errs = []; page.alerts = []; page.groupCode = code;
  page.on('pageerror', (e) => page.errs.push(e.message));
  page.on('dialog', (d) => { if (d.type() === 'alert') page.alerts.push(d.message()); return d.accept(d.type() === 'prompt' ? page.groupCode : undefined); });
  return page;
};
const type = async (page, text) => {
  const box = page.locator('form.sim input');
  if (!(await box.isVisible())) await page.getByRole('button', { name: /Type/ }).first().click();
  await box.fill(text); await box.press('Enter'); await page.waitForTimeout(250);
};
const books = (page) => page.evaluate(() => new Promise((done, fail) => {
  const r = indexedDB.open('sangha-bol'); r.onerror = () => fail(r.error);
  r.onsuccess = () => {
    const tx = r.result.transaction(['log', 'kv']);
    const l = tx.objectStore('log').getAll(), g = tx.objectStore('kv').get('group');
    tx.oncomplete = () => { done({ group: g.result, log: l.result }); r.result.close(); };
    tx.onerror = () => fail(tx.error);
  };
}));
const waitFor = async (fn, limit = 10000) => {
  const end = Date.now() + limit;
  do { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } while (Date.now() < end);
  return false;
};
const turns = async (page) => (await books(page)).log.filter((e) => e.type === 'turn');
const save = async (page, text, count) => {
  await type(page, text); await type(page, 'yes');
  if (!(await waitFor(async () => (await turns(page)).length === count, 4000))) throw new Error(`turn did not save: ${text}`);
};
const shot = async (page, name) => { await page.screenshot({ path: join(out, name + '.png'), fullPage: true }); };

try {
  await start();
  browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--mute-audio'] });
  const enabling = await device();
  await enabling.goto(base + '?sim&lang=en'); await enabling.locator('[data-start]').waitFor();
  const saving = await enabling.context().newPage(); pages.push(saving); saving.errs = [];
  saving.on('pageerror', (e) => saving.errs.push(e.message));
  await saving.goto(base + '?sim&lang=en'); await saving.locator('[data-start]').waitFor();
  let releaseUpload, uploadEntered;
  const uploadHeld = new Promise((r) => { uploadEntered = r; });
  const uploadRelease = new Promise((r) => { releaseUpload = r; });
  await enabling.route('**/api/sync/*', async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    const response = await route.fetch(); uploadEntered(); await uploadRelease; await route.fulfill({ response });
  });
  await enabling.getByRole('button', { name: /Settings/ }).first().click();
  await enabling.locator('.card.sync button', { hasText: 'Turn on' }).click(); await uploadHeld;
  await type(saving, 'start meeting');
  check(await waitFor(async () => (await books(saving)).log.length > 0), 'another tab saves a meeting while the initial upload is held');
  const savedDuringEnable = await books(saving); releaseUpload();
  await enabling.getByText('The local books or sync settings changed.', { exact: false }).waitFor();
  check(await enabling.locator('input.synclink').count() === 0 && JSON.stringify((await books(enabling)).log) === JSON.stringify(savedDuringEnable.log), 'a stale initial upload cannot enable sync or replace newer local books');
  await shot(enabling, 'sync-enable-race-360');
  await enabling.unroute('**/api/sync/*');
  await enabling.locator('.card.sync button', { hasText: 'Turn on' }).click(); await enabling.locator('input.synclink').waitFor();
  check(await waitFor(async () => enabling.locator('.syncchip.synced').isVisible()), 'retrying enables sync with the newly saved meeting');
  await enabling.context().close();
  const phone = await device();
  let syncRequests = 0; phone.on('request', (r) => { if (r.url().includes('/api/sync/')) syncRequests++; });
  await phone.goto(base + '?sim&lang=en');
  await phone.locator('[data-start]').waitFor(); await phone.waitForTimeout(2300);
  check(syncRequests === 0, 'sync is off by default, with no sync requests');
  await phone.getByRole('button', { name: /Settings/ }).first().click();
  await phone.locator('.card.sync button', { hasText: 'Turn on' }).click();
  const linkBox = phone.locator('input.synclink'); await linkBox.waitFor();
  const otherTab = await phone.context().newPage(); pages.push(otherTab); otherTab.errs = [];
  otherTab.on('pageerror', (e) => otherTab.errs.push(e.message));
  await otherTab.goto(base + '?sim&lang=en'); await otherTab.getByRole('button', { name: /Settings/ }).first().click();
  await otherTab.locator('.card.sync button', { hasText: 'Turn off on this device' }).click();
  await phone.locator('.card.sync button', { hasText: 'Turn on' }).waitFor();
  check(await phone.locator('input.synclink').count() === 0, 'turning sync off in another tab removes the stale link here');
  await phone.locator('.card.sync button', { hasText: 'Turn on' }).click(); await linkBox.waitFor();
  await otherTab.locator('input.synclink').waitFor();
  check(await otherTab.locator('input.synclink').inputValue() === await linkBox.inputValue(), 'turning sync back on refreshes both tabs with the same new link');
  const link = await linkBox.inputValue(), code = await phone.locator('input.groupcode').inputValue();
  const [sharedId, sharedToken] = new URLSearchParams(new URL(link).hash.slice(1)).get('join').split('.');
  const sharedBooks = async () => (await (await fetch(`${base}api/sync/${sharedId}`, { headers: { Authorization: `Bearer ${sharedToken}`, 'X-Group-Code': code } })).json()).backup;
  const beforeSample = await sharedBooks();
  await phone.getByRole('button', { name: /Play sample/ }).first().click();
  await otherTab.locator('.syncchip.paused').waitFor();
  check(await waitFor(async () => (await books(phone)).log.length > 0, 6000), 'the sample creates local entries while another tab has sync enabled');
  await phone.waitForTimeout(2200);
  check(JSON.stringify(await sharedBooks()) === JSON.stringify(beforeSample), 'a second tab never uploads sample entries into the shared real books');
  await shot(otherTab, 'sync-sample-paused-other-tab-360');
  await phone.locator('button.demobar').click(); await phone.locator('[data-start]').waitFor();
  await otherTab.locator('.syncchip.synced').waitFor();
  check(JSON.stringify(await books(phone)) === JSON.stringify(beforeSample) && JSON.stringify(await sharedBooks()) === JSON.stringify(beforeSample), 'stopping the sample restores the original books and resumes sync');
  await otherTab.close();
  if (!(await linkBox.isVisible())) await phone.getByRole('button', { name: /Settings/ }).first().click();
  check(/^\d{6}$/.test(code) && !link.includes('code='), 'six-digit group code is separate from the link');
  await shot(phone, 'sync-1-code-360');
  await type(phone, 'start meeting'); await type(phone, 'all present');
  // all present goes straight to the first member's turn
  await phone.locator('.bigname').waitFor();
  check(await waitFor(async () => phone.locator('.syncchip.synced').isVisible()), 'phone synced the meeting');
  await phone.waitForTimeout(2200);

  for (const [lang, message] of [['te', 'గ్రూపు కోడ్ సరిపోలలేదు'], ['hi', 'समूह का कोड सही नहीं है'], ['en', 'Wrong group code']]) {
    const wrong = await device(360, 800, code === '000000' ? '111111' : '000000');
    await wrong.goto(link.replace('#', '?sim&lang=' + lang + '#')); await wrong.locator('[data-start]').waitFor();
    check(wrong.alerts.some((a) => a.includes(message)), `wrong code clearly rejected in ${lang}`);
    check((await books(wrong)).log.length === 0, `${lang}: wrong code reveals no shared entries`);
    await wrong.context().close();
  }
  const laptop = await device(1280, 800, code);
  await laptop.goto(link.replace('#', '?sim&lang=en#')); await laptop.locator('.bigname').waitFor();
  check(!laptop.url().includes('join='), 'join token removed from the address bar');
  check(link.includes('#join=') && !link.includes('?join='), 'invite link keeps the token in the fragment, never in a server-visible query');
  check((await books(laptop)).log.length === (await books(phone)).log.length, 'correct code opens the same meeting');
  await shot(laptop, 'sync-2-joined');
  await save(laptop, 'Saraswathi savings 100', 1);
  check(await waitFor(async () => (await turns(phone)).length === 1), 'laptop entry reaches phone');
  await save(phone, 'Lakshmi savings 200', 2);
  check(await waitFor(async () => (await turns(laptop)).length === 2), 'phone entry reaches laptop');

  await phone.context().setOffline(true); await laptop.context().setOffline(true);
  await save(phone, 'Padma savings 300', 3);
  await save(laptop, 'Ramanamma savings 400', 3);
  await phone.locator('.syncchip.offline').waitFor(); await laptop.locator('.syncchip.offline').waitFor();
  check(true, 'both devices record offline on diverging logs');
  await shot(phone, 'sync-3-offline-360'); await shot(laptop, 'sync-4-offline');
  await phone.context().setOffline(false); await phone.locator('.syncchip.synced').waitFor();
  await laptop.context().setOffline(false);
  check(await waitFor(async () => (await turns(phone)).length === 4 && (await turns(laptop)).length === 4), 'both offline entries merge after reconnect');
  check(await waitFor(async () => JSON.stringify((await books(phone)).log) === JSON.stringify((await books(laptop)).log)), 'both devices converge to the identical hash chain');
  for (const p of [phone, laptop]) {
    const b = await books(p);
    check(verifyBackup(b) && new Set(b.log.map((e) => e.id)).size === b.log.length, 'merged entries are unique and the chain verifies');
  }
  const offlineJoin = await device(360, 800, code);
  await offlineJoin.route('**/api/sync/**', (route) => new URL(route.request().url()).searchParams.has('have') ? route.abort() : route.continue());
  await offlineJoin.goto(link.replace('#', '?sim&lang=en#'));
  await offlineJoin.getByRole('button', { name: 'I checked the records', exact: true }).waitFor();
  await offlineJoin.locator('.syncchip.offline').waitFor();
  check((await turns(offlineJoin)).length === 4, 'joining receives the merge review before background sync, even if the next poll fails');
  await shot(offlineJoin, 'sync-offline-join-review-360'); await offlineJoin.context().close();
  await stop(); await start();
  await phone.reload(); await laptop.reload();
  await phone.locator('.syncchip.synced').waitFor(); await laptop.locator('.syncchip.synced').waitFor();
  check((await turns(phone)).length === 4 && (await turns(laptop)).length === 4, 'server restart and browser reload preserve all entries');
  for (const p of [phone, laptop]) await p.getByRole('button', { name: 'I checked the records', exact: true }).waitFor();
  check(true, 'offline merge review notice reaches both devices and survives restart');
  await shot(phone, 'sync-review-notice-360');
  for (const p of [phone, laptop]) await p.getByRole('button', { name: 'I checked the records', exact: true }).click();
  for (const p of [phone, laptop]) await p.locator('.stepper button', { hasText: 'Close' }).click();
  // the close screen can render before the merged entries reach it
  const sameTotals = async () => { const a = await phone.locator('.totals').innerText(), b = await laptop.locator('.totals').innerText(); return a === b && /1,000/.test(a); };
  check(await waitFor(sameTotals), 'both screens show savings 1,000 and identical meeting totals');
  for (const p of [phone, laptop]) await p.locator('.cashbox .showbook').click();
  check(await phone.locator('.cashbox .num').innerText() === await laptop.locator('.cashbox .num').innerText(), 'both screens show identical closing cash');
  await shot(phone, 'sync-5-same-totals-360'); await shot(laptop, 'sync-6-same-totals');
  for (const lang of ['te', 'hi', 'en']) {
    await phone.goto(base + '?sim&lang=' + lang); await phone.locator('.syncchip.synced').waitFor();
    const chip = phone.locator('.syncchip'), box = await chip.boundingBox();
    check(box && box.x >= 0 && box.x + box.width <= 360 && await chip.locator('.sct').isVisible() && !!await chip.getAttribute('aria-label'), `${lang}: sync chip fits 360 px with visible text and an accessible label`);
    await shot(phone, `sync-chip-${lang}-360`);
    const beforeBusy = await books(phone);
    await phone.route('**/api/sync/*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"sync busy"}' }));
    await phone.locator('.syncchip.busy').waitFor(); const busyBox = await chip.boundingBox();
    check(busyBox && busyBox.x >= 0 && busyBox.x + busyBox.width <= 360 && await chip.locator('.sct').isVisible() && !!await chip.getAttribute('aria-label'), `${lang}: busy server status fits 360 px with visible text and stays accessible`);
    await shot(phone, `sync-busy-${lang}-360`);
    await phone.unroute('**/api/sync/*'); await phone.locator('.syncchip.synced').waitFor();
    check(JSON.stringify((await books(phone)).log) === JSON.stringify(beforeBusy.log), `${lang}: busy server retries automatically without changing local books`);
  }

  // Finish every member, give one loan and lock using only typed words and the keypad controls.
  await phone.locator('.stepper button', { hasText: 'Payments' }).click();
  const remaining = (await books(phone)).group.members.slice(4);
  for (let i = 0; i < remaining.length; i++) await save(phone, `${remaining[i].name} savings 100`, 5 + i);
  check(await waitFor(async () => JSON.stringify((await books(phone)).log) === JSON.stringify((await books(laptop)).log)), 'all payments reach the server before a late join');
  const teDigits = ['సున్నా', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది'];
  const late = await device(360, 800, [...code].map((digit) => teDigits[Number(digit)]).join(' '));
  await late.goto(link.replace('#', '?sim&lang=en#'));
  await late.getByRole('heading', { name: /Loan request/ }).waitFor();
  check((await turns(late)).length === 12, 'a late join accepts Telugu digit words and opens Loans after everyone has paid');
  await shot(late, 'sync-late-join-loans-360');
  await laptop.locator('.stepper button').nth(2).click();
  await type(laptop, 'Anjamma loan 1000 for goats ten months'); await type(laptop, 'give');
  await type(phone, 'Anjamma loan 1000 for goats ten months'); await type(phone, 'give'); await type(phone, 'yes');
  check(await waitFor(async () => (await books(laptop)).log.some((e) => e.type === 'loan' && e.member === 'm8')), 'a new loan reaches the device holding an older approval');
  await laptop.locator('.note.warn[role="alert"]').waitFor();
  const staleConfirm = laptop.locator('.dock button.yes.primary');
  check(await staleConfirm.count() === 0, 'a received active loan removes the stale disbursement confirmation');
  if (await staleConfirm.count()) await staleConfirm.click();
  await type(laptop, 'yes');
  check((await books(laptop)).log.filter((e) => e.type === 'loan' && e.member === 'm8' && e.values.decision === 'given').length === 1, 'confirming after the remote grant cannot give that member a second loan');
  await shot(laptop, 'sync-stale-loan-approval');
  await type(phone, 'Venkayamma loan 1000 for goats ten months');
  await type(phone, 'give'); await type(phone, 'yes');
  check(await waitFor(async () => (await books(phone)).log.some((e) => e.type === 'loan' && e.values.decision === 'given')), 'no keys: typed loan saves');
  await type(phone, 'close meeting'); await type(phone, 'yes');
  check(await waitFor(async () => (await books(phone)).log.some((e) => e.type === 'close')), 'no keys: all twelve turns and a loan finish in a locked meeting');
  check(await waitFor(async () => JSON.stringify((await books(phone)).log) === JSON.stringify((await books(laptop)).log)), 'finished meeting reaches the other device');
  await shot(phone, 'sync-7-complete-meeting-360');
  const lockedJoin = await device(360, 800, [...code].map((digit) => String.fromCharCode('०'.charCodeAt(0) + Number(digit))).join(''));
  await lockedJoin.goto(link.replace('#', '?sim&lang=en#')); await lockedJoin.locator('[data-start]').waitFor();
  check((await books(lockedJoin)).log.some((e) => e.type === 'close'), 'joining locked books opens Home with the finished meeting intact');

  // A peer must never silently replace an entry's input evidence while reusing its id.
  const untouched = await books(laptop), altered = structuredClone(untouched);
  altered.log.find((e) => e.type === 'turn').chosenText = 'changed transcript for the same saved entry';
  const canonical = (v) => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']'
    : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}' : JSON.stringify(v);
  let previous = '0'.repeat(64);
  altered.log = altered.log.map(({ hash, prevHash, ...body }) => {
    const next = createHash('sha256').update(previous + canonical(body)).digest('hex');
    const entry = { ...body, prevHash: previous, hash: next }; previous = next; return entry;
  });
  check(verifyBackup(altered), 'conflict fixture has a valid hash chain, so the id comparison must catch it');
  let unexpectedPushes = 0;
  await laptop.route('**/api/sync/**', async (route) => {
    if (route.request().method() === 'PUT') { unexpectedPushes++; await route.abort(); return; }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ backup: altered, head: altered.log.at(-1).hash, count: altered.log.length }) });
  });
  await laptop.setViewportSize({ width: 360, height: 800 });
  await laptop.locator('.syncchip.conflict').waitFor({ timeout: 10000 });
  check(unexpectedPushes === 0 && JSON.stringify((await books(laptop)).log) === JSON.stringify(untouched.log), 'conflicting evidence preserves local books and sends no replacement');
  await shot(laptop, 'sync-conflict-360');

  // A second tab saves a payment while the first tab is still downloading a join.
  const localPage = await device(360, 800);
  await localPage.goto(base + '?sim&lang=en'); await localPage.locator('[data-start]').waitFor();
  await type(localPage, 'start meeting'); await type(localPage, 'all present');
  await localPage.locator('.bigname').waitFor();
  const joining = await localPage.context().newPage(); pages.push(joining); joining.errs = []; joining.alerts = [];
  joining.on('pageerror', (e) => joining.errs.push(e.message));
  joining.on('dialog', (d) => { if (d.type() === 'alert') joining.alerts.push(d.message()); return d.accept(d.type() === 'prompt' ? code : undefined); });
  let releaseJoin, joinEntered;
  const blocked = new Promise((r) => { releaseJoin = r; }), entered = new Promise((r) => { joinEntered = r; });
  await joining.route('**/api/sync/**', async (route) => {
    if (!route.request().url().endsWith('/status')) { joinEntered(); await blocked; }
    await route.continue();
  });
  await joining.goto(link.replace('#', '?sim&lang=en#')); await entered;
  await save(localPage, 'savings 100', 1); const savedWhileJoining = await books(localPage);
  releaseJoin();
  check(await waitFor(async () => joining.alerts.some((message) => message.includes('local books or sync settings changed'))), 'slow join clearly refuses to replace books changed in another tab');
  check(JSON.stringify((await books(joining)).log) === JSON.stringify(savedWhileJoining.log), 'payment saved during the join remains intact in both tabs');
  await shot(joining, 'sync-join-race-360');

  // A plain static host, with no server.mjs or API routes.
  staticServer = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    const file = resolve(dist, '.' + path);
    if (file !== dist && !file.startsWith(dist + sep)) { res.writeHead(404); res.end(); return; }
    let data, ext;
    try { data = readFileSync(file); ext = extname(file); } catch { data = readFileSync(join(dist, 'index.html')); ext = '.html'; }
    res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' })[ext] || 'application/octet-stream' }); res.end(data);
  });
  await new Promise((r) => staticServer.listen(0, '127.0.0.1', r));
  const staticPage = await device();
  await staticPage.goto(`http://127.0.0.1:${staticServer.address().port}/?sim&lang=en`);
  await staticPage.getByRole('button', { name: /Settings/ }).first().click();
  await staticPage.locator('.card.sync button', { hasText: 'Turn on' }).click();
  await staticPage.getByText('Sync needs the app server.', { exact: false }).waitFor();
  check(await staticPage.locator('[data-start]').isVisible(), 'static host explains server requirement and keeps main screen working');
  await shot(staticPage, 'sync-static-host-360');
  check(pages.every((p) => p.errs.length === 0), 'no browser page errors');
} catch (e) {
  check(false, e.stack || e.message);
  for (let i = 0; i < pages.length; i++) if (!pages[i].isClosed()) await shot(pages[i], `sync-failure-${i}`).catch(() => {});
} finally {
  await browser?.close(); await stop();
  if (staticServer?.listening) await new Promise((r) => staticServer.close(r));
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Screenshots: ${out}`);
process.exitCode = failed ? 1 : 0;
