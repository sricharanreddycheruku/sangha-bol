// Browser check of a whole meeting by voice. Not part of `npx vitest run`.
// Run after `npm run build`:  node tests/e2e/voice.mjs
// Speech is typed into the ?sim box, so no microphone or speech service is needed. For Telugu, English and Hindi:
// start the meeting, roll call by voice (Mary absent), every turn by "yes", a spoken "wrong" right after
// Lakshmi's save fixes her savings to 300, one loan in one sentence, then the meeting is locked. The closing
// totals, the stored correction entry and the hash chain are checked. A second meeting checks that a no to
// "which one is right?" drops only the question on every screen, and that keypad and none answers stay with
// the member on screen. A third meeting uses the browser recogniser path (a fake recogniser and a fake phone voice,
// no ?sim): the mic hearing the app's own question or read-back drops it and listens again, and a real answer said
// after the read-back is still used (roll call, turn and loan). Screenshots are 360 px wide.
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT as in sync2.mjs; PORT to use a fixed port; LANGS=te,en,hi,bn,ta to pick languages.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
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

const freePort = () => new Promise((res, rej) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});
const port = Number(process.env.PORT) || await freePort();
const dir = mkdtempSync(join(tmpdir(), 'sangha-voice-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, f), join(dir, f));
symlinkSync(dist, join(dir, 'dist'));
const env = { ...process.env, PORT: String(port), SYNC_DIR: join(dir, 'data') };
delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1";
delete env.GEMINI_API_KEY;
// a server left on a fixed port would answer for this build and test the wrong one
if (await fetch(`http://127.0.0.1:${port}/healthz`).then(() => true, () => false)) throw new Error(`port ${port} is already in use`);
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;
const up = async () => {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + 'healthz')).ok) return; } catch {}
    if (i > 50) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
};

const words = {
  en: { start: 'start meeting', present: 'present', absent: 'absent', yes: 'yes', wrong: 'wrong', fix: 'savings 300',
    loan: 'Saraswathi 5000 for buffalo 10 months', give: 'give', close: 'close meeting' },
  te: { start: 'మీటింగ్ మొదలుపెట్టు', present: 'ఉన్నారు', absent: 'రాలేదు', yes: 'సరే', wrong: 'తప్పు', fix: 'పొదుపు మూడు వందలు',
    loan: 'సరస్వతికి ఐదు వేలు గేదె కోసం పది నెలలు', give: 'ఇవ్వండి', close: 'ముగింపు' },
  hi: { start: 'मीटिंग शुरू करो', present: 'हाज़िर', absent: 'नहीं आई', yes: 'हाँ', wrong: 'गलत', fix: 'बचत तीन सौ',
    loan: 'सरस्वती को पाँच हज़ार भैंस के लिए दस महीने', give: 'दे दो', close: 'मीटिंग खत्म करो' },
  bn: { start: 'মিটিং শুরু করো', present: 'উপস্থিত', absent: 'অনুপস্থিত', yes: 'হ্যাঁ', wrong: 'ঠিক নয়', fix: 'সঞ্চয় তিনশো',
    loan: 'সরস্বতী পাঁচ হাজার টাকা মহিষ দশ মাস', give: 'দিন', close: 'মিটিং শেষ' },
  ta: { start: 'கூட்டத்தைத் தொடங்கு', present: 'வந்தார்', absent: 'வரவில்லை', yes: 'சரி', wrong: 'தவறு', fix: 'சேமிப்பு முன்னூறு',
    loan: 'சரஸ்வதி ஐந்து ஆயிரம் எருமை பத்து மாதம்', give: 'கொடுங்கள்', close: 'கூட்டம் முடிந்தது' },
};

// what is on screen, read the same way a person would see it
const state = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const h1 = q('h1')?.textContent ?? '';
  const stepAt = () => [...document.querySelectorAll('.stepper li')].findIndex((li) => li.classList.contains('on'));
  const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn'
    : stepAt() === 2 ? 'loan' : stepAt() === 3 ? 'close' : q('.namechips') ? 'rollsum' : 'other';
  return { scr, name: q('.bigname')?.textContent?.replace(/\s*(గారు|जी)?\?$/, '').trim() ?? '', confirm: !!q('.dock button.yes'),
    pend: !!q('.dock button.yes.primary'), decide: !!q('.row.decide'), loans: document.querySelectorAll('.mrow.done').length,
    fixing: !!q('.note[role="status"] svg path[d^="M4 20h4L19"]') };
});

// every stored entry, straight from the browser's database
const entries = (page) => page.evaluate(() => new Promise((res, rej) => {
  const rq = indexedDB.open('sangha-bol');
  rq.onerror = () => rej(rq.error);
  rq.onsuccess = () => {
    const db = rq.result;
    const name = [...db.objectStoreNames].find((n) => /log|entr/i.test(n)) ?? db.objectStoreNames[0];
    const g = db.transaction(name).objectStore(name).getAll();
    g.onsuccess = () => res(g.result);
  };
}));

const meeting = async (browser, lang) => {
  const W = words[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const box = 'form.sim input';
  const said = [];
  const say = async (t) => { said.push(t); await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box);
  await page.waitForTimeout(800);

  let fixed = false, lakshmiSaved = false, loanAsked = false, onClose = false, steps = 0;
  const turnNames = [];
  for (; steps < 120; steps++) {
    const s = await state(page);
    if (s.scr === 'other') { if (onClose) break; await page.waitForTimeout(300); continue; }
    if (s.scr === 'home') await say(W.start);
    else if (s.scr === 'roll') await say(s.name === 'Mary' ? W.absent : W.present);
    else if (s.scr === 'rollsum') await say(W.yes);
    else if (s.scr === 'turn') {
      if (!s.confirm && !turnNames.includes(s.name)) turnNames.push(s.name);
      if (lakshmiSaved && !fixed) {
        // the next member is on screen: "wrong" goes back to Lakshmi
        await say(W.wrong);
        const f = await state(page);
        check(f.name === 'Lakshmi' && f.fixing, `${lang}: "${W.wrong}" after a save goes back to Lakshmi as a correction`);
        if (lang === 'te') await page.screenshot({ path: join(out, `voice-${lang}-fix.png`) });
        await say(W.fix);
        await say(W.yes);
        fixed = true;
        continue;
      }
      const wasLakshmi = s.name === 'Lakshmi' && s.confirm;
      await say(W.yes);
      if (wasLakshmi) lakshmiSaved = true;
    } else if (s.scr === 'loan') {
      if (s.loans) await say(W.close);
      else if (s.pend) await say(W.yes);
      else if (s.decide) await say(W.give);
      else if (!loanAsked) { loanAsked = true; await say(W.loan); }
      else { await page.waitForTimeout(300); }
    } else if (s.scr === 'close') {
      if (!onClose) {
        onClose = true;
        const shown = await page.evaluate(() => [...document.querySelectorAll('.totals .trow b')].map((b) => b.textContent));
        if (await page.locator('.cashbox .showbook').count()) await page.click('.cashbox .showbook');
        const cash = await page.locator('.cashbox .num').textContent();
        page.closeView = { shown, cash };
        await page.screenshot({ path: join(out, `voice-${lang}-close.png`) });
      }
      await say(W.yes);
    }
  }

  const log = await entries(page);
  const turns = log.filter((e) => e.type === 'turn');
  const corr = turns.filter((e) => e.corrects);
  const lak = turns.filter((e) => e.member === 'm2');
  const per = {};
  for (const e of turns) if (!e.corrects) per[e.member] = (per[e.member] ?? 0) + 1;
  check(steps < 120 && log.some((e) => e.type === 'close'), `${lang}: whole meeting locked by voice in ${steps} steps`);
  const att = log.filter((e) => e.type === 'attendance');
  check(att.length > 0 && !turns.some((e) => e.member === 'm10'), `${lang}: roll call by voice, Mary absent and has no turn`);
  check(Object.keys(per).length === 11 && Object.values(per).every((n) => n === 1), `${lang}: one turn per present member (${Object.keys(per).length})`);
  check(corr.length === 1 && lak.length === 2 && corr[0].member === 'm2' && corr[0].corrects === lak.find((e) => !e.corrects)?.id,
    `${lang}: one correction entry for Lakshmi that points to her first entry`);
  check(corr[0]?.values.savings === 300 && corr[0]?.values.principal === 1000 && corr[0]?.values.interest === 70,
    `${lang}: correction keeps instalment 1000 and interest 70, savings 300`);
  const loans = log.filter((e) => e.type === 'loan');
  check(loans.length === 1 && loans[0].member === 'm1' && loans[0].values.amount === 5000 && loans[0].values.months === 10
    && loans[0].values.purpose === 'buffalo' && loans[0].values.decision === 'given', `${lang}: loan 5000, 10 months, buffalo, given to Saraswathi`);
  // the old entry stays in the log but only the correction counts
  const live = turns.filter((e) => !turns.some((c) => c.corrects === e.id));
  const sum = (k) => live.reduce((a, e) => a + e.values[k], 0);
  const want = { present: 11, savings: sum('savings'), principal: sum('principal'), interest: sum('interest'), fines: sum('fine'), loans: 5000 };
  const close = log.find((e) => e.type === 'close')?.values.totals ?? {};
  check(want.savings === 1300, `${lang}: savings total 1300 (10 x 100 + Lakshmi 300), got ${want.savings}`);
  check(close.present === 11 && close.savings === want.savings && close.principal === want.principal && close.interest === want.interest
    && close.fines === want.fines && close.loansGiven === 5000, `${lang}: locked totals match the entries ${JSON.stringify(close)}`);
  const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
  const v = page.closeView ?? { shown: [] };
  check(v.shown[1] === inr(want.savings) && v.shown[2] === inr(want.principal) && v.shown[3] === inr(want.interest) && v.shown[5] === inr(5000)
    && v.cash === inr(want.savings + want.principal + want.interest + want.fines - 5000), `${lang}: close screen shows the same totals and cash ${v.cash}`);
  // a broken hash chain shows a red banner on every screen
  const broken = await page.locator('.banner.red').count();
  check(broken === 0, `${lang}: no broken-chain warning after the meeting`);
  check(errs.length === 0, `${lang}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await page.screenshot({ path: join(out, `voice-${lang}-records.png`) });
  await ctx.close();
};

// a no to "which one is right?" drops only the question, and keypad, try-again and none answers stay with the
// member on screen; same ?sim speech, a separate meeting per language
const pickWords = {
  en: { pickRoll: 'present | absent', sumPick: 'Mary absent | Rani absent', no: 'no', none: 'paid nothing', amtPick: 'savings 500 | savings 5000',
    sav: 'savings 100', loanAmt: 'five thousand | fifty thousand' },
  te: { pickRoll: 'ఉన్నారు | రాలేదు', sumPick: 'Mary రాలేదు | Rani రాలేదు', no: 'కాదు', none: 'వాయిదా లేదు', amtPick: 'పొదుపు 500 | పొదుపు 5000',
    sav: 'పొదుపు వంద', loanAmt: 'ఐదు వేలు | యాభై వేలు' },
  hi: { pickRoll: 'हाज़िर | नहीं आई', sumPick: 'Mary नहीं आई | Rani नहीं आई', no: 'नहीं', none: 'किस्त नहीं', amtPick: 'बचत 500 | बचत 5000',
    sav: 'बचत सौ', loanAmt: 'पांच हज़ार | पचास हज़ार' },
  bn: { pickRoll: 'উপস্থিত | অনুপস্থিত', sumPick: 'Mary অনুপস্থিত | Rani অনুপস্থিত', no: 'না', none: 'কিস্তি নেই', amtPick: 'সঞ্চয় 500 | সঞ্চয় 5000',
    sav: 'সঞ্চয় একশো', loanAmt: 'পাঁচ হাজার | পঞ্চাশ হাজার' },
  ta: { pickRoll: 'வந்தார் | வரவில்லை', sumPick: 'Mary வரவில்லை | Rani வரவில்லை', no: 'இல்லை', none: 'தவணை இல்லை', amtPick: 'சேமிப்பு 500 | சேமிப்பு 5000',
    sav: 'சேமிப்பு நூறு', loanAmt: 'ஐந்து ஆயிரம் | ஐம்பது ஆயிரம்' },
};
const look = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const h1 = q('h1')?.textContent ?? '';
  const stepAt = () => [...document.querySelectorAll('.stepper li')].findIndex((li) => li.classList.contains('on'));
  const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn' : stepAt() === 2 ? 'loan' : q('.namechips') ? 'rollsum' : 'other';
  return { scr, name: q('.bigname')?.textContent?.replace(/\s*(గారు|जी)?\?$/, '').trim() ?? '', confirm: !!q('.dock button.yes'),
    note: [...document.querySelectorAll('.note, .dwarn')].map((x) => x.textContent).join(' | '), pills: document.querySelectorAll('.choice .pill').length,
    retry: !!q('.dwarn'), fixing: !!q('.note[role=status]') && !!q('.pane svg path[d^="M4 20h4L19"]'), kp: q('.kpval')?.textContent ?? '',
    chips: [...document.querySelectorAll('.nchip')].map((x) => (x.classList.contains('present') ? '✓' : x.classList.contains('absent') ? '✕' : '?') + x.textContent).join(' '),
    tags: [...document.querySelectorAll('.chip')].map((x) => (x.querySelector('.ci')?.textContent ?? '') + '=' + (x.querySelector('.tag svg') ? 'typed' : x.querySelector('.tag')?.textContent ?? '')).join(','),
    cards: [...document.querySelectorAll('.card .num')].map((x) => x.textContent).join(' '), rb: q('.readback')?.textContent ?? '' };
});

const picks = async (browser, lang) => {
  const W = { ...words[lang], ...pickWords[lang] };
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700);
    await page.waitForFunction(() => !document.querySelector('.note[style*="position: fixed"]'), null, { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(150); };
  const tap = async (sel, ms = 300) => { await page.click(sel); await page.waitForTimeout(ms); };
  // at phone width the no button sits under the More menu
  const tapNo = async (ms) => { if (!(await page.locator('.dock button.no').isVisible())) await page.click('.dock [data-more]'); await tap('.dock button.no', ms); };
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box);
  await page.waitForTimeout(800);

  let rollPick = false, rollRetry = false, sumPick = false;
  for (let i = 0; i < 40; i++) {
    const s = await look(page);
    if (s.scr === 'turn') break;
    if (s.scr === 'home') await say(W.start);
    else if (s.scr === 'roll' && s.name === 'Lakshmi' && !rollPick) {
      // guesses that disagree on present / absent, then a no: the question goes, Saraswathi stays present
      await say(W.pickRoll); const a = await look(page);
      await say(W.no); const b = await look(page);
      check(a.pills >= 2 && b.pills === 0 && b.name === 'Lakshmi' && /✓\s*Saraswathi/.test(b.chips) && !b.retry,
        `${lang}: roll pick + "${W.no}" drops the question, Saraswathi stays present`);
      rollPick = true;
    } else if (s.scr === 'roll' && s.name === 'Lakshmi' && !rollRetry) {
      // a miss shows the words heard with the question (or a bare "try again"); a tapped answer clears both
      // the read-back of the saved answer may stay; the words heard must not
      const missNote = () => page.locator('.pane .note[role=status], .pane .readback[role=status]', { hasText: 'blah' }).count();
      await say('blah blah'); const a = await look(page); const na = await missNote();
      await tap('.row.answer button.yes', 500); const b = await look(page); const nb = await missNote();
      check((a.retry || na > 0) && b.name !== 'Lakshmi' && !b.retry && nb === 0, `${lang}: roll "try again" goes with a tapped answer (miss: retry ${a.retry}, notes ${na}; after tap: ${b.name}, retry ${b.retry}, notes ${nb})`);
      rollRetry = true;
    } else if (s.scr === 'roll' && rollRetry) await tap('.dock .primary', 600);
    else if (s.scr === 'roll') await say(W.present);
    else if (s.scr === 'rollsum' && !sumPick) {
      await say(W.sumPick); const a = await look(page);
      await say(W.no); const b = await look(page);
      check(a.pills >= 2 && b.pills === 0 && b.scr === 'rollsum', `${lang}: roll summary pick is shown and a no drops it`);
      sumPick = true;
    } else if (s.scr === 'rollsum') await say(W.yes);
    else await page.waitForTimeout(300);
  }

  // first member: savings typed, yes for the rest, a no, then savings by voice: tagged as heard, not typed
  await tap('.chip >> nth=0', 200);
  for (const k of ['5', '0', '✓']) await page.click(k === '✓' ? '.kpwrap button.ok' : `.kpwrap button:has-text("${k}")`);
  await page.waitForTimeout(300);
  await say(W.yes); const t1 = await look(page);
  await tapNo();
  await say(W.sav); const t2 = await look(page);
  check(t1.confirm && t2.confirm && !/=typed/.test(t2.tags.split(',')[0]), `${lang}: savings said after a no is tagged heard (tags "${t2.tags}")`);
  const first = t2.name;
  await say(W.yes); const second = (await look(page)).name;
  // a none sentence right after a save is for the member on screen, not a correction of the one before
  await say(W.none); const n1 = await look(page);
  check(second !== first && n1.name === second && n1.confirm, `${lang}: "${W.none}" right after ${first}'s save stays on ${second}`);
  await tapNo(400);
  await say(W.amtPick); const p1 = await look(page);
  await say(W.no); const p2 = await look(page);
  // guesses that differ in one amount: the first is read back and the other is named in it
  check(p1.confirm && /5,000/.test(p1.rb) && !p2.confirm && p2.name === second && !p2.retry && !p2.fixing, `${lang}: turn amount pick + "${W.no}" drops only the question (read-back "${p1.rb}"; after: confirm ${p2.confirm}, retry ${p2.retry}, fixing ${p2.fixing})`);
  // a half-typed amount does not follow to the next member
  await tap('.hbtn.mode');
  await tap('.kpwrap button:has-text("7")', 200); const k1 = await look(page);
  await tap('.row.more button:nth-child(2)', 500); const k2 = await look(page);
  check(k1.kp === '₹ 7' && k2.name !== second && k2.kp !== '₹ 7', `${lang}: half-typed 7 does not follow to ${k2.name}`);
  await tap('.hbtn.mode');

  for (let i = 0; i < 40; i++) { if ((await look(page)).scr === 'loan') break; await say(W.yes); }
  await say('Saraswathi'); const l0 = await look(page);
  await say(W.loanAmt); const l1 = await look(page);
  await say(W.no); const l2 = await look(page);
  check(l0.name === 'Saraswathi' && l1.pills >= 2 && l2.pills === 0 && l2.name === 'Saraswathi', `${lang}: loan amount pick + "${W.no}" keeps Saraswathi's request`);
  // a miss, then the amount typed: the months step does not say "try again"
  await say('blah blah'); await page.waitForTimeout(600); const l3 = await look(page);
  await tap('button.heard', 200);
  await page.click('.kpwrap button:has-text("5")');
  for (let k = 0; k < 3; k++) await page.click('.kpwrap button:has-text("0") >> nth=0');
  await tap('.kpwrap button.ok', 400); const l4 = await look(page);
  check(l3.retry && /5,000/.test(l4.cards) && !l4.retry, `${lang}: typed loan amount after a miss clears "try again"`);
  await page.screenshot({ path: join(out, `voice-${lang}-picks.png`) });
  check(errs.length === 0, `${lang}: no page errors in the pick checks ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
};

// the phone's recogniser and voice, faked: each utterance ends after 300 ms, and window.__hear(text) gives the open
// recogniser one final result and ends it, as Chrome does after a pause
const fakeSpeech = () => {
  window.__recs = [];
  window.__spoken = [];
  class Rec {
    start() { this.live = true; this.at = performance.now(); window.__recs.push(this); }
    stop() { if (!this.live) return; this.live = false; setTimeout(() => this.onend?.(), 0); }
    abort() { this.live = false; }
  }
  window.webkitSpeechRecognition = Rec;
  window.__hear = (text) => {
    const r = window.__recs.filter((x) => x.live).pop();
    if (!r) return false;
    r.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: true })] });
    r.live = false; r.onend?.();
    return true;
  };
  const voices = ['te-IN', 'hi-IN', 'en-IN', 'bn-IN', 'ta-IN'].map((lang) => ({ lang, name: 'Fake ' + lang, voiceURI: 'fake-' + lang, localService: true, default: false }));
  const synth = {
    speaking: false, pending: false, onvoiceschanged: null,
    getVoices: () => voices, addEventListener() {}, removeEventListener() {}, pause() {}, resume() {},
    cancel() { synth.speaking = false; },
    speak(u) {
      window.__spoken.push(u.text);
      synth.speaking = true;
      setTimeout(() => u.onstart?.(), 10);
      setTimeout(() => { if (window.__spoken[window.__spoken.length - 1] !== u.text) return; synth.speaking = false; u.onend?.(); }, 300);
    },
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
  // fixed prompts ("How many months?") play as recorded clips: they are faked the same way
  window.Audio = class {
    constructor(src) { this.src = src; }
    play() {
      const id = 'clip:' + this.src;
      window.__spoken.push(id);
      setTimeout(() => this.onplaying?.(), 10);
      setTimeout(() => { if (window.__spoken[window.__spoken.length - 1] === id) this.onended?.(); }, 300);
      return Promise.resolve();
    }
    pause() {}
  };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; } };
};

const echoWords = {
  en: { yes: 'yes', present: 'present', loan: 'Saraswathi 5000 for buffalo', ask: 'How many months?', months: '10 months', give: 'give' },
  te: { yes: 'సరే', present: 'ఉన్నారు', loan: 'సరస్వతికి ఐదు వేలు గేదె కోసం', ask: 'ఎన్ని నెలలు?', months: 'పది నెలలు', give: 'ఇవ్వండి' },
  hi: { yes: 'हाँ', present: 'हाज़िर', loan: 'सरस्वती को पाँच हज़ार भैंस के लिए', ask: 'कितने महीने?', months: 'दस महीने', give: 'दे दो' },
  bn: { yes: 'হ্যাঁ', present: 'উপস্থিত', loan: 'সরস্বতী পাঁচ হাজার টাকা মহিষ', ask: 'কত মাস?', months: 'দশ মাস', give: 'দিন' },
  ta: { yes: 'சரி', present: 'வந்தார்', loan: 'சரஸ்வதி ஐந்து ஆயிரம் எருமை', ask: 'எத்தனை மாதம்?', months: 'பத்து மாதம்', give: 'கொடுங்கள்' },
};

const echo = async (browser, lang) => {
  const W = echoWords[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  await ctx.addInitScript(fakeSpeech);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const mic = () => page.evaluate(() => ({ n: window.__recs.length, live: window.__recs.some((x) => x.live), since: window.__recs.filter((x) => x.live).map((x) => performance.now() - x.at).pop() ?? -1,
    spoke: window.__spoken[window.__spoken.length - 1] ?? '', k: window.__spoken.length }));
  // wait until a recogniser is open, at least ms after it started; a dropped echo gets no spoken reply and no try again
  const open = async (ms = 0) => { for (let i = 0; i < 80; i++) { const m = await mic(); if (m.live && m.since >= ms) return m; await page.waitForTimeout(50); } return mic(); };
  const hear = async (t) => { await page.evaluate((t) => window.__hear(t), t); await page.waitForTimeout(500); };
  const count = async (type) => (await entries(page)).filter((e) => e.type === type).length;
  await page.goto(base + '?lang=' + lang);
  await page.waitForSelector('[data-start]'); await page.waitForTimeout(800);
  await page.click('[data-start]'); await page.waitForTimeout(800);
  // roll call: after the first answer the next question comes back through the mic right away. A bare name heard
  // back changes nothing even without the echo guard; the turn checks below are the ones that need it
  await open(700); await hear(W.present);
  let m = await open();
  const asked = m.spoke;
  const before = await entries(page);
  await hear(asked);
  let after = await open();
  const r1 = await look(page);
  check(asked && (await entries(page)).length === before.length && after.live && after.n === m.n + 1 && after.k === m.k && r1.scr === 'roll' && !r1.retry,
    `${lang}: roll call: the question heard back ("${asked.slice(0, 40)}") is dropped and the mic listens again (mic ${m.n} -> ${after.n}, replies ${after.k - m.k})`);
  await page.waitForTimeout(700);
  await hear(W.present);
  check((await count('attendance')) === 2, `${lang}: roll call: the real answer after it is marked`);
  for (let i = 0; i < 30; i++) {
    const s = await look(page);
    if (s.scr === 'turn') break;
    await open(700); await hear(s.scr === 'rollsum' ? W.yes : W.present);
  }
  // first turn: her name, then the read-back after a first yes, both come back through the mic; a real yes said after
  // the read-back saves her turn
  const who = (await look(page)).name;
  m = await open();
  const name = m.spoke;
  await hear(name);
  after = await open();
  const n1 = await look(page);
  check(name && (await count('turn')) === 0 && after.live && after.n === m.n + 1 && after.k === m.k && n1.name === who && !n1.retry,
    `${lang}: turn: her name heard back ("${name.slice(0, 30)}") is dropped and the mic listens again (mic ${m.n} -> ${after.n})`);
  await open(900);
  await hear(W.yes);
  m = await open();
  const readBack = m.spoke;
  await hear(readBack);
  after = await open();
  const s1 = await look(page);
  check(readBack !== name && (await count('turn')) === 0 && after.live && after.n === m.n + 1 && after.k === m.k && s1.name === who && s1.confirm && !s1.retry,
    `${lang}: turn: the read-back heard back ("${readBack.slice(0, 40)}") is dropped, ${who} stays on it and the mic listens again (mic ${m.n} -> ${after.n} ${after.live}, on ${s1.name}, read-back ${s1.confirm})`);
  await open(900);
  await hear(W.yes);
  const turns = (await entries(page)).filter((e) => e.type === 'turn');
  check(turns.length === 1 && (await look(page)).name !== who, `${lang}: turn: "${W.yes}" said after the read-back saves ${who} (${turns.length} saved)`);
  // loans: the mic is opened by a tap here (no hands-free on loans). The months question and the read-back after
  // "give" come back through the mic when it is tapped right after they end; a real yes then gives one loan
  for (let i = 0; i < 60; i++) { const x = await look(page); if (x.scr !== 'turn') break; await page.click(x.confirm ? '.dock button.yes' : '.dock .primary'); await page.waitForTimeout(400); }
  check((await look(page)).scr === 'loan', `${lang}: loan: reached the loan screen`);
  const tapAfter = async (k0) => {
    for (let i = 0; i < 60 && (await mic()).k <= k0; i++) await page.waitForTimeout(50);
    await page.waitForTimeout(350);
    if (!(await mic()).live) await page.click('.dock .talk');
    return open();
  };
  await page.waitForTimeout(500);
  m = await tapAfter(-1); await page.waitForTimeout(300); await hear(W.loan);
  m = await tapAfter(m.k);
  await hear(W.ask);
  after = await open();
  const q1 = await look(page);
  // te, hi and en play a recorded clip; the other languages speak the question with the phone's voice
  check((m.spoke.startsWith('clip:') || m.spoke === W.ask) && q1.name === 'Saraswathi' && !q1.retry && after.live && after.n === m.n + 1 && after.k === m.k && (await count('loan')) === 0,
    `${lang}: loan: the months question heard back ("${W.ask}") is dropped and the mic listens again (mic ${m.n} -> ${after.n}, replies ${after.k - m.k})`);
  await open(900); await hear(W.months);
  m = await tapAfter(m.k - 1); await page.waitForTimeout(300); await hear(W.give);
  m = await tapAfter(m.k);
  const lb = m.spoke;
  await hear(lb);
  after = await open();
  const q2 = await look(page);
  check(lb && !lb.startsWith('clip:') && q2.confirm && !q2.retry && after.live && after.n === m.n + 1 && after.k === m.k && (await count('loan')) === 0,
    `${lang}: loan: the read-back heard back ("${lb.slice(0, 40)}") is dropped, nothing given, the mic listens again (mic ${m.n} -> ${after.n}, replies ${after.k - m.k})`);
  await open(900); await hear(W.yes);
  const loans = (await entries(page)).filter((e) => e.type === 'loan');
  check(loans.length === 1 && loans[0].member === 'm1' && loans[0].values.amount === 5000 && loans[0].values.months === 10, `${lang}: loan: "${W.yes}" said after the read-back gives one loan (${loans.length})`);
  check(errs.length === 0, `${lang}: no page errors in the echo checks ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
};

let browser;
try {
  await up();
  browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
  for (const lang of (process.env.LANGS || 'te,en,hi').split(',')) { await meeting(browser, lang); await picks(browser, lang); await echo(browser, lang); }
} catch (e) {
  check(false, 'run: ' + (e?.message ?? e));
} finally {
  await browser?.close().catch(() => {});
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
