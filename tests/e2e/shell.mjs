// Browser check of the app shell: the phone's Back button, a reload in the middle of a meeting, the language
// switch on a meeting screen, a loan for another member, the passbook print and the meeting card.
// Not part of `npx vitest run`. Run after a build:  DIST=dist node tests/e2e/shell.mjs
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT (screenshots), PORT, LANGS=te,en.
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

const port = Number(process.env.PORT) || 18602;
const dir = mkdtempSync(join(tmpdir(), 'sangha-shell-'));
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
  en: { start: 'start meeting', present: 'present', absent: 'absent', yes: 'yes', loan: 'Saraswathi ku appu kavali', amount: '5000 for buffalo 10 months', give: 'give' },
  te: { start: 'మీటింగ్ మొదలుపెట్టు', present: 'ఉన్నారు', absent: 'రాలేదు', yes: 'సరే', loan: 'సరస్వతికి అప్పు కావాలి', amount: 'ఐదు వేలు గేదె కోసం పది నెలలు', give: 'ఇవ్వండి' },
};

const look = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const h1 = q('h1')?.textContent ?? '';
  const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn' : ['అప్పు అడగండి', 'कर्ज़ माँगें', 'Loan request'].includes(h1.trim()) ? 'loan' : ['మీటింగ్ ముగింపు', 'मीटिंग खत्म', 'Close meeting'].includes(h1.trim()) ? 'close' : q('.namechips') ? 'rollsum' : 'other';
  return { scr, name: q('.bigname')?.textContent?.replace(/\s*(గారు|जी)?\?$/, '').trim() ?? '', lang: document.documentElement.lang, h1 };
});

const run = async (browser, lang) => {
  const w = W[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  // the read-back voice is not heard here; each spoken line's language is kept to check the switch
  await ctx.addInitScript(() => {
    window.__spoken = [];
    const ss = window.speechSynthesis;
    if (ss) { const orig = ss.speak.bind(ss); ss.speak = (u) => { window.__spoken.push(u.lang); return orig(u); }; }
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  const reload = async () => { await page.waitForTimeout(400); await page.reload(); await page.waitForSelector(box); await page.waitForTimeout(900); };
  const back = async () => { await page.goBack({ waitUntil: 'commit' }).catch(() => {}); await page.waitForTimeout(600); };
  const shot = (n) => page.screenshot({ path: join(out, `${n}-${lang}.png`) });
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);

  // 1 and 2: roll call, a reload in the middle of it, Back on turns
  await say(w.start);
  for (let i = 0; i < 3; i++) await say(w.present);
  let s = await look(page);
  const fourth = s.name;
  await reload();
  s = await look(page);
  check(s.scr === 'roll' && s.name === fourth, `${lang}: reload mid roll call comes back on ${fourth} (on ${s.scr} ${s.name})`);
  await shot('resume-roll');
  for (let i = 0; i < 30; i++) {
    s = await look(page);
    if (s.scr === 'turn') break;
    if (s.scr === 'roll') await say(s.name === 'Mary' ? w.absent : w.present);
    else if (s.scr === 'rollsum') await say(w.yes);
    else await page.waitForTimeout(300);
  }
  s = await look(page);
  const first = s.name;
  await say(w.yes); await say(w.yes);
  s = await look(page);
  const second = s.name;
  check(s.scr === 'turn' && second !== first, `${lang}: turn moved on from ${first} to ${second}`);
  await reload();
  s = await look(page);
  check(s.scr === 'turn' && s.name === second, `${lang}: reload mid turn comes back on ${second} (on ${s.scr} ${s.name})`);
  await shot('resume-turn');
  // reopened with no saved place (lost, or books from another phone): the place comes from the books
  await page.evaluate(() => new Promise((res) => { const rq = indexedDB.open('sangha-bol'); rq.onsuccess = () => { const tx = rq.result.transaction('kv', 'readwrite'); tx.objectStore('kv').delete('session'); tx.oncomplete = () => { rq.result.close(); res(); }; }; }));
  const p2 = await ctx.newPage();
  await p2.goto(base + '?sim&lang=' + lang); await p2.waitForSelector(box); await p2.waitForTimeout(900);
  s = await look(p2);
  check(s.scr === 'turn' && s.name === second, `${lang}: reopened without a saved place, comes back on ${second} (on ${s.scr} ${s.name})`);
  await p2.close();
  // 4: a loan for another member said on this turn; once decided the turn is back on the same member
  await say(w.loan);
  s = await look(page);
  check(s.scr === 'loan' && s.name === 'Saraswathi', `${lang}: "${w.loan}" on ${second}'s turn opens the loan for Saraswathi (on ${s.scr} ${s.name})`);
  await say(w.amount); await say(w.give);
  await shot('loan-other');
  await say(w.yes);
  s = await look(page);
  const loans = (await page.evaluate(() => new Promise((res) => { const rq = indexedDB.open('sangha-bol'); rq.onsuccess = () => { const g = rq.result.transaction('log').objectStore('log').getAll(); g.onsuccess = () => res(g.result); }; }))).filter((e) => e.type === 'loan');
  check(loans.length === 1 && loans[0].member === 'm1' && loans[0].values.amount === 5000 && loans[0].values.decision === 'given', `${lang}: loan saved for Saraswathi (${JSON.stringify(loans.map((e) => [e.member, e.values.amount, e.values.decision]))})`);
  check(s.scr === 'turn' && s.name === second, `${lang}: after the loan the turn is back on ${second} (on ${s.scr} ${s.name})`);
  // the loan step tapped in the middle of the turns, then the phone's Back: same turn again
  await page.click('.stepper li:nth-child(3) button'); await page.waitForTimeout(500);
  s = await look(page);
  check(s.scr === 'loan' && await page.isVisible('.namegrid'), `${lang}: loan step tapped on a turn asks whose loan (on ${s.scr})`);
  await back();
  s = await look(page);
  check(page.url().startsWith(base) && s.scr === 'turn' && s.name === second, `${lang}: Back from that loan goes to ${second}'s turn (on ${s.scr} ${s.name})`);
  // 3: switch the language with a read-back open on this member; the read-back stays and a yes in the new language saves
  const other = lang === 'te' ? 'en' : 'te';
  await say(w.yes);
  const pending = await page.isVisible('.dock button.yes.primary');
  await page.selectOption('.langsel', other); await page.waitForTimeout(500);
  s = await look(page);
  check(pending && s.lang === other && s.scr === 'turn' && s.name === second && await page.isVisible('.dock button.yes.primary'),
    `${lang}: switched to ${other} on ${second}'s turn, read-back still open (lang ${s.lang}, on ${s.scr} ${s.name})`);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
  await shot('lang-switch');
  await page.evaluate(() => { window.__spoken = []; });
  await say(W[other].yes);
  s = await look(page);
  const spoken = await page.evaluate(() => window.__spoken);
  const third = s.name;
  check(s.scr === 'turn' && third !== second, `${lang}: "${W[other].yes}" after the switch saved ${second}, now on ${third}`);
  check(spoken.length > 0 && spoken.every((x) => x.startsWith(other)), `${lang}: read-back after the switch speaks ${other} (${spoken.join(',')})`);
  await reload();
  s = await look(page);
  check(s.lang === other && s.name === third, `${lang}: the language and ${third}'s turn stay after a reload (lang ${s.lang})`);
  await back();
  s = await look(page);
  check(s.scr === 'turn' && s.name === second, `${lang}: Back on ${third}'s turn goes to ${second} (on ${s.scr} ${s.name})`);
  await back();
  s = await look(page);
  check(page.url().startsWith(base) && s.scr === 'turn' && s.name === first, `${lang}: Back on ${second}'s turn goes to ${first} (on ${s.scr} ${s.name})`);
  await shot('back-turn');
  await back();
  s = await look(page);
  check(page.url().startsWith(base) && (s.scr === 'rollsum' || s.scr === 'roll'), `${lang}: Back on the first turn goes to the roll call (on ${s.scr})`);
  await back();
  s = await look(page);
  check(page.url().startsWith(base) && s.scr === 'home', `${lang}: Back on the roll call goes Home (on ${s.scr})`);
  await shot('back-home');
  // 5: passbook print: text headings, Indian digit groups, A4 and phone
  await say('Saraswathi passbook');
  await page.waitForSelector('.pb');
  await page.emulateMedia({ media: 'print' });
  const heads = await page.$$eval('.pbptable th', (x) => x.map((h) => h.textContent.trim()));
  const cells = await page.$$eval('.pbptable td', (x) => x.map((h) => h.textContent.trim()));
  check(heads.length === 7 && heads.every((h) => /[\p{L}\p{M}]{2,}/u.test(h)), `${lang}: printed passbook headings are words (${heads.join(' | ')})`);
  check(cells.some((c) => c === '5,000') && await page.isHidden('.pb .rp-scroll'), `${lang}: printed rows use digit groups (loan left 5,000) and the screen table is not printed`);
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.screenshot({ path: join(out, `passbook-print-a4-${lang}.png`), fullPage: true });
  await page.setViewportSize({ width: 360, height: 760 });
  await page.screenshot({ path: join(out, `passbook-print-phone-${lang}.png`), fullPage: true });
  await page.pdf({ path: join(out, `passbook-${lang}.pdf`), format: 'A4', printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  await back();
  s = await look(page);
  check(s.scr === 'home', `${lang}: Back from the passbook goes Home (on ${s.scr})`);
  await page.click('[data-loanfor]'); await page.waitForTimeout(500);
  s = await look(page);
  check(s.scr === 'loan' && await page.isVisible('.namegrid'), `${lang}: Home's loan button opens the member list (on ${s.scr})`);
  await back();
  s = await look(page);
  check(s.scr === 'home', `${lang}: Back from that loan goes Home (on ${s.scr})`);
  await back();
  check(!page.url().startsWith(base), `${lang}: Back at Home leaves the site (${page.url()})`);

  // 6: meeting card on close and in Reports, from a played sample meeting
  const card = { te: /^ఈ మీటింగ్: (\d+ నిమిషాలు|1 నిమిషం లోపు), \d+ ట్యాప్‌లు, (\d+) లో \d+ మంది పూర్తి, పుస్తకాలు/, en: /^This meeting: (\d+ min|under 1 min), \d+ taps, \d+ of \d+ members done, books/ }[lang];
  const full = { te: /(\d+) లో \1 మంది పూర్తి, పుస్తకాలు పూర్తి$/, en: /(\d+) of \1 members done, books complete$/ }[lang];
  await page.goto(base + `?play&lang=${lang}`);
  await page.waitForSelector('[data-testid="meeting-card"]', { timeout: 240000 });
  const onClose = (await page.textContent('[data-testid="meeting-card"]')).trim();
  check(full.test(onClose), `${lang}: meeting card on close says the books are complete (${onClose})`);
  await page.screenshot({ path: join(out, `card-close-${lang}.png`), fullPage: true });
  await page.goto(base + `?screen=reports&lang=${lang}`);
  await page.waitForSelector('[data-testid="meeting-card"]', { timeout: 15000 }).catch(() => {});
  const inReports = (await page.textContent('[data-testid="meeting-card"]').catch(() => '')).trim();
  check(card.test(inReports), `${lang}: meeting card in Reports (${inReports})`);
  await page.screenshot({ path: join(out, `card-reports-${lang}.png`), fullPage: true });
  await page.close();
  await ctx.close();
  check(errs.length === 0, `${lang}: no console errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
};

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--headless', '--mute-audio'] });
try {
  for (const l of (process.env.LANGS || 'te,en').split(',')) await run(browser, l);
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
