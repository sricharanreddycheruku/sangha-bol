// Browser check of the finale extras: language by ear, group consent at roll call, the "what did it hear" panel,
// "said by" for another member, the undo countdown, source badges, no saved note when the write fails, the cash
// suspect line, the savings register, a leader's loan with two names, the total repayable and an objection before
// the vote, and the guided tour over ?play.
// Not part of `npx vitest run`. Run after a build:  DIST=dist node tests/e2e/finale_e2.mjs
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT (screenshots), PORT, LANGS=te,hi,en.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const pwPath = process.env.PLAYWRIGHT_CORE || '/home/sricharan_eddy/sangha-bol-buildtest/node_modules/playwright-core';
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const dist = resolve(process.env.DIST || join(repo, 'dist'));
const out = resolve(process.env.OUT || tmpdir());
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };

const port = Number(process.env.PORT) || 18605;
const dir = mkdtempSync(join(tmpdir(), 'sangha-e2-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, f), join(dir, f));
symlinkSync(dist, join(dir, 'dist'));
const env = { ...process.env, PORT: String(port), SYNC_DIR: join(dir, 'data') };
delete env.SARVAM_API_KEY;
delete env.GEMINI_API_KEY;
if (await fetch(`http://127.0.0.1:${port}/healthz`).then(() => true, () => false)) throw new Error(`port ${port} is already in use`);
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;
for (let i = 0; ; i++) {
  try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
  if (i > 50) throw new Error('server did not start');
  await new Promise((r) => setTimeout(r, 100));
}

const W = {
  en: { start: 'start meeting', all: 'all present', yes: 'yes', close: 'close meeting', loan: 'Saraswathi needs a loan', amount: '5000 for buffalo 10 months', give: 'give', object: 'objection', wasIt: 'was it ₹50?', repay: 'pays back' },
  hi: { start: 'मीटिंग शुरू करो', all: 'सब हाज़िर हैं', yes: 'हाँ', close: 'मीटिंग खत्म करो', loan: 'सरस्वती को कर्ज चाहिए', amount: 'पाँच हज़ार भैंस के लिए दस महीने', give: 'दे दो', object: 'आपत्ति', wasIt: '₹50 तो नहीं?', repay: 'लौटाएंगी' },
  te: { start: 'మీటింగ్ మొదలుపెట్టు', all: 'అందరూ ఉన్నారు', yes: 'సరే', close: 'మీటింగ్ ముగింపు', loan: 'సరస్వతికి అప్పు కావాలి', amount: 'ఐదు వేలు గేదె కోసం పది నెలలు', give: 'ఇవ్వండి', object: 'అభ్యంతరం', wasIt: '₹50 ఆ?', repay: 'తిరిగి కట్టాలి' },
};

const readLog = (page) => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('sangha-bol');
  rq.onsuccess = () => { const g = rq.result.transaction('log').objectStore('log').getAll(); g.onsuccess = () => res(g.result); };
}));

const open = async (browser, url) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  await ctx.addInitScript(() => {
    window.__said = [];
    const ss = window.speechSynthesis;
    if (ss) { const orig = ss.speak.bind(ss); ss.speak = (u) => { window.__said.push(u.text); return orig(u); }; }
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + url);
  return { ctx, page, errs };
};

const helpers = (page, lang) => {
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  const said = () => page.evaluate(() => window.__said.join(' | '));
  const shot = async (n) => {
    await page.screenshot({ path: join(out, `${n}-${lang}-360.png`), fullPage: true });
    await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${n}-${lang}-1366.png`), fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 }); await page.waitForTimeout(300);
  };
  const toTurns = async (w) => {
    await say(w.start);
    for (let i = 0; i < 20 && !(await page.$('section.turn')); i++) await say(i ? w.yes : w.all);
    return !!(await page.$('section.turn'));
  };
  return { box, say, said, shot, toTurns };
};

// what she sees, not a full-page capture: the element ends above the fixed dock at 360 and 1366
// end: scroll to the bottom first (the element is below the fold); otherwise reload at that size and let the screen place it
const clearOfDock = async (page, lang, sel, name, end) => {
  for (const [vw, vh] of [[360, 800], [1366, 768]]) {
    await page.setViewportSize({ width: vw, height: vh }); await page.waitForTimeout(400);
    if (end) { await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(300); }
    else { await page.reload(); await page.waitForSelector(sel); await page.waitForTimeout(900); }
    const r = await page.evaluate((q) => ({ end: Math.round(document.querySelector(q).getBoundingClientRect().bottom), dock: Math.round(Math.min(...[...document.querySelectorAll('.dock, form.sim')].filter((x) => x.getClientRects().length).map((x) => x.getBoundingClientRect().top))) }), sel);
    check(r.end <= r.dock + 1, `${lang}: ${vw}: ${name} ends at ${r.end}, dock starts at ${r.dock}`);
    await page.screenshot({ path: join(out, `${name}-view-${lang}-${vw}.png`) });
  }
  await page.setViewportSize({ width: 360, height: 800 }); await page.waitForTimeout(300);
};

const turnCount = async (page) => (await readLog(page)).filter((e) => e.type === 'turn').length;

// A: home, roll call, one turn, a failed save, close with a wrong count, reports
const runA = async (browser, lang) => {
  const w = W[lang];
  const { ctx, page, errs } = await open(browser, '?sim&lang=' + lang);
  const { box, say, said, shot, toTurns } = helpers(page, lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);

  // language by ear: three speaker pills, a tap says a line and keeps the language
  check(await page.locator('.ear [data-ear]').count() === 3, `${lang}: home shows te/hi/en speaker pills`);
  const n0 = (await page.evaluate(() => window.__said.length));
  await page.click(`.ear [data-ear="${lang}"]`); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__said.length) > n0 && await page.isVisible(`.ear [data-ear="${lang}"].on`), `${lang}: a speaker pill says a line in its language`);
  await shot('home-ear');

  // consent: the first meeting tells the group where the voices go before the first name
  await say(w.start);
  await page.waitForSelector('.row.answer', { timeout: 5000 }).catch(() => {});
  check(await page.isVisible('.note.consent'), `${lang}: roll call shows the consent note`);
  await clearOfDock(page, lang, '.note.consent', 'consent', false);
  await shot('consent');
  check(await toTurns(w), `${lang}: on the turns`);

  // what did it hear: words, amounts and the rule, under the read-back
  const who = (await page.textContent('.turn .bigname')).replace(/\s*(గారు|जी)?\?$/, '').trim();
  await say('savings 500');
  check(await page.isVisible('details.heardbox'), `${lang}: "what did it hear" panel is shown`);
  await page.click('details.heardbox summary');
  const hb = await page.textContent('details.heardbox');
  check(hb.includes('savings 500') && hb.includes('₹500'), `${lang}: panel lists the words and ₹500 (${hb.replace(/\s+/g, ' ').slice(0, 90)})`);

  // said by another present member
  const opts = await page.locator('.saidby select option').count();
  check(opts >= 2, `${lang}: "said by" lists herself and the other present members (${opts})`);
  const byId = await page.locator('.saidby select option').nth(1).getAttribute('value');
  await page.selectOption('.saidby select', byId);
  // what she sees scrolled to the end: the open panel ends above the fixed dock
  await clearOfDock(page, lang, 'details.heardbox', 'heard', true);
  await shot('heard');
  for (let i = 0; i < 4 && await turnCount(page) === 0; i++) await say(w.yes);
  const t1 = (await readLog(page)).find((e) => e.type === 'turn');
  check(t1?.values.saidBy === byId && t1?.values.savings === 500, `${lang}: turn saved with saidBy ${t1?.values.saidBy}`);

  // undo countdown and the source badge
  check(await page.isVisible('.savedok .undobar'), `${lang}: saved note shows the undo countdown bar`);
  check(await page.locator('.tag[class*="src-"]').count() >= 1, `${lang}: saved member shows a source badge`);
  await shot('saved');

  // a write that fails says nothing is saved: no new saved note, no entry
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    window.__fail = true;
    IDBObjectStore.prototype.add = function (...a) { if (window.__fail && this.name === 'log') throw new DOMException('fail', 'UnknownError'); return add.apply(this, a); };
  });
  const before = await page.textContent('.savedok').catch(() => '');
  await say('savings 100');
  for (let i = 0; i < 3; i++) await say(w.yes);
  const after = await page.textContent('.savedok').catch(() => '');
  check(await turnCount(page) === 1 && !after.includes('100') && before !== null, `${lang}: failed write saves nothing and shows no new saved note`);
  await page.evaluate(() => { window.__fail = false; });

  // close with a count 450 short: the 500 entry is named as "was it ₹50?"
  await say(w.close);
  for (let i = 0; i < 3 && !(await page.$('.cashcount')); i++) await say(w.yes);
  await page.evaluate(() => { window.__said = []; });
  await say('50');
  const s = await said();
  const list = await page.textContent('.cashcount').catch(() => '');
  // speech says numbers as words, so the exact amount is checked on screen
  check(s.includes(who) && s.includes('?') && list.includes(w.wasIt), `${lang}: gap said with the suspect entry (${s.slice(0, 120)})`);
  await shot('suspect');

  // the savings register on the reports screen
  await page.goto(base + '?sim&lang=' + lang + '&screen=reports'); await page.waitForTimeout(1200);
  check(await page.locator('table[data-register] tbody tr').count() >= 1, `${lang}: savings register table has rows`);
  await page.evaluate(() => document.querySelector('table[data-register]')?.scrollIntoView({ block: 'start' }));
  await shot('register');
  check(errs.length === 0, `${lang}: no page errors (${errs.join('; ')})`);
  await ctx.close();
};

// B: a leader asks for a loan: repay total, objection, two other names
const runB = async (browser, lang) => {
  const w = W[lang];
  const { ctx, page, errs } = await open(browser, '?sim&lang=' + lang);
  const { box, say, said, shot, toTurns } = helpers(page, lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);
  await page.click('.tiles button:nth-child(3)'); await page.waitForTimeout(400);
  const lead = page.locator('[data-leader]').first();
  const leadId = await lead.getAttribute('data-leader');
  await lead.click();
  await page.locator('[data-leader]').first().locator('xpath=ancestor::div[contains(@class,"card")][1]').locator('xpath=./button[contains(@class,"mini")]').first().click();
  await page.waitForTimeout(500);
  check(leadId === 'm1', `${lang}: Saraswathi (${leadId}) marked as a leader`);
  check(await toTurns(w), `${lang}: on the turns`);

  await say(w.loan);
  await say(w.amount);
  await page.waitForTimeout(500);
  const rp = await page.textContent('.repay').catch(() => '');
  check(rp.includes('₹5,') && rp.includes(w.repay) && (await said()).includes(w.repay), `${lang}: total repayable shown and said before the vote (${rp})`);
  check(await page.isVisible('.objectrow .undobar'), `${lang}: objection window bar is shown`);
  await say(w.object);
  check((await page.textContent('.objectrow button')).includes('(1)'), `${lang}: a spoken objection is counted`);
  await say(w.give);
  check(await page.isVisible('[data-leaderloan].need') && (await readLog(page)).every((e) => e.type !== 'loan'), `${lang}: a leader's loan waits for two other names`);
  await shot('leaderloan');
  const pills = page.locator('[data-leaderloan] button.pill');
  await pills.nth(0).click(); await pills.nth(1).click();
  await say(w.give);
  for (let i = 0; i < 3 && !(await readLog(page)).some((e) => e.type === 'loan'); i++) await say(w.yes);
  const loan = (await readLog(page)).find((e) => e.type === 'loan');
  check(loan?.values.decision === 'given' && loan.values.approvedBy?.length === 2 && loan.values.objections === 1, `${lang}: loan saved with 2 approvers and 1 objection (${JSON.stringify(loan?.values.approvedBy)}, ${loan?.values.objections})`);
  check(errs.length === 0, `${lang}: no page errors (${errs.join('; ')})`);
  await ctx.close();
};

// C: the guided tour over the sample meeting
const runC = async (browser, lang) => {
  const { ctx, page, errs } = await open(browser, '?play&tour&lang=' + lang);
  const ok = await page.waitForSelector('.tourline', { timeout: 20000 }).then(() => true, () => false);
  check(ok && /1/.test(await page.textContent('.tourline')), `${lang}: tour coach line shows step 1`);
  await helpers(page, lang).shot('tour');
  check(errs.length === 0, `${lang}: no page errors (${errs.join('; ')})`);
  await ctx.close();
};

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--mute-audio'] });
try {
  for (const lang of (process.env.LANGS || 'te,hi,en').split(',')) {
    for (const run of [runA, runB, runC]) {
      try { await run(browser, lang); } catch (e) { check(false, `${lang}: ${run.name}: ${e.message.split('\n')[0]}`); }
    }
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
