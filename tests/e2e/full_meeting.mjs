// A whole meeting the way a judge or tester would run it, driven by speech. Not part of `npx vitest run`.
// Usage: node tests/e2e/full_meeting.mjs <baseUrl> <lang>     (lang: te, hi or en; serve a build at baseUrl first)
// The browser recogniser and phone voice are faked (no ?sim box), so every phrase goes through the same path as
// real speech: the app opens the recogniser, window.__hear(text) gives it one final result. The mic is tapped only
// when no recogniser is open. Each check prints PASS or FAIL; MEETING_OK <lang> is printed last when all pass.
// Env: PLAYWRIGHT_CORE, CHROME, BROWSER=webkit (Playwright WebKit instead of Chromium); OUT for screenshots (default: a temp folder).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const [baseArg, lang] = process.argv.slice(2);
if (!baseArg || !['te', 'hi', 'en'].includes(lang)) {
  console.log('usage: node tests/e2e/full_meeting.mjs <baseUrl> <te|hi|en>');
  process.exit(2);
}
const base = baseArg.endsWith('/') ? baseArg : baseArg + '/';
const pwPath = process.env.PLAYWRIGHT_CORE || '/home/sricharan_eddy/sangha-bol-buildtest/node_modules/playwright-core';
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const out = process.env.OUT || join(tmpdir(), 'sangha-full-meeting', lang);
mkdirSync(out, { recursive: true });
const { chromium, webkit } = createRequire(import.meta.url)(pwPath);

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

const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
const errs = [];
const open = async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, serviceWorkers: 'block' });
  await ctx.addInitScript(fakeSpeech);
  const page = await ctx.newPage();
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

try {
  // a: start the meeting by voice
  await page.goto(base + '?lang=' + lang);
  await page.waitForSelector('[data-start]', { timeout: 15000 });
  await page.waitForTimeout(800);
  await shot('home');
  const heardStart = await sayAll(L.start);
  let s = await look();
  await shot('a-started');
  check('a start meeting by voice', heardStart && s.scr === 'roll' && s.name === 'Saraswathi',
    heardStart ? `"${L.start}" left the screen on ${s.scr} (${s.name})` : 'the mic never opened on Home, even after tapping it');
  if (s.scr === 'home') { await tap('[data-start]'); s = await look(); }
  let log = await entries();
  const meetingId = meetingOf(log);

  // b: all present by voice
  const heardAll = await sayAll(L.all);
  s = await look();
  await shot('b-all-present-voice');
  if (s.scr === 'rollsum') { await sayAll(L.yes); s = await look(); }
  log = await entries();
  const present = new Set(log.filter((e) => e.type === 'attendance' && e.meetingId === meetingId && e.values.status === 'present').map((e) => e.member));
  check('b all present by voice', heardAll && present.size === 12 && s.scr === 'turn' && s.name === 'Saraswathi',
    `"${L.all}": ${present.size}/12 marked present, screen ${s.scr} ${s.name}`);
  // the drive below needs the roll call done; finish it the slow way if the one sentence did not
  for (let i = 0; i < 40 && s.scr !== 'turn'; i++) {
    if (s.scr === 'roll') await sayAll({ te: 'ఉన్నారు', hi: 'हाज़िर', en: 'present' }[lang]);
    else if (s.scr === 'rollsum') await sayAll(L.yes);
    else await page.waitForTimeout(300);
    s = await look();
  }

  // b: all present by the big button, in a fresh meeting of its own
  {
    const main = { ctx, page };
    ({ ctx, page } = await open());
    await page.goto(base + '?lang=' + lang);
    await page.waitForSelector('[data-start]', { timeout: 15000 });
    await page.waitForTimeout(600);
    await tap('[data-start]');
    const allBtn = page.locator('button:visible', { hasText: /all present|everyone|అందరూ|సభ్యులందరూ|सब|सभी/i }).first();
    const has = await allBtn.count() > 0;
    if (has) { await allBtn.click().catch(() => {}); await settle(); }
    let b = await look();
    await shot('b-all-present-button');
    if (b.scr === 'rollsum' && await page.locator('.dock button.yes.primary:visible, button.primary:visible').count()) {
      await page.locator('.dock button.yes.primary:visible, button.primary:visible').first().click().catch(() => {}); await settle(); b = await look();
    }
    const blog = await entries();
    const bm = meetingOf(blog);
    const bp = new Set(blog.filter((e) => e.type === 'attendance' && e.meetingId === bm && e.values.status === 'present').map((e) => e.member));
    check('b all present by the big button', has && bp.size === 12 && b.scr === 'turn',
      has ? `after the tap ${bp.size}/12 present, screen ${b.scr}` : 'no visible "all present" button on the roll call');
    await ctx.close();
    ({ ctx, page } = main);
  }

  // c: Saraswathi as due, then Lakshmi's whole turn in one phrase
  await saveAsDue();
  s = await look();
  const heardTurn = s.name === 'Lakshmi' && await sayAll(L.turn);
  s = await look();
  await shot('c-turn-readback');
  log = await entries();
  const before = meetingTurns(log, meetingId).m2;
  const shows = /100/.test(s.body) && /1,?000/.test(s.body) && /\b70\b/.test(s.body);
  await sayAll(L.yes);
  log = await entries();
  const lak = meetingTurns(log, meetingId).m2;
  const s2 = await look();
  check('c one-phrase turn fills savings, instalment, interest and saves after yes',
    heardTurn && !before && s.confirm && shows && lak?.values.savings === 100 && lak?.values.principal === 1000 && lak?.values.interest === 70 && s2.name === 'Padma',
    `on ${s.name}, read-back ${s.confirm}, amounts shown ${shows}, saved before yes ${!!before}, saved ${JSON.stringify(lak?.values ?? null)}, next ${s2.name}`);

  // d: a misheard phrase: the reply shows or says what was heard
  const kd = (await mic()).k;
  const bodyBefore = (await look()).body;
  const heardJunk = await sayAll(L.junk);
  s = await look();
  await shot('d-misheard');
  const spokeD = (await spokenSince(kd)).map((x) => x.text).join(' | ');
  const shownD = s.body.includes(L.junkWord) && !bodyBefore.includes(L.junkWord);
  check('d misheard phrase reply names what was heard', heardJunk && s.name === 'Padma' && (shownD || spokeD.includes(L.junkWord)),
    `after "${L.junk}" the screen ${shownD ? 'shows' : 'does not show'} "${L.junkWord}"; spoken: "${spokeD.slice(0, 120)}"`);

  // e: 2,00,000 slip: never saved without a yes, and a no asks again
  if (s.confirm) await tap('.dock button.no');
  const eName = (await look()).name;
  const eId = ID[eName];
  const heardBig = await sayAll(L.big);
  await page.waitForTimeout(3000);
  s = await look();
  await shot('e-big-amount');
  log = await entries();
  const bigSaved = !!meetingTurns(log, meetingId)[eId];
  // the read-back has to put the 2,00,000 to her as a question before anything is kept
  const askedBig = /2,00,000/.test(await page.evaluate(() => document.querySelector('.readback')?.textContent ?? '').catch(() => ''));
  const ke = (await mic()).k;
  await sayAll(L.no);
  s = await look();
  await shot('e-big-no');
  log = await entries();
  const savedAfterNo = !!meetingTurns(log, meetingId)[eId];
  const reAsk = s.scr === 'turn' && s.name === eName && !s.confirm && ((await spokenSince(ke)).length > 0 || (await waitMic(0, 2000)).live);
  check('e 2,00,000 not saved without yes, no asks again', heardBig && !bigSaved && askedBig && !savedAfterNo && reAsk,
    `"${L.big}": saved ${bigSaved}, read-back asks about 2,00,000 ${askedBig}; after "${L.no}": saved ${savedAfterNo}, on ${s.scr} ${s.name}, read-back ${s.confirm}, asked again ${reAsk}`);
  await saveAsDue();

  // f: Stop while listening closes the recogniser and it stays closed
  s = await look();
  let m = await waitMic(300, 3000);
  if (!m.live) { await page.locator('.talk:visible').first().click().catch(() => {}); m = await waitMic(300, 3000); }
  const stopBtn = page.locator('button:visible', { hasText: /stop|ఆపు|ఆపండి|रोको|रोकें|बंद/i })
    .or(page.locator('button:visible[aria-label*="Stop" i], button:visible[aria-label*="ఆపు"], button:visible[aria-label*="रोक"]')).first();
  const hasStop = m.live && await stopBtn.count() > 0;
  if (hasStop) await stopBtn.click().catch(() => {});
  await page.waitForTimeout(2500);
  const mf = await mic();
  await shot('f-stopped');
  check('f Stop control stops listening', hasStop && !mf.live && mf.n === m.n,
    !m.live ? 'the mic never opened on the turn' : !hasStop ? 'no Stop button while the mic is listening (the mic button only says "tap when finished")'
      : `after Stop the recogniser is ${mf.live ? 'still open' : 'closed'}, ${mf.n - m.n} opened again`);

  // g: who is left lists the members with no turn yet
  s = await look();
  log = await entries();
  const doneIds = new Set(Object.keys(meetingTurns(log, meetingId)));
  const remaining = NAMES.filter((n) => !doneIds.has(ID[n]));
  const kg = (await mic()).k;
  const heardLeft = await sayAll(L.left);
  const sg = await look();
  await shot('g-who-left');
  const spokeG = (await spokenSince(kg)).map((x) => x.text).join(' ');
  const replyG = await page.evaluate(() => [...document.querySelectorAll('.note, .readback, [role="status"], .dwarn')].map((x) => x.textContent).join(' ')).catch(() => '');
  const missing = remaining.filter((n) => !replyG.includes(n) && !spokeG.includes(n));
  check('g who is left lists remaining members', heardLeft && missing.length === 0,
    `"${L.left}" on ${s.name}: ${remaining.length} left, not listed on screen: ${missing.join(', ') || '-'}; spoken: "${spokeG.slice(0, 100)}"`);
  if ((await look()).confirm) await tap('.dock button.no');

  // h: loan for Saraswathi while Ramanamma's turn is open
  s = await look();
  const turnName = s.name;
  await sayAll(L.loan);
  const sh = await look();
  await sayAll(L.amount);
  await sayAll(L.give);
  await shot('h-loan-other');
  await sayAll(L.yes);
  log = await entries();
  const loans = log.filter((e) => e.type === 'loan' && e.meetingId === meetingId);
  const sh2 = await look();
  check('h loan for another member requested and given',
    sh.scr === 'loan' && sh.name === 'Saraswathi' && loans.length === 1 && loans[0].member === 'm1' && loans[0].values.amount === 5000 && loans[0].values.decision === 'given' && sh2.scr === 'turn' && sh2.name === turnName,
    `"${L.loan}" on ${turnName}: opened ${sh.scr} ${sh.name}; loans ${JSON.stringify(loans.map((e) => [e.member, e.values.amount, e.values.decision]))}; back on ${sh2.scr} ${sh2.name}`);
  if ((await look()).scr === 'loan') { await page.goBack().catch(() => {}); await settle(); }

  // i: browser Back on a turn goes to the previous member, inside the app
  s = await look();
  const prevName = s.name;
  await saveAsDue();
  const si0 = await look();
  await page.goBack({ waitUntil: 'commit' }).catch(() => {});
  await page.waitForTimeout(1200);
  const inApp = page.url().startsWith(base);
  const si = inApp ? await look() : { scr: 'left', name: '' };
  await shot('i-back');
  check('i browser Back stays in the app on the previous step', inApp && si.scr === 'turn' && si.name === prevName,
    `Back on ${si0.name}'s turn: url ${page.url()}, screen ${si.scr} ${si.name} (wanted ${prevName})`);
  if (!inApp) { await page.goto(base + '?lang=' + lang); await page.waitForTimeout(1200); }
  // forward again to the member after her
  for (let i = 0; i < 4 && (await look()).name === prevName; i++) {
    if ((await look()).confirm) await sayAll(L.yes);
    else await page.goForward().catch(() => {});
    await settle();
  }
  if ((await look()).name === prevName) await saveAsDue();

  // j: reload mid-turn comes back to the same meeting and member
  s = await look();
  await page.reload();
  await page.waitForTimeout(1500);
  const sj = await look();
  log = await entries();
  const sameMeeting = meetingOf(log) === meetingId && !log.some((e) => e.type === 'close' && e.meetingId === meetingId);
  await shot('j-reload');
  check('j reload mid-turn returns to the same meeting and member', s.scr === 'turn' && sj.scr === 'turn' && sj.name === s.name && sameMeeting,
    `before ${s.scr} ${s.name}, after ${sj.scr} ${sj.name}, same meeting ${sameMeeting}`);

  // k: switch language mid-meeting; the next prompt is in the new language and nothing is lost
  s = await look();
  const nBefore = (await entries()).length;
  const kk = (await mic()).k;
  const hasSel = await page.locator('.langsel:visible').count() > 0;
  if (hasSel) await page.selectOption('.langsel', next).catch(() => {});
  await page.waitForTimeout(1500);
  L = W[next];
  const sk = await look();
  await sayAll(L.yes);
  const spokeK = await spokenSince(kk);
  const sk2 = await look();
  await shot('k-lang-switch');
  const nAfter = (await entries()).length;
  const promptText = await page.evaluate(() => [...document.querySelectorAll('.bigname, .readback, .dock .hint, h1')].map((x) => x.textContent).join(' ')).catch(() => '');
  const voiceOk = spokeK.length > 0 && spokeK.every((x) => x.lang.startsWith(next) || x.text.includes('/' + next + '/'));
  const textOk = next === 'en' ? !/[\u0900-\u0D7F]/.test(promptText) : L.script.test(promptText);
  check('k language switch mid-meeting keeps state, next prompt in new language',
    hasSel && sk.lang === next && sk.scr === 'turn' && sk.name === s.name && nAfter >= nBefore && voiceOk && textOk && sk2.scr === 'turn',
    `select ${hasSel}, html lang ${sk.lang}, on ${sk.scr} ${sk.name} (was ${s.name}), entries ${nBefore}->${nAfter}, spoken ${JSON.stringify(spokeK.map((x) => x.lang || x.text.slice(0, 30)))}, prompt text in ${next} ${textOk}`);

  // finish the turns as due, then close by voice
  for (let i = 0; i < 40; i++) {
    s = await look();
    if (s.scr !== 'turn') break;
    if (!(await saveAsDue())) await page.waitForTimeout(300);
  }
  s = await look();
  if (s.scr === 'loan') await sayAll(L.close);
  s = await look();
  await shot('l-close');
  log = await entries();
  const live = Object.values(meetingTurns(log, meetingId));
  const sum = (k) => live.reduce((a, e) => a + Number(e.values[k] ?? 0), 0);
  const given = log.filter((e) => e.type === 'loan' && e.meetingId === meetingId && e.values.decision === 'given').reduce((a, e) => a + Number(e.values.amount), 0);
  const want = sum('savings') + sum('principal') + sum('interest') + sum('fine') - given;
  // blind count: the book cash is hidden until the box is counted; the count is said, then the figure shows
  const blindText = s.scr === 'close' ? await page.locator('.cashbox .num').first().textContent().catch(() => '') : '';
  const blindOk = want < 0 || (s.scr === 'close' && !/\d/.test(blindText));
  if (s.scr === 'close' && want >= 0) await sayAll(String(want));
  const cashText = s.scr === 'close' ? await page.locator('.cashbox .num').first().textContent().catch(() => '') : '';
  const cash = Number(String(cashText).replace(/[^\d]/g, ''));
  const totalsShown = s.scr === 'close' && await page.locator('.totals .trow').count() >= 5;
  await shot('l-counted');
  if (s.scr === 'close') await sayAll(L.yes);
  log = await entries();
  const closeE = log.find((e) => e.type === 'close' && e.meetingId === meetingId);
  const closed = !!closeE && (want < 0 || closeE.values.counted === want);
  await shot('l-locked');
  check('l close by voice, cash hidden until counted, totals shown, cash = savings + principal + interest + fines - loans',
    blindOk && totalsShown && cash === want && closed && live.length === 12,
    `screen ${s.scr}, before count ${blindText}, totals shown ${totalsShown}, cash shown ${cashText} vs ${want} from ${live.length} turns and loans ${given}, locked ${!!closeE} counted ${closeE?.values?.counted}`);

  // m: passbook print view has text column headers
  await page.goto(base + '?lang=' + lang);
  await page.waitForTimeout(1200);
  L = W[lang];
  const km = (await mic()).k;
  const heardPb = await sayAll(L.pb);
  const spokeM = (await spokenSince(km)).map((x) => x.text).join(' | ');
  const pb = await page.waitForSelector('.pb', { timeout: 4000 }).then(() => true, () => false);
  await page.emulateMedia({ media: 'print' });
  await page.waitForTimeout(400);
  const heads = await page.$$eval('table th', (x) => x.filter((h) => h.offsetParent !== null || getComputedStyle(h).display !== 'none').map((h) => h.textContent.trim())).catch(() => []);
  await shot('m-passbook-print');
  await page.emulateMedia({ media: 'screen' });
  const textHeads = heads.filter((h) => /\p{L}/u.test(h));
  check('m passbook print view has text column headers', pb && heads.length >= 3 && textHeads.length === heads.length,
    pb ? `headers ${JSON.stringify(heads)}` : `"${L.pb}" on Home (heard ${heardPb}) did not open a passbook; reply "${spokeM.slice(0, 100)}"`);
} catch (e) {
  check('run', false, e?.message ?? String(e));
  await shot('crash');
} finally {
  await sample('end');
  const rawLine = (r) => { const i = r.text.indexOf(r.hit); return `${r.where}: "${r.text.slice(Math.max(0, i - 40), i + 40).replace(/\s+/g, ' ')}"`; };
  check('o no raw template text on screen or in speech', raw.length === 0, raw.slice(0, 3).map(rawLine).join(' | '));
  check('n no console or page errors during the run', errs.length === 0, errs.slice(0, 3).join(' | '));
  await browser.close().catch(() => {});
}
if (failed === 0) console.log(`MEETING_OK ${lang}`);
process.exit(failed ? 1 : 0);
