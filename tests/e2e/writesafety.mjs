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
const env = { ...process.env, PORT: port }; delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1"; delete env.GEMINI_API_KEY;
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
      for (const [name, phrase, decision] of [
        ['Anjamma', { te: 'సరే వద్దు', hi: 'हाँ मत दो', en: "yes don't give" }[lang], 'refused'],
        ['Bhavani', { te: 'సరే వచ్చే నెల', hi: 'हाँ अगले महीने', en: 'yes next month' }[lang], 'next_month'],
      ]) {
        await type(page, `${name} loan 1000 for goats ten months`); await type(page, 'give');
        const beforeDecision = (await books(page)).log.filter((e) => e.type === 'loan').length;
        await type(page, phrase);
        check((await books(page)).log.filter((e) => e.type === 'loan').length === beforeDecision, `${lang}: a yes with ${decision} never confirms the earlier disbursement`);
        await page.screenshot({ path: join(out, `${lang}-${decision}-confirmation.png`), fullPage: true });
        await type(page, 'yes');
        const decisions = (await books(page)).log.filter((e) => e.type === 'loan');
        check(decisions.length === beforeDecision + 1 && decisions.at(-1).values.decision === decision, `${lang}: the changed ${decision} decision saves only after its own confirmation`);
      }
    } catch (e) { check(false, `${lang}: ${e.message}`); await page.screenshot({ path: join(out, `${lang}-failure.png`), fullPage: true }); }
    await context.close();
    const raceContext = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    await raceContext.addInitScript(() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (value, ...args) {
        if (this.name === 'log' && value.type === 'attendance' && window.failAttendanceAt && --window.failAttendanceAt === 0) throw new DOMException('test storage full', 'QuotaExceededError');
        return add.call(this, value, ...args);
      };
    });
    const racePage = await raceContext.newPage(), raceErrors = []; racePage.on('pageerror', (e) => raceErrors.push(e.message));
    try {
      await racePage.goto(base + '?sim&lang=' + lang); await racePage.locator('[data-start]').waitFor(); await type(racePage, 'start meeting');
      await racePage.locator('.dock button.primary').evaluate((button) => { button.click(); button.click(); });
      await racePage.locator('.screen:not(.two) .readback').waitFor(); await racePage.waitForTimeout(150);
      const bulk = await books(racePage);
      check(bulk.log.filter((e) => e.type === 'attendance').length === 12 && verifyBackup(bulk), `${lang}: a rapid double tap marks the group exactly once`);
      await racePage.screenshot({ path: join(out, `${lang}-bulk-double.png`), fullPage: true });
      await racePage.evaluate(() => { window.failAttendanceAt = 4; });
      await type(racePage, 'no');
      check((await books(racePage)).log.length === bulk.log.length + 3, `${lang}: failed undo preserves the marks that already reached storage`);
      await type(racePage, 'no');
      check(await wait(async () => (await books(racePage)).log.filter((e) => e.type === 'attendance' && e.values.status === 'unmarked').length === 12), `${lang}: undo restores all previous attendance marks`);
      check((await books(racePage)).log.length === bulk.log.length + 12, `${lang}: retrying undo does not repeat marks already restored`);
      const beforePartial = await books(racePage); await racePage.evaluate(() => { window.failAttendanceAt = 4; });
      await racePage.locator('.dock button.primary').click(); await racePage.waitForTimeout(250);
      check((await books(racePage)).log.length === beforePartial.log.length + 3, `${lang}: a mid-group storage failure retains exactly the marks that reached storage`);
      await racePage.locator('.dock button.primary').click(); await racePage.locator('.screen:not(.two) .readback').waitFor();
      const repaired = await books(racePage);
      check(repaired.log.length === beforePartial.log.length + 12 && verifyBackup(repaired), `${lang}: retry saves only the remaining marks and keeps a valid chain`);
      await type(racePage, 'no');
      check(await wait(async () => await racePage.locator('.nchip.un').count() === 12, 1500), `${lang}: undo after a partial group retry restores every original mark`);
      check((await books(racePage)).log.length === repaired.log.length + 12, `${lang}: undo includes marks saved before the failed group operation`);
      await racePage.locator('.dock button.primary').click(); await racePage.locator('.screen:not(.two) .readback').waitFor();
      const beforeToggle = (await books(racePage)).log.length;
      await racePage.locator('.nchip', { hasText: 'Mary' }).evaluate((button) => { button.click(); button.click(); }); await racePage.waitForTimeout(250);
      const toggled = await books(racePage);
      check(toggled.log.length === beforeToggle + 1 && toggled.log.at(-1).member === 'm10' && toggled.log.at(-1).values.status === 'absent', `${lang}: a repeated attendance tap saves one deliberate change`);
      check(raceErrors.length === 0, `${lang}: repeated roll-call actions produce no browser errors`);
      await racePage.screenshot({ path: join(out, `${lang}-bulk-recovered.png`), fullPage: true });
    } catch (e) { check(false, `${lang}: repeated actions: ${e.message}`); await racePage.screenshot({ path: join(out, `${lang}-bulk-failure.png`), fullPage: true }); }
    await raceContext.close();
    const resumeContext = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    await resumeContext.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key, ...args) {
        if (this.name === 'kv' && key === 'session' && window.failSessionStep === value?.step) {
          window.failSessionStep = null;
          // An existing key makes this request fail asynchronously and abort its transaction.
          return this.add(value, key);
        }
        return put.call(this, value, key, ...args);
      };
    });
    const resumePage = await resumeContext.newPage(), resumeErrors = []; resumePage.on('pageerror', (e) => resumeErrors.push(e.message));
    try {
      await resumePage.goto(base + '?sim&lang=' + lang); await resumePage.locator('[data-start]').waitFor(); await type(resumePage, 'start meeting');
      await resumePage.evaluate(() => { window.failSessionStep = 'rollcall'; }); await type(resumePage, 'present');
      const first = await books(resumePage), atomicFirst = first.log.filter((e) => e.type === 'attendance').length === 0 && first.session.index === 0;
      check(atomicFirst, `${lang}: a failed next-member position rolls the attendance mark back too`);
      if (!atomicFirst) throw new Error('attendance and its next position were stored separately');
      await resumePage.reload(); await resumePage.locator('.bigname', { hasText: 'Saraswathi' }).waitFor(); await type(resumePage, 'present');
      await resumePage.reload(); await resumePage.locator('.bigname', { hasText: 'Lakshmi' }).waitFor();
      check((await books(resumePage)).log.filter((e) => e.type === 'attendance').length === 1, `${lang}: reload resumes at the next unsaved attendance exactly once`);
      for (let i = 1; i < 11; i++) await type(resumePage, 'present');
      await resumePage.locator('.bigname', { hasText: 'Bhavani' }).waitFor();
      await resumePage.evaluate(() => { window.failSessionStep = 'turns'; }); await type(resumePage, 'present');
      const last = await books(resumePage);
      check(last.log.filter((e) => e.type === 'attendance').length === 11 && last.session.step === 'rollcall' && last.session.index === 11, `${lang}: failure at the last name keeps the final attendance and Payments transition together`);
      await resumePage.reload(); await resumePage.locator('.bigname', { hasText: 'Bhavani' }).waitFor(); await type(resumePage, 'present');
      await resumePage.reload(); await resumePage.locator('.turn .bigname', { hasText: 'Saraswathi' }).waitFor();
      const finished = await books(resumePage);
      check(finished.log.filter((e) => e.type === 'attendance').length === 12 && finished.session.step === 'turns' && verifyBackup(finished), `${lang}: final attendance retry resumes Payments with twelve marks and a valid chain`);
      check(resumeErrors.length === 0, `${lang}: failed position writes produce no unhandled browser errors`);
      await resumePage.screenshot({ path: join(out, `${lang}-roll-resumed.png`), fullPage: true });
    } catch (e) { check(false, `${lang}: attendance resume: ${e.message}`); await resumePage.screenshot({ path: join(out, `${lang}-roll-resume-failure.png`), fullPage: true }); }
    await resumeContext.close();
    for (const action of ['undo', 'retry', 'retry-current']) {
      const namedContext = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
      await namedContext.addInitScript(() => {
        const add = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (value, ...args) {
          if (this.name === 'log' && value.type === 'attendance' && window.failAttendanceAt && --window.failAttendanceAt === 0) throw new DOMException('test storage full', 'QuotaExceededError');
          return add.call(this, value, ...args);
        };
      });
      const namedPage = await namedContext.newPage(), namedErrors = []; namedPage.on('pageerror', (e) => namedErrors.push(e.message));
      try {
        await namedPage.goto(base + '?sim&lang=' + lang); await namedPage.locator('[data-start]').waitFor(); await type(namedPage, 'start meeting');
        await namedPage.evaluate((count) => { window.failAttendanceAt = count; }, action === 'retry-current' ? 3 : 2);
        const sentence = 'Saraswathi Lakshmi Padma present'; await type(namedPage, sentence);
        check((await books(namedPage)).log.filter((e) => e.type === 'attendance').length === (action === 'retry-current' ? 2 : 1), `${lang} ${action}: named attendance failure retains only completed marks`);
        if (action === 'retry-current') check(await namedPage.locator('.readback[role="status"]').count() === 0, `${lang}: a failed current-member mark never displays a completed named-group read-back`);
        if (action !== 'undo') { await type(namedPage, sentence); await namedPage.locator('.bigname', { hasText: 'Ramanamma' }).waitFor(); }
        await type(namedPage, 'no');
        check(await wait(async () => await namedPage.locator('.nchip.un').count() === 12, 1500), `${lang} ${action}: named attendance undo restores every original status`);
        const undone = await books(namedPage), count = action === 'undo' ? 2 : 6;
        check(undone.log.filter((e) => e.type === 'attendance').length === count && verifyBackup(undone), `${lang} ${action}: named recovery saves each mark and reversal once`);
        check(namedErrors.length === 0, `${lang} ${action}: named recovery produces no page error`);
        await namedPage.screenshot({ path: join(out, `${lang}-named-${action}.png`), fullPage: true });
      } catch (e) { check(false, `${lang} ${action}: named recovery: ${e.message}`); await namedPage.screenshot({ path: join(out, `${lang}-named-${action}-failure.png`), fullPage: true }); }
      await namedContext.close();
    }
  }
} finally { await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; } }
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Simulated storage failures only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
