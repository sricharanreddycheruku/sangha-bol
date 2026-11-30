// Group questions on the payments step, the quorum block and warnings on a loan, English captions and the books-age badge.
// Simulated words only. Run after npm run build, with PLAYWRIGHT_CORE and CHROME set if needed. Headless and muted only.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'groupask-shots-'))); mkdirSync(out, { recursive: true });
const port = process.env.PORT || '8096';
const env = { ...process.env, PORT: port, SYNC_DIR: join(out, 'data'), NO_ENV_FILE: '1' }; delete env.SARVAM_API_KEY; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(repo, 'server.mjs')], { env, cwd: repo, stdio: 'ignore', windowsHide: true });
const base = `http://127.0.0.1:${port}/`;
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const wait = async (f, limit = 6000) => { const until = Date.now() + limit; do { if (await f()) return true; await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < until); return false; };
const data = (page) => page.evaluate(() => new Promise((done) => {
  const r = indexedDB.open('sangha-bol'); r.onsuccess = () => { const tx = r.result.transaction(['log']); const log = tx.objectStore('log').getAll(); tx.oncomplete = () => { done(log.result); r.result.close(); }; };
}));
const type = async (page, text, pause = 150) => { const box = page.locator('input[aria-label="simulate speech"]'); await box.fill(text); await box.press('Enter'); if (pause) await page.waitForTimeout(pause); };
const shot = (page, name) => page.screenshot({ path: join(out, name + '.png') });
const text = (page, sel) => page.locator(sel).allInnerTexts().then((x) => x.join(' | '));
const fresh = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page };
};
const errors = [];
const LOANS = 'అప్పులు';
try {
  if (!(await wait(async () => { try { return (await fetch(base + 'healthz')).ok; } catch { return false; } }))) throw new Error('server did not start');
  browser = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--mute-audio'] });

  // five of twelve present: group questions on turns, then no loan can be given
  {
    const { ctx, page } = await fresh();
    try {
      await page.goto(base + '?sim&lang=te'); await page.locator('[data-start]').waitFor();
      check((await text(page, '.booksage')).includes('ఇంకా ఏ మీటింగ్ ముగించలేదు'), 'home: books badge says no meeting closed yet');
      await type(page, 'మీటింగ్ మొదలు పెట్టు');
      for (let i = 0; i < 12; i++) {
        await type(page, i < 5 ? 'ఉన్నాను' : 'రాలేదు');
        if (!(await wait(async () => (await data(page)).filter((e) => e.type === 'attendance').length === i + 1))) throw new Error(`roll call stalled at ${i + 1}`);
      }
      await page.locator('.turn .bigname', { hasText: 'Saraswathi' }).waitFor();
      await type(page, 'ఎవరు ఇవ్వలేదు?');
      check(await wait(async () => (await text(page, '.turn .readback')).includes('ఇంకా ఇవ్వనివారు 5')), 'turn: "who has not paid" lists the five present');
      await type(page, 'किसने नहीं दिया');
      check(await wait(async () => (await text(page, '.turn .readback')).includes('ఇంకా ఇవ్వనివారు 5')), 'turn: the Hindi question is answered, not read as zero amounts');
      await type(page, 'ఈ రోజు ఎంత వచ్చింది');
      check(await wait(async () => (await text(page, '.turn .readback')).includes('మొత్తం 0')), 'turn: "how much came today" gives the totals');
      check((await data(page)).filter((e) => e.type === 'turn').length === 0 && (await page.locator('.turn .bigname').innerText()) === 'Saraswathi', 'turn: questions save nothing and stay on the member');
      await type(page, 'సరే'); await type(page, 'సరే');
      check(await wait(async () => (await data(page)).filter((e) => e.type === 'turn').length === 1), 'turn: yes, yes still saves the turn after a question');
      await page.locator('.turn .bigname', { hasText: 'Lakshmi' }).waitFor();
      await type(page, 'evaru ivvaledu');
      check(await wait(async () => { const r = await text(page, '.turn .readback'); return r.includes('ఇంకా ఇవ్వనివారు 4') && !r.includes('Saraswathi'); }), 'turn: the paid member leaves the unpaid list');
      await shot(page, 'turn-group-question');

      // captions: off by default, on from the header, English under what was said, kept after a reload
      check((await page.locator('.ccap').count()) === 0, 'captions: off by default');
      const cc = page.getByRole('button', { name: 'మాటల కింద ఇంగ్లీష్ చూపండి' });
      await cc.click();
      check((await cc.getAttribute('aria-pressed')) === 'true', 'captions: toggle is pressed');
      await type(page, 'ఈ రోజు ఎంత వచ్చింది');
      check(await wait(async () => (await text(page, '.ccap')).startsWith('Today savings')), 'captions: English shown under the Telugu answer');
      await shot(page, 'turn-captions-on');
      await page.reload(); await page.locator('.turn .bigname').waitFor();
      check((await page.getByRole('button', { name: 'మాటల కింద ఇంగ్లీష్ చూపండి' }).getAttribute('aria-pressed')) === 'true'
        && (await page.evaluate(() => localStorage.getItem('sb-captions'))) === '1', 'captions: setting kept after a reload');

      await page.getByRole('button', { name: LOANS }).first().click();
      await type(page, 'వెంకాయమ్మకు వెయ్యి అప్పు మేకల కోసం పది నెలలు');
      check(await wait(async () => (await text(page, '.note.warn')).includes('12 మందిలో 5 మందే')), 'loan: no-quorum note at the decision');
      await type(page, 'ఇవ్వండి'); await type(page, 'సరే', 400);
      check(!(await data(page)).some((e) => e.type === 'loan') && (await page.locator('.dock .yes.primary').count()) === 0, 'loan: give is blocked with 5 of 12 present');
      await type(page, 'వద్దు'); await type(page, 'సరే');
      check(await wait(async () => (await data(page)).some((e) => e.type === 'loan' && e.values.decision === 'refused')), 'loan: refusing still works without quorum');
      await shot(page, 'loan-no-quorum');
    } catch (e) { check(false, 'quorum run: ' + e.message); await shot(page, 'quorum-failure'); }
    await ctx.close();
  }

  // all present, nothing paid yet: a big loan is warned about but can still be given
  {
    const { ctx, page } = await fresh();
    try {
      await page.goto(base + '?sim&lang=te'); await page.locator('[data-start]').waitFor();
      await type(page, 'మీటింగ్ మొదలు పెట్టు'); await type(page, 'అందరూ ఉన్నారు'); await type(page, 'తర్వాతి');
      await page.locator('.turn .bigname').waitFor();
      await page.getByRole('button', { name: LOANS }).first().click();
      await type(page, 'వెంకాయమ్మకు 20000 అప్పు మేకల కోసం పది నెలలు');
      check(await wait(async () => { const w = await text(page, '.note.warn'); return w.includes('నాలుగు రెట్లు') && w.includes('బ్యాంకు'); }), 'loan: savings and cash warnings shown before the vote');
      await shot(page, 'loan-warning');
      await type(page, 'ఇవ్వండి'); await type(page, 'సరే');
      check(await wait(async () => (await data(page)).some((e) => e.type === 'loan' && e.values.decision === 'given' && e.values.amount === 20000)), 'loan: warnings inform and do not block');
    } catch (e) { check(false, 'warning run: ' + e.message); await shot(page, 'warning-failure'); }
    await ctx.close();
  }

  // books last closed 14 Nov: amber once more than 45 days have gone
  {
    const { ctx, page } = await fresh();
    try {
      await ctx.clock.setFixedTime(new Date('2027-01-10T10:00:00'));
      await page.goto(base + '?sim&lang=te&screen=records'); await page.waitForTimeout(800);
      await page.goto(base + '?sim&lang=te'); await page.locator('[data-start]').waitFor();
      const b = page.locator('.booksage');
      check((await b.innerText()).includes('57 రోజుల క్రితం') && (await b.getAttribute('class')).includes('late'), 'home: badge is amber 57 days after the last close');
      await type(page, 'ఎవరి వాయిదా బాకీ?');
      check(await wait(async () => (await text(page, '.home .readback')).includes('వాయిదా బాకీ')), 'home: the overdue question is answered');
      await shot(page, 'home-badge');
    } catch (e) { check(false, 'badge run: ' + e.message); await shot(page, 'badge-failure'); }
    await ctx.close();
  }
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
} finally {
  await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; }
}
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Simulated words only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
