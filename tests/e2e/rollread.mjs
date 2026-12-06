// Every name in the roll call is said back (yes, present, absent, tap). Not part of `npx vitest run`.
// Usage: node tests/e2e/rollread.mjs <baseUrl> <lang>     (lang: te, hi or en; serve a build at baseUrl first)
// The browser recogniser and phone voice are faked (no ?sim box), so every phrase goes through the same path as
// real speech: the app opens the recogniser, window.__hear(text) gives it one final result. The mic is tapped only
// when no recogniser is open. Each check prints PASS or FAIL; MEETING_OK <lang> is printed last when all pass.
// Env: PLAYWRIGHT_CORE, CHROME; OUT for screenshots (default: a temp folder).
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
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, serviceWorkers: 'block' });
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

const MANY = { te: 'అంజమ్మ, రాణి, ఫాతిమా అందరూ రావాల్సినంత', hi: 'अंजम्मा, रानी और फ़ातिमा ने पूरा दिया', en: 'Anjamma, Rani and Fathima are all as due' };
const ABS = { te: 'అంజమ్మ రాణి రాలేదు, మిగతా అందరూ వచ్చారు', hi: 'अंजम्मा और रानी नहीं आईं, बाकी सब आए', en: "Anjamma and Rani didn't come, rest present" };
const LC = { te: 'te', hi: 'hi', en: 'en' }[lang];
// every name in the roll call is said back, whether answered yes, present, absent or by tap
const PW = { te: 'ఉన్నారు', hi: 'हाज़िर', en: 'present' }, AW = { te: 'రాలేదు', hi: 'नहीं आई', en: 'absent' };
const SP = { te: 'ఉన్నారు', hi: 'हाज़िर', en: 'present' }, SA = { te: 'రాలేదు', hi: 'नहीं आईं', en: 'absent' };
try {
  await page.goto(base + '?lang=' + lang);
  await page.waitForSelector('[data-start]', { timeout: 15000 });
  await page.waitForTimeout(800);
  await sayAll(L.start);
  let s = await look();
  check('started', s.scr === 'roll', s.scr);
  const ways = ['yes', 'word-present', 'word-absent', 'tap-present', 'tap-absent'];
  const allSpoken = [];
  for (let i = 0; i < 12; i++) {
    s = await look();
    if (s.scr !== 'roll') break;
    const name = s.name, way = ways[i % ways.length];
    const k = (await mic()).k, t0 = ttsSaid.length;
    if (way === 'yes') await sayAll(L.yes);
    else if (way === 'word-present') await sayAll(PW[lang]);
    else if (way === 'word-absent') await sayAll(AW[lang]);
    else if (way === 'tap-present') await tap('.row.answer button.yes');
    else await tap('.row.answer button.no');
    await page.waitForTimeout(400);
    const sp = [...(await spokenSince(k)).map((x) => x.text).filter((t) => !t.startsWith('clip:')), ...ttsSaid.slice(t0)];
    allSpoken.push(...sp);
    const want = way.endsWith('absent') ? SA[lang] : SP[lang];
    check(`${i + 1} ${name} (${way}) read back`, sp.some((t) => t.includes(name) && t.includes(want)), JSON.stringify(sp));
  }
  s = await look();
  check('roll call finished', s.scr !== 'roll', s.scr);
  await shot('rollread-end');
} catch (e) { check('no crash', false, e.message); }
console.log(`server voice lines asked for: ${ttsSaid.length}`);
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' / '));
await browser.close();
process.exit(failed ? 1 : 0);
