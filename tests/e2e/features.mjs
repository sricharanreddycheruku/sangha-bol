// The sample group through one English meeting with simulated words, checking the additions on each screen:
// bank due and phone in settings, overdue line at roll call, loan guards and teach-back, month summary at close,
// bank readiness on Reports, reminders and voice receipts on Records. Headless and muted.
// Run after npm run build, with PLAYWRIGHT_CORE and CHROME set if needed. PORT default 8091, OUT for screenshots.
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
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'features-shots-'))); mkdirSync(out, { recursive: true });
const port = process.env.PORT || '8091';
const env = { ...process.env, PORT: port, SYNC_DIR: mkdtempSync(join(tmpdir(), 'features-data-')), NO_ENV_FILE: '1' };
delete env.SARVAM_API_KEY; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(repo, 'server.mjs')], { env, cwd: repo, stdio: 'ignore', windowsHide: true });
const base = `http://127.0.0.1:${port}/`;
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const wait = async (f, limit = 6000) => { const until = Date.now() + limit; do { if (await f()) return true; await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < until); return false; };
const data = (page) => page.evaluate(() => new Promise((done) => {
  const r = indexedDB.open('sangha-bol'); r.onsuccess = () => { const tx = r.result.transaction(['log', 'kv']); const log = tx.objectStore('log').getAll(), group = tx.objectStore('kv').get('group'); tx.oncomplete = () => { done({ group: group.result, log: log.result }); r.result.close(); }; };
}));
const type = async (page, text, pause = 90) => { const box = page.locator('input[aria-label="simulate speech"]'); await box.fill(text); await box.press('Enter'); if (pause) await page.waitForTimeout(pause); };
const shot = (page, name) => page.screenshot({ path: join(out, name + '.png') });
const shotOf = (loc, name) => loc.screenshot({ path: join(out, name + '.png') });
const inView = async (page, loc) => { const b = await loc.boundingBox(); const w = page.viewportSize().width; return !!b && b.x >= 0 && b.x + b.width <= w + 1; };

try {
  if (!(await wait(async () => { try { return (await fetch(base + 'healthz')).ok; } catch { return false; } }))) throw new Error('server did not start');
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(base + '?sim&lang=en'); await page.locator('[data-start]').waitFor();
    // the member marked absent has an opening loan, so her instalment is overdue at the next meeting
    const absentIx = Math.max(0, (await data(page)).group.members.findIndex((m) => m.openingLoan > 0));

    // settings: next bank instalment and one member's WhatsApp number
    await page.getByRole('button', { name: 'Settings' }).click();
    const extras = page.locator('.extras');
    const soon = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
    await extras.locator('input[type="date"]').fill(soon);
    await extras.locator('input[inputmode="numeric"]').fill('12000');
    await extras.locator('.phonebox > summary').click();
    await extras.locator('input[type="tel"]').nth(absentIx).fill('9876543210');
    await extras.locator('xpath=..').getByRole('button', { name: 'Save' }).click();
    await page.locator('.settings .note', { hasText: 'Saved' }).waitFor();
    const g0 = (await data(page)).group;
    check(g0.bankDue?.amount === 12000 && g0.bankDue?.date === soon && Object.values(g0.phones ?? {}).includes('9876543210'), 'settings: bank due and phone saved on the group');
    await extras.scrollIntoViewIfNeeded(); await shot(page, 'en-settings-extras');
    check(await inView(page, extras.locator('input[type="tel"]').first()), 'settings: phone field fits the phone width');
    await page.getByRole('button', { name: 'Settings' }).click();

    await type(page, 'start meeting');
    await page.locator('.rollcall, section').first().waitFor();
    check(await page.locator('.note.overdue').count() === 0, 'roll call: no overdue line when nobody is behind');
    for (let i = 0; i < 12; i++) {
      await type(page, i === absentIx ? 'absent' : 'present');
      if (!(await wait(async () => (await data(page)).log.filter((e) => e.type === 'attendance').length === i + 1))) throw new Error(`roll call stalled at ${i + 1}`);
    }
    await page.locator('.turn .bigname').waitFor();
    for (let i = 0; i < 11; i++) {
      const name = await page.locator('.turn .bigname').innerText();
      await type(page, 'yes'); await type(page, 'yes', 0);
      if (!(await wait(async () => (await data(page)).log.filter((e) => e.type === 'turn').length === i + 1))) throw new Error(`turn stalled at ${i + 1}`);
      if (i < 10) await wait(async () => (await page.locator('.turn .bigname').innerText().catch(() => name)) !== name);
    }

    // loan: other-loans question and the two-thirds vote at the decision, then the member says the terms back
    await page.locator('.loan, section').first().waitFor();
    await type(page, 'Venkayamma loan 1000 for goats ten months');
    const guard = page.locator('.card.guard'), vote = page.locator('.card.vote');
    check(await guard.waitFor({ timeout: 4000 }).then(() => true, () => false) && await vote.isVisible(), 'loan: other-loans question and vote line shown at the decision');
    check(/two thirds|of \d+ present/i.test(await vote.innerText()) || /\d/.test(await vote.innerText()), 'loan: vote line names how many yes votes are needed');
    await guard.getByRole('button', { name: 'No other loan' }).click();
    await guard.scrollIntoViewIfNeeded(); await shot(page, 'en-loan-guards');
    check(await inView(page, guard) && await inView(page, vote), 'loan: guard and vote cards fit the phone width');
    await type(page, 'give'); await type(page, 'yes');
    if (!(await wait(async () => (await data(page)).log.some((e) => e.type === 'loan' && e.values.decision === 'given')))) throw new Error('loan did not save');
    const teach = page.locator('.card.teach');
    check(await teach.waitFor({ timeout: 4000 }).then(() => true, () => false), 'loan: teach-back asks the member to say the terms');
    const loan = (await data(page)).log.find((e) => e.type === 'loan');
    await type(page, `${loan.values.amount}, ${loan.values.months} months`);
    check(/each month|instalment/i.test(await teach.innerText()), 'loan: teach-back asks again only for the missed instalment');
    await type(page, String(loan.values.instalment));
    check(await page.locator('.card.teach.ok').waitFor({ timeout: 4000 }).then(() => true, () => false), 'loan: teach-back finishes when all three are said');
    await teach.scrollIntoViewIfNeeded(); await shot(page, 'en-loan-teachback');

    // close: month summary with the bank instalment, reminders and next dues
    await type(page, 'close meeting');
    const month = page.locator('.card.monthsum');
    check(await month.waitFor({ timeout: 4000 }).then(() => true, () => false), 'close: month summary card shown');
    check(/Bank instalment/.test(await month.innerText()) && /12,000/.test(await month.innerText()), 'close: summary includes the bank instalment due');
    await month.scrollIntoViewIfNeeded(); await shot(page, 'en-close-summary');
    const remind = page.locator('.remind a[href*="wa.me"]');
    check(await remind.count() >= 1 && /9876543210/.test(await remind.first().getAttribute('href')), 'close: WhatsApp reminder for the absent member uses her saved number');
    await page.locator('.remind').scrollIntoViewIfNeeded(); await shot(page, 'en-close-reminders');
    await type(page, 'yes');
    if (!(await wait(async () => (await data(page)).log.some((e) => e.type === 'close')))) throw new Error('meeting did not lock');

    // records: voice receipts and reminders for the locked meeting
    await page.locator('.sendrc').first().waitFor();
    const rc = page.locator('.sendrc').first();
    await rc.locator('summary').click(); await rc.scrollIntoViewIfNeeded();
    check(await rc.locator('.vrrow').count() >= 10, 'records: a voice receipt to share for each member who paid');
    check(await inView(page, rc.locator('.vrrow').first()), 'records: receipt rows fit the phone width');
    await shot(page, 'en-records-receipts');
    const b = await data(page);
    check(verifyBackup(b), 'books: chain verifies with the new group fields');

    // next meeting: the absent member's missed instalment is read out before the first name
    await page.getByRole('button', { name: /Home/ }).first().click();
    await type(page, 'start meeting');
    const od = page.locator('.note.overdue');
    check(await od.waitFor({ timeout: 4000 }).then(() => true, () => false) && (await od.innerText()).includes(b.group.members[absentIx].name), 'roll call: overdue line names the member who missed');
    check(await inView(page, od), 'roll call: overdue line fits the phone width');
    await shot(page, 'en-rollcall-overdue');

    // reports: bank readiness card
    await page.getByRole('button', { name: /Home/ }).first().click();
    await page.getByRole('button', { name: /Reports/ }).first().click();
    const card = page.locator('.rp-pancha');
    check(await card.waitFor({ timeout: 4000 }).then(() => true, () => false) && /bank decides/i.test(await card.innerText()), 'reports: bank readiness card shown');
    await card.scrollIntoViewIfNeeded(); await shot(page, 'en-reports-bank');

    // bank / federation view: read-only books for a bank officer, printable
    await page.getByRole('button', { name: 'Bank / federation view' }).click();
    const bv = page.locator('section.bv');
    check(await bv.waitFor({ timeout: 4000 }).then(() => true, () => false), 'bank view: opens from Reports');
    const bvText = await bv.innerText();
    check(/Records intact/.test(bvText) && /Bank readiness/.test(bvText) && /\d\/5/.test(bvText), 'bank view: records intact and readiness score shown');
    check(await bv.locator('.bv-table').first().locator('tbody tr').count() === b.group.members.length, 'bank view: one row per member');
    check(/Last meetings/.test(bvText) && /Overdue instalments/.test(bvText), 'bank view: overdue and last meetings shown');
    check(await bv.locator('input, textarea, select').count() === 0, 'bank view: nothing editable');
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check(fits && await inView(page, bv.locator('.bv-table').first()), 'bank view: fits the phone width with no sideways scroll');
    await page.screenshot({ path: join(out, 'en-bank-view.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: join(out, 'en-bank-view-wide.png'), fullPage: true });
    await page.emulateMedia({ media: 'print' });
    check(!(await bv.locator('.noprint').first().isVisible()), 'bank view: print layout hides the buttons');
    await page.screenshot({ path: join(out, 'en-bank-view-print.png'), fullPage: true });
    await page.emulateMedia({ media: 'screen' }); await page.setViewportSize({ width: 390, height: 844 });
    await bv.getByRole('button', { name: 'Back' }).click();
    check(await page.locator('.rp-pancha').waitFor({ timeout: 4000 }).then(() => true, () => false), 'bank view: Back returns to Reports');
    check(errors.length === 0, `no page errors (${errors.join('; ') || 'none'})`);
  } catch (e) { check(false, e.message); await shot(page, 'en-failure'); }
  await ctx.close();
} finally {
  await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; }
}
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Simulated words only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
