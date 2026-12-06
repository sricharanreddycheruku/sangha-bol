// Meeting events by voice: a late arrival, an early leave and then a loan vote, a correction at the read-back,
// a member leaving the group with her settlement, and the bank passbook check at close. Not part of `npx vitest run`.
// Usage: node tests/e2e/events.mjs <baseUrl> <lang>     (lang: te, hi or en; serve a build at baseUrl first)
// The browser recogniser and phone voice are faked (no ?sim box), so every phrase goes through the same path as
// real speech: the app opens the recogniser, window.__hear(text) gives it one final result. The mic is tapped only
// when no recogniser is open. Each check prints PASS or FAIL; EVENTS_OK <lang> is printed last when all pass.
// Env: PLAYWRIGHT_CORE, CHROME; OUT for screenshots (default: a temp folder); VIEW as WIDTHxHEIGHT (default 360x760).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const [baseArg, lang] = process.argv.slice(2);
if (!baseArg || !['te', 'hi', 'en'].includes(lang)) {
  console.log('usage: node tests/e2e/events.mjs <baseUrl> <te|hi|en>');
  process.exit(2);
}
const base = baseArg.endsWith('/') ? baseArg : baseArg + '/';
const pwPath = process.env.PLAYWRIGHT_CORE || '/home/sricharan_eddy/sangha-bol-buildtest/node_modules/playwright-core';
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const out = process.env.OUT || join(tmpdir(), 'sangha-events', lang);
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (name, ok, why = '') => { console.log(ok ? `PASS ${name}` : `FAIL ${name}: ${why}`); if (!ok) failed++; return ok; };

// what a secretary says; Telugu from the Round 1 steps ("meeting modalu pettu", "podupu vanda, vaayida veyyi,
// vaddi debbai", "sare", "ivvandi", "meeting mugimpu") in the script the recogniser returns
const W = {
  te: { start: 'మీటింగ్ మొదలుపెట్టు', all: 'అందరూ వచ్చారు', yes: 'సరే', no: 'కాదు',
    turn: 'పొదుపు వంద వాయిదా వెయ్యి వడ్డీ డెబ్బై', junk: 'ఈ రోజు వర్షం పడింది', junkWord: 'వర్షం',
    big: 'పొదుపు రెండు లక్షలు', left: 'ఇంకా ఎవరు మిగిలారు', loan: 'సరస్వతికి అప్పు కావాలి',
    amount: 'ఐదు వేలు గేదె కోసం పది నెలలు', give: 'ఇవ్వండి', close: 'మీటింగ్ ముగింపు', pb: 'సరస్వతి పాస్ బుక్', script: /[ఀ-౿]/ },
  hi: { start: 'मीटिंग शुरू करो', all: 'सब हाज़िर हैं', yes: 'हाँ', no: 'नहीं',
    turn: 'बचत सौ किस्त हज़ार ब्याज सत्तर', junk: 'आज बारिश हुई थी', junkWord: 'बारिश',
    big: 'बचत दो लाख', left: 'कौन बाकी है', loan: 'सरस्वती को कर्ज चाहिए',
    amount: 'पाँच हज़ार भैंस के लिए दस महीने', give: 'दे दो', close: 'मीटिंग खत्म करो', pb: 'सरस्वती पासबुक', script: /[ऀ-ॿ]/ },
  en: { start: 'start meeting', all: 'all present', yes: 'yes', no: 'no',
    turn: 'savings 100 instalment 1000 interest 70', junk: 'the weather is nice today', junkWord: 'weather',
    big: 'savings two lakh', left: 'who is left', loan: 'Saraswathi needs a loan',
    amount: '5000 for buffalo 10 months', give: 'give', close: 'close meeting', pb: 'Saraswathi passbook', script: /[A-Za-z]/ },
};
const NAMES = ['Saraswathi', 'Lakshmi', 'Padma', 'Ramanamma', 'Venkayamma', 'Sujatha', 'Kavitha', 'Anjamma', 'Rani', 'Mary', 'Fathima', 'Bhavani'];
const ID = Object.fromEntries(NAMES.map((n, i) => [n, 'm' + (i + 1)]));
const next = { te: 'en', hi: 'te', en: 'hi' }[lang];

// the phone's recogniser and voice, faked as in voice.mjs; prompts and read-backs are kept with their language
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
  const voices = ['te-IN', 'hi-IN', 'en-IN'].map((l) => ({ lang: l, name: 'Fake ' + l, voiceURI: 'fake-' + l, localService: true, default: false }));
  const synth = {
    speaking: false, pending: false, onvoiceschanged: null,
    getVoices: () => voices, addEventListener() {}, removeEventListener() {}, pause() {}, resume() {},
    cancel() { synth.speaking = false; },
    speak(u) {
      const item = { text: u.text, lang: u.lang || u.voice?.lang || '' };
      window.__spoken.push(item);
      synth.speaking = true;
      setTimeout(() => u.onstart?.(), 10);
      setTimeout(() => { if (window.__spoken[window.__spoken.length - 1] !== item) return; synth.speaking = false; u.onend?.(); }, 300);
    },
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
  window.Audio = class {
    constructor(src) { this.src = src; }
    play() {
      const item = { text: 'clip:' + this.src, lang: '' };
      window.__spoken.push(item);
      setTimeout(() => this.onplaying?.(), 10);
      setTimeout(() => { if (window.__spoken[window.__spoken.length - 1] === item) this.onended?.(); }, 300);
      return Promise.resolve();
    }
    pause() {}
  };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; } };
};

// with server keys the read-backs are audio: /api/tts is answered here with a short silent WAV and its text is
// kept, so the read-back words are still checked and no voice quota is spent
const ttsSaid = [];
const silentWav = (() => {
  const pcm = Buffer.alloc(4800), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
})();
const browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
const errs = [];
const open = async () => {
  const [vw, vh] = (process.env.VIEW || '360x760').split('x').map(Number);
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, serviceWorkers: 'block' });
  await ctx.addInitScript(fakeSpeech);
  const page = await ctx.newPage();
  await page.route('**/api/tts', (route) => {
    try { ttsSaid.push(JSON.parse(route.request().postData() || '{}').text ?? ''); } catch { /* not JSON */ }
    route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav });
  });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  // headless Chromium here has no sound card, so Chrome itself logs this when the mic tone plays; not an app error
  const noDevice = /^The AudioContext encountered an error from the audio device or the WebAudio renderer/;
  page.on('console', (m) => { if (m.type() === 'error' && !noDevice.test(m.text())) errs.push('console: ' + m.text()); });
  return { ctx, page };
};
let { ctx, page } = await open();
let L = W[lang];
let shotN = 0;
// raw template text on screen or in a spoken line ({field}, undefined, NaN), sampled after every step
const RAW = /\{[a-zA-Z]+\}|undefined|NaN/;
const raw = [];
const sample = async (where) => {
  const got = await page.evaluate(() => ({ body: document.body.innerText, spoken: (window.__spoken ?? []).map((x) => x.text) })).catch(() => null);
  if (!got) return;
  for (const t of [got.body, ...got.spoken]) {
    const hit = t.match(RAW);
    if (hit && !raw.some((r) => r.text === t)) raw.push({ where, text: t, hit: hit[0] });
  }
};
const shot = async (name) => { await sample(name); await page.screenshot({ path: join(out, `${String(++shotN).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

// what is on screen, read the way a person sees it
const look = (p = page) => p.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const h1 = q('h1')?.textContent ?? '';
  // the loan and close headings in te/hi/en (t('loanReq') and t('close') in src/i18n.ts)
  const head = h1.trim();
  const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn'
    : ['అప్పు అడగండి', 'कर्ज़ माँगें', 'Loan request'].includes(head) ? 'loan'
    : ['మీటింగ్ ముగింపు', 'मीटिंग खत्म', 'Close meeting'].includes(head) ? 'close' : q('.namechips') ? 'rollsum' : 'other';
  return { scr, h1, name: q('.bigname')?.textContent?.replace(/\s*(గారు|जी)?\?$/, '').trim() ?? '', confirm: !!q('.dock button.yes'),
    pend: !!q('.dock button.yes.primary'), decide: !!q('.row.decide'), lang: document.documentElement.lang,
    body: document.body.innerText, url: location.href };
});
const entries = (p = page) => p.evaluate(() => new Promise((res, rej) => {
  const rq = indexedDB.open('sangha-bol');
  rq.onerror = () => rej(rq.error);
  rq.onsuccess = () => {
    const db = rq.result;
    if (![...db.objectStoreNames].includes('log')) { db.close(); res([]); return; }
    const g = db.transaction('log').objectStore('log').getAll();
    g.onsuccess = () => { db.close(); res(g.result); };
  };
})).catch(() => []);
const mic = () => page.evaluate(() => ({ n: window.__recs.length, live: window.__recs.some((x) => x.live),
  since: window.__recs.filter((x) => x.live).map((x) => performance.now() - x.at).pop() ?? -1, k: window.__spoken.length })).catch(() => ({ n: 0, live: false, since: -1, k: 0 }));
const spokenSince = (k) => page.evaluate((k) => window.__spoken.slice(k), k).catch(() => []);
// wait for an open recogniser that has been listening at least ms
const waitMic = async (ms, limit) => {
  for (let t = 0; t < limit; t += 50) { const m = await mic(); if (m.live && m.since >= ms) return m; await page.waitForTimeout(50); }
  return mic();
};
const settle = async () => {
  await page.waitForTimeout(700);
  await page.waitForFunction(() => !document.body.textContent.includes('⏳'), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(200);
  await sample('after "' + (said[said.length - 1] ?? 'tap') + '"');
};
// say a phrase: into the open recogniser, or tap the mic first when the screen is not listening
const say = async (t) => {
  let m = await waitMic(700, 2500);
  if (!m.live) {
    const b = page.locator('.talk:visible').first();
    if (await b.count()) { await b.click().catch(() => {}); m = await waitMic(700, 3000); }
  }
  if (!m.live) return false;
  await page.evaluate((t) => window.__hear(t), t);
  await settle();
  return true;
};
// No sits behind More on a turn's panel
const tap = async (sel) => { if (sel === '.dock button.no' && !(await page.locator(sel).count())) await page.locator('.dock [data-more]').first().click().catch(() => {});
  const b = page.locator(sel).first(); if (!(await b.count())) return false; await b.click().catch(() => {}); await settle(); return true; };
const meetingTurns = (log, meetingId) => {
  const last = {};
  for (const e of log) if (e.type === 'turn' && e.meetingId === meetingId && e.member) last[e.member] = e;
  return last;
};
const meetingOf = (log) => log.filter((e) => e.type === 'start').pop()?.meetingId;
const said = [];
const sayAll = async (t) => { said.push(t); return say(t); };
// finish the current member's turn as due: yes for her dues, yes on the read-back
const saveAsDue = async () => {
  const s0 = await look();
  if (s0.scr !== 'turn') return false;
  if (!s0.confirm) await sayAll(L.yes);
  if ((await look()).confirm) await sayAll(L.yes);
  const s1 = await look();
  return s1.scr !== 'turn' || s1.name !== s0.name;
};

const E = {
  te: { late: 'రాణి వచ్చింది', left: 'పద్మ వెళ్ళిపోయింది', fix: 'అది కాదు పొదుపు నూట యాభై', exit: 'లక్ష్మి గ్రూప్ నుంచి వెళ్ళిపోతుంది', present: 'ఉన్నారు', absent: 'రాలేదు' },
  hi: { late: 'रानी आ गई', left: 'पद्मा चली गई', fix: 'बदल दो बचत 150', exit: 'लक्ष्मी ग्रुप छोड़ रही है', present: 'हाज़िर', absent: 'नहीं आई' },
  en: { late: 'Rani just came', left: 'Padma had to leave', fix: 'not that, savings 150', exit: 'Lakshmi is leaving the group', present: 'present', absent: 'absent' },
}[lang];
const attendanceOf = (log, id) => log.filter((e) => e.type === 'attendance' && e.member === id);
try {
  await page.goto(base + '?lang=' + lang);
  await page.waitForSelector('[data-start]', { timeout: 15000 });
  await page.waitForTimeout(800);
  await sayAll(L.start);
  let s = await look();
  check('started', s.scr === 'roll', s.scr);
  // roll call: Anjamma and Rani absent, the rest present
  for (let i = 0; i < 14; i++) {
    s = await look();
    if (s.scr === 'rollsum') { await sayAll(L.yes); continue; }
    if (s.scr !== 'roll') break;
    await sayAll(['Anjamma', 'Rani'].includes(s.name) ? E.absent : E.present);
  }
  s = await look();
  check('roll call done, first turn open', s.scr === 'turn' && s.name === 'Saraswathi', `${s.scr} ${s.name}`);
  const meetingId = meetingOf(await entries());

  // late arrival: read back, saved only after yes, then she is in the queue
  let k = (await mic()).k, t0 = ttsSaid.length;
  await sayAll(E.late);
  let log = await entries();
  const askedLate = [...(await spokenSince(k)).map((x) => x.text), ...ttsSaid.slice(t0)].some((t) => t.includes('Rani'));
  const notYet = attendanceOf(log, ID.Rani).every((e) => !e.values.event);
  await shot('late-ask');
  await sayAll(L.yes);
  log = await entries();
  const late = attendanceOf(log, ID.Rani).pop();
  check('late arrival read back, saved after yes as present with the late mark', askedLate && notYet && late?.values.status === 'present' && late?.values.event === 'late',
    `asked ${askedLate}, before yes ${notYet}, entry ${JSON.stringify(late?.values)}`);

  // early leave, then a loan vote: Padma is not counted present
  await sayAll(E.left);
  await sayAll(L.yes);
  log = await entries();
  const left = attendanceOf(log, ID.Padma).pop();
  check('early leave saved after yes', left?.values.event === 'left', JSON.stringify(left?.values));
  s = await look();
  check('back on the same turn', s.scr === 'turn' && s.name === 'Saraswathi', `${s.scr} ${s.name}`);

  // correction at the read-back: the savings figure is changed before yes
  await sayAll(L.turn);
  s = await look();
  const hadConfirm = s.confirm;
  await sayAll(E.fix);
  await shot('correction');
  await sayAll(L.yes);
  log = await entries();
  const sara = meetingTurns(log, meetingId)[ID.Saraswathi];
  check('correction "' + E.fix + '" saved savings 150', hadConfirm && sara?.values.savings === 150, JSON.stringify(sara?.values));

  // loan vote with Padma gone home: present for the quorum are 12 - Anjamma - Padma = 10
  await sayAll(L.loan);
  const sl = await look();
  await sayAll(L.amount);
  const quorumText = (await look()).body;
  await sayAll(L.give);
  await shot('loan');
  await sayAll(L.yes);
  log = await entries();
  const loan = log.find((e) => e.type === 'loan' && e.meetingId === meetingId);
  check('loan vote after an early leave', sl.scr === 'loan' && loan?.values.decision === 'given' && /\b10\b|10\s*\/\s*12|१०/.test(quorumText),
    `screen ${sl.scr}, loan ${JSON.stringify(loan?.values)}, 10 present shown ${/\b10\b/.test(quorumText)}`);
  check('loan keeps the quorum it was given under', loan?.values.quorum?.present === 10 && loan?.values.quorum?.of === 12 && loan?.values.quorum?.pct > 66, JSON.stringify(loan?.values.quorum));
  if ((await look()).scr === 'loan') { await page.goBack().catch(() => {}); await settle(); }

  // the rest as due; Padma has left so she is not asked
  const asked = [];
  for (let i = 0; i < 40; i++) {
    s = await look();
    if (s.scr !== 'turn') break;
    asked.push(s.name);
    if (!(await saveAsDue())) await page.waitForTimeout(300);
  }
  check('Padma not asked after she left; Rani asked after coming late', !asked.includes('Padma') && asked.includes('Rani'), asked.join(','));
  s = await look();
  if (s.scr === 'loan') await sayAll(L.close);
  s = await look();
  check('close screen', s.scr === 'close', s.scr);

  // exit settlement: read back with her savings and loan, saved after yes
  k = (await mic()).k; t0 = ttsSaid.length;
  await sayAll(E.exit);
  await shot('exit-ask');
  const exitSpoken = [...(await spokenSince(k)).map((x) => x.text), ...ttsSaid.slice(t0)].join(' | ');
  log = await entries();
  const noExitYet = !log.some((e) => e.type === 'exit');
  await sayAll(L.yes);
  log = await entries();
  const exit = log.find((e) => e.type === 'exit');
  check('exit read back and saved after yes, payout = savings - loan',
    exitSpoken.includes('Lakshmi') && noExitYet && exit?.member === ID.Lakshmi && exit.values.payout === exit.values.savings - exit.values.loan,
    `spoken "${exitSpoken.slice(0, 160)}", entry ${JSON.stringify(exit?.values)}`);

  // bank check: no balance said before, so the first figure is noted, not compared
  const noBooksYet = !(await page.locator('[data-testid=bankcheck] p.muted').count());
  const bankFig = 48250;
  await page.locator('[data-testid=bankcheck] input').fill(String(bankFig));
  await page.locator('[data-testid=bankcheck] button[type=submit]').click();
  await settle();
  const bankMsg = await page.locator('[data-testid=bankcheck] [role=status]').textContent().catch(() => '');
  await shot('bank');
  check('first passbook figure noted', noBooksYet && /48,250/.test(bankMsg ?? ''), `no books line ${noBooksYet}, said "${bankMsg}"`);

  // count the cash and lock: the exit payout is part of the cash, the bank figure goes in the close entry
  const live = Object.values(meetingTurns(log, meetingId));
  const sum = (key) => live.reduce((a, e) => a + Number(e.values[key] ?? 0), 0);
  const want = sum('savings') + sum('principal') + sum('interest') + sum('fine') - (loan?.values.amount ?? 0) - (exit?.values.payout ?? 0);
  if (want >= 0) await sayAll(String(want));
  await sayAll(L.yes);
  log = await entries();
  const closeE = log.find((e) => e.type === 'close' && e.meetingId === meetingId);
  await shot('locked');
  check('locked with the count and the bank figure', !!closeE && closeE.values.bank === bankFig && (want < 0 || closeE.values.counted === want),
    `close ${JSON.stringify(closeE?.values && { counted: closeE.values.counted, bank: closeE.values.bank })}, want ${want}`);

  // next meeting: Lakshmi left the group, so she is not called, not counted and not marked
  await page.goto(base + '?lang=' + lang);
  await page.waitForSelector('[data-tab="home"]', { timeout: 15000 });
  await page.click('[data-tab="home"]');
  await page.waitForSelector('[data-start]', { timeout: 15000 });
  await page.waitForTimeout(800);
  await sayAll(L.start);
  const allBtn = (await page.locator('[data-allpresent]').textContent().catch(() => '')) ?? '';
  const seen = [];
  for (let i = 0; i < 14; i++) {
    s = await look();
    if (s.scr === 'rollsum') { await sayAll(L.yes); continue; }
    if (s.scr !== 'roll') break;
    seen.push(s.name);
    await sayAll(E.present);
  }
  log = await entries();
  const m2 = meetingOf(log);
  const marked = log.filter((e) => e.type === 'attendance' && e.meetingId === m2);
  await shot('after-exit-roll');
  check('member who left is not called or marked in the next meeting',
    m2 !== meetingId && /\(11\)/.test(allBtn) && seen.length === 11 && !seen.includes('Lakshmi') && !marked.some((e) => e.member === ID.Lakshmi) && (await look()).scr === 'turn',
    `button "${allBtn}", called ${seen.join(',')}, marked ${marked.length}`);
} catch (e) { await shot('crash'); check('no crash', false, e.message); }
check('no raw template text', raw.length === 0, raw.slice(0, 2).map((r) => r.where + ': ' + r.hit).join(' | '));
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' / '));
await browser.close();
if (!failed) console.log('EVENTS_OK ' + lang);
process.exit(failed ? 1 : 0);
