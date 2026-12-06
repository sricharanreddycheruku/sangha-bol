// Roll call by voice in one sentence: absentees named in many real ways are marked and read back, and the meeting
// waits for a yes before the first turn. Also checks the heard-words panel, that tapping the mic during the opening
// stops the lines queued after it, and the time to the first sound when the server voice is slow.
// Not part of `npx vitest run`.
// Usage: node tests/e2e/rollvoice.mjs <baseUrl> <te|hi|en>     (serve a build at baseUrl first)
// Env: PLAYWRIGHT_CORE, CHROME; OUT for screenshots (default: a temp folder); TTS_DELAY_MS (default 5000).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const [baseArg, lang] = process.argv.slice(2);
if (!baseArg || !['te', 'hi', 'en'].includes(lang)) {
  console.log('usage: node tests/e2e/rollvoice.mjs <baseUrl> <te|hi|en>');
  process.exit(2);
}
const base = baseArg.endsWith('/') ? baseArg : baseArg + '/';
const pwPath = process.env.PLAYWRIGHT_CORE || 'playwright-core';
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const out = process.env.OUT || join(tmpdir(), 'sangha-rollvoice', lang);
const ttsDelay = Number(process.env.TTS_DELAY_MS || 5000);
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (name, ok, why = '') => { console.log(ok ? `PASS ${name}` : `FAIL ${name}: ${why}`); if (!ok) failed++; return ok; };

const NAMES = ['Saraswathi', 'Lakshmi', 'Padma', 'Ramanamma', 'Venkayamma', 'Sujatha', 'Kavitha', 'Anjamma', 'Rani', 'Mary', 'Fathima', 'Bhavani'];
const ID = Object.fromEntries(NAMES.map((n, i) => [n, 'm' + (i + 1)]));
const THREE = ['Anjamma', 'Rani', 'Fathima'];
const W = {
  te: { start: 'మీటింగ్ మొదలుపెట్టు', yes: 'సరే', no: 'కాదు', all: 'అందరూ వచ్చారు', absent: 'రాలేదు' },
  hi: { start: 'मीटिंग शुरू करो', yes: 'हाँ', no: 'नहीं', all: 'सब हाज़िर हैं', absent: 'नहीं आईं' },
  en: { start: 'start meeting', yes: 'yes', no: 'no', all: 'all present', absent: 'absent' },
};
// the ways a secretary says "three are absent, the rest came", as the recogniser writes them
// kind: all = "the rest came" is in the sentence, so a yes goes on to the turns; only = just the absentees, so the
// roll call goes on with the names left; amb = names with "all came" and no "except" (the phone dropped it): the names
// are said back as present and the meeting waits, so a "no" can take it back
const BULK = {
  te: [
    ['అంజమ్మ రాణి ఫాతిమా రాలేదు', 'only'],
    ['అంజమ్మ, రాణి, ఫాతిమా రాలేదు, మిగతా అందరూ వచ్చారు', 'all'],
    ['అంజమ్మ రాణి ఫాతిమా తప్ప అందరూ వచ్చారు', 'all'],
    ['అంజమ్మ రాణి ఫాతిమా కాకుండా అందరూ వచ్చారు', 'all'],
    ['అంజమ్మ రాణి ఫాతిమా తప్పించి అందరూ వచ్చారు', 'all'],
    ['అంజమ్మ రాణి ఫాతిమా మినహా అందరూ ఉన్నారు', 'all'],
    ['అంజమ్మ గారు రాణి గారు ఫాతిమా గారు రాలేదండి', 'only'],
    ['అంజమ్మ, రాణి, ఫాతిమా అందరూ వచ్చారు', 'amb'],
    ['అందరూ వచ్చారు అంజమ్మ రాణి ఫాతిమా', 'amb'],
    ['అందరూ వచ్చారు అంజమ్మ రాణి ఫాతిమా రాలేదు', 'all'],
    ['Anjamma Rani Fathima raaledu', 'only'],
    ['Anjamma Rani Fathima kakunda andaru vacharu', 'all'],
  ],
  hi: [
    ['अंजम्मा रानी फ़ातिमा नहीं आईं', 'only'],
    ['अंजम्मा, रानी और फ़ातिमा को छोड़कर सब आए', 'all'],
    ['अंजम्मा रानी फ़ातिमा के सिवा सब हाज़िर हैं', 'all'],
  ],
  en: [
    ['Anjamma Rani Fathima absent', 'only'],
    ['everyone except Anjamma, Rani and Fathima is present', 'all'],
    ['all present except Anjamma Rani Fathima', 'all'],
  ],
};

// the phone's recogniser and voice, faked as in rollread.mjs; window.__marks keeps when each line began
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
    window.__heardAt = performance.now();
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
      const item = { text: u.text, lang: u.lang || u.voice?.lang || '', at: performance.now(), live: window.__recs.some((x) => x.live) };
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
      const item = { text: 'clip:' + this.src, lang: '', at: performance.now(), live: window.__recs.some((x) => x.live) };
      window.__spoken.push(item);
      setTimeout(() => this.onplaying?.(), 10);
      setTimeout(() => { if (window.__spoken[window.__spoken.length - 1] === item) this.onended?.(); }, 300);
      return Promise.resolve();
    }
    pause() {}
  };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; } };
};

const silentWav = (() => {
  const pcm = Buffer.alloc(4800), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
})();
const browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
const errs = [];
const noDevice = /^The AudioContext encountered an error from the audio device or the WebAudio renderer/;

// one fresh phone per case; slowVoice: the server offers Gemini speech and every line takes ttsDelay ms to come
async function phone({ slowVoice = false, width = 360, height = 760 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  await ctx.addInitScript(fakeSpeech);
  const page = await ctx.newPage();
  const ttsSaid = [];
  if (slowVoice) await page.route('**/api/caps', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sarvam: false, voices: [], parse: null, tts: 'gemini' }) }));
  await page.route('**/api/tts', async (route) => {
    try { ttsSaid.push(JSON.parse(route.request().postData() || '{}').text ?? ''); } catch { /* not JSON */ }
    if (slowVoice) await new Promise((ok) => setTimeout(ok, ttsDelay));
    route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav }).catch(() => {});
  });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !noDevice.test(m.text()) && !/api\/(caps|tts)/.test(m.text())) errs.push('console: ' + m.text()); });
  const look = () => page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn' : q('.namechips') ? 'rollsum' : 'other';
    return { scr, body: document.body.innerText, heard: q('[data-testid="heard"]')?.innerText ?? '' };
  });
  const mic = () => page.evaluate(() => ({ live: window.__recs.some((x) => x.live), since: window.__recs.filter((x) => x.live).map((x) => performance.now() - x.at).pop() ?? -1, k: window.__spoken.length })).catch(() => ({ live: false, since: -1, k: 0 }));
  const waitMic = async (ms, limit) => {
    for (let t = 0; t < limit; t += 50) { const m = await mic(); if (m.live && m.since >= ms) return m; await page.waitForTimeout(50); }
    return mic();
  };
  const say = async (t, settle = 900) => {
    let m = await waitMic(500, 4000);
    if (!m.live) {
      const b = page.locator('.talk:visible').first();
      if (await b.count()) { await b.click().catch(() => {}); m = await waitMic(500, 3000); }
    }
    if (!m.live) return false;
    await page.evaluate((t) => window.__hear(t), t);
    await page.waitForTimeout(settle);
    return true;
  };
  const spokenSince = (k) => page.evaluate((k) => window.__spoken.slice(k), k).catch(() => []);
  const marks = () => page.evaluate(() => new Promise((res) => {
    const rq = indexedDB.open('sangha-bol');
    rq.onerror = () => res({});
    rq.onsuccess = () => {
      const db = rq.result;
      if (![...db.objectStoreNames].includes('log')) { db.close(); res({}); return; }
      const g = db.transaction('log').objectStore('log').getAll();
      g.onsuccess = () => {
        db.close();
        const m = {};
        for (const e of g.result) if (e.type === 'attendance' && e.member) { if (e.values.status === 'unmarked') delete m[e.member]; else m[e.member] = e.values.status; }
        res(m);
      };
    };
  })).catch(() => ({}));
  await page.goto(base + '?lang=' + lang);
  await page.waitForSelector('[data-start]', { timeout: 15000 });
  await page.waitForTimeout(600);
  return { ctx, page, look, mic, say, spokenSince, marks, ttsSaid };
}
const L = W[lang];
const absentOf = (m) => NAMES.filter((n) => m[ID[n]] === 'absent');

try {
  // 1. every way of naming three absentees: marked, read back, and no turn before a yes
  for (const [i, [line, kind]] of BULK[lang].entries()) {
    const p = await phone();
    await p.say(L.start);
    let s = await p.look();
    if (!check(`${i + 1} started`, s.scr === 'roll', s.scr)) { await p.ctx.close(); continue; }
    const k = (await p.mic()).k;
    await p.say(line, 1500);
    s = await p.look();
    const sp = [...(await p.spokenSince(k)).map((x) => x.text), ...p.ttsSaid].join(' | ');
    const m = await p.marks();
    check(`${i + 1} "${line}" waits for a yes`, s.scr !== 'turn', s.scr);
    check(`${i + 1} heard words shown`, s.heard.includes(line.split(/[ ,]/)[0]), JSON.stringify(s.heard));
    if (kind === 'amb') {
      check(`${i + 1} names said back as present`, THREE.every((n) => sp.includes(n)) && sp.includes(lang === 'te' ? 'ఉన్నారు' : lang === 'hi' ? 'हाज़िर' : 'present'), sp);
      await p.say(L.no, 1500);
      s = await p.look();
      check(`${i + 1} no takes it back`, s.scr !== 'turn' && Object.keys(await p.marks()).length === 0, `${s.scr} ${JSON.stringify(await p.marks())}`);
      await p.ctx.close();
      continue;
    }
    check(`${i + 1} three marked absent`, JSON.stringify(absentOf(m)) === JSON.stringify(THREE), JSON.stringify(absentOf(m)));
    check(`${i + 1} absentees read back`, THREE.every((n) => sp.includes(n)) && (sp.includes(L.absent) || sp.includes('गैरहाज़िर')), sp);
    if (i === 1) await p.page.screenshot({ path: join(out, 'rollsum-360.png') });
    await p.say(L.yes, 1500);
    s = await p.look();
    if (kind === 'all') check(`${i + 1} yes goes to the first turn`, s.scr === 'turn', s.scr);
    else check(`${i + 1} roll call goes on, three still absent`, s.scr !== 'turn' && absentOf(await p.marks()).length === 3, s.scr);
    await p.ctx.close();
  }

  // 2. one "no" after the read-back takes the marks back and asks again
  {
    const p = await phone();
    await p.say(L.start);
    await p.say(BULK[lang][1][0], 1500);
    await p.say(L.no, 1500);
    const s = await p.look();
    const m = await p.marks();
    check('no takes the marks back', absentOf(m).length === 0 && s.scr !== 'turn', `${s.scr} ${JSON.stringify(absentOf(m))}`);
    await p.ctx.close();
  }

  // 3. a plain "all present" still goes straight on to the first turn
  {
    const p = await phone();
    await p.say(L.start);
    await p.say(L.all, 1500);
    const s = await p.look();
    const m = await p.marks();
    check('plain all present goes on', s.scr === 'turn' && Object.values(m).filter((x) => x === 'present').length === 12, `${s.scr} ${Object.keys(m).length}`);
    await p.ctx.close();
  }

  // 4. tapping the mic while the opening line plays: nothing more is said over the open mic
  {
    const p = await phone();
    const b = p.page.locator('[data-start]').first();
    await b.click();
    await p.page.waitForFunction(() => window.__spoken.length > 0, null, { timeout: 8000 }).catch(() => {});
    await p.page.waitForTimeout(60);
    const k = (await p.mic()).k;
    if ((await p.look()).scr === 'roll') await p.page.locator('.talk:visible').first().click().catch(() => {});
    await p.page.waitForTimeout(1500);
    const after = (await p.spokenSince(k)).filter((x) => x.live);
    check('no line over the open mic', after.length === 0, JSON.stringify(after.map((x) => x.text)));
    await p.ctx.close();
  }

  // 5. the first words with a slow server voice: the phone's voice starts within the cap
  {
    const p = await phone({ slowVoice: true });
    await p.page.waitForTimeout(500);
    await p.say(L.start, 0);
    await p.page.waitForFunction(() => window.__spoken.some((x) => x.at > window.__heardAt), null, { timeout: ttsDelay + 9000 }).catch(() => {});
    const ms = await p.page.evaluate(() => { const x = window.__spoken.find((y) => y.at > window.__heardAt); return x ? Math.round(x.at - window.__heardAt) : -1; });
    console.log(`time to first audio with /api/tts delayed ${ttsDelay} ms: ${ms} ms`);
    check('first audio within 2 s', ms >= 0 && ms < 2000, String(ms));
    await p.ctx.close();
  }

  // screenshots of the read-back and the heard words on a laptop screen
  {
    const p = await phone({ width: 1366, height: 768 });
    await p.say(L.start);
    await p.say(BULK[lang][1][0], 1500);
    await p.page.screenshot({ path: join(out, 'rollsum-1366.png') });
    await p.ctx.close();
  }
} catch (e) { check('no crash', false, e.message); }
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' / '));
console.log(`screenshots: ${out}`);
await browser.close();
process.exit(failed ? 1 : 0);
