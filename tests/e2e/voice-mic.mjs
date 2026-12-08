// Browser check of the recorder path (the speech service path) with no keys. Not part of `npx vitest run`.
// Run after `npm run build`:  node tests/e2e/voice-mic.mjs
// /api/caps and /api/stt are answered inside the page by route interception, and the mic is an oscillator whose
// loudness the script switches on and off, so each spoken answer is one recorded take sent to /api/stt.
// For each language: roll call by voice, the app sent to the background while the mic records and while the take
// is sending (on RollCall, Turn and Loan: the take is dropped, nothing is marked, saved or given), a turn saved by
// "yes", "wrong" right after that save goes back to her and the fix is a new entry pointing to the first one,
// then one loan given by voice. One roll call answer is said right on the beep, inside the recorder's room window.
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT as in sync2.mjs; PORT to use a fixed port; LANGS=te,en,hi to pick languages.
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
const dir = mkdtempSync(join(tmpdir(), 'sangha-mic-'));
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

const W = {
  en: { present: 'present', yes: 'yes', wrong: 'wrong', fix: 'savings 300', loan: 'Saraswathi 5000 for buffalo 10 months', give: 'give' },
  te: { present: 'ఉన్నారు', yes: 'సరే', wrong: 'తప్పు', fix: 'పొదుపు మూడు వందలు', loan: 'సరస్వతికి ఐదు వేలు గేదె కోసం పది నెలలు', give: 'ఇవ్వండి' },
  hi: { present: 'हाज़िर', yes: 'हाँ', wrong: 'गलत', fix: 'बचत तीन सौ', loan: 'सरस्वती को पाँच हज़ार भैंस के लिए दस महीने', give: 'दे दो' },
};

// the mic is an oscillator through a gain that window.__loud switches on and off. One audio context for the whole
// run, and each take gets a clone of its track: the app stops the clone, the source keeps going. Headless Chrome
// sometimes freezes a context's clock (after the page was hidden, or a new context under load), which hands over
// silence, so a context whose clock does not move is replaced. The times of each take's getUserMedia call and
// recorder start are kept, so a test speaks only once the recorder is listening.
const fakeMic = () => {
  let src;
  const start = MediaRecorder.prototype.start;
  MediaRecorder.prototype.start = function (...a) { window.__recAt = Date.now(); return start.apply(this, a); };
  const make = () => {
    const ac = new AudioContext();
    const o = ac.createOscillator(); o.frequency.value = 300;
    const g = ac.createGain(); g.gain.value = 0;
    const d = ac.createMediaStreamDestination();
    o.connect(g); g.connect(d); o.start();
    src = { ac, g, stream: d.stream };
  };
  setInterval(() => { if (src) src.g.gain.value = window.__loud ? 0.6 : 0; }, 20);
  // the fake mic's own clock, to tell a take the app missed from one the fake mic never played
  window.__micClock = () => src?.ac.currentTime ?? 0;
  navigator.mediaDevices.getUserMedia = async () => {
    window.__gumAt = Date.now();
    for (let k = 0; k < 3; k++) {
      if (!src) make();
      await Promise.race([src.ac.resume(), new Promise((r) => setTimeout(r, 500))]);
      const t = src.ac.currentTime;
      await new Promise((r) => setTimeout(r, 150));
      if (src.ac.currentTime > t) break;
      src.ac.close().catch(() => {}); src = null;
    }
    if (!src) make();
    const s = new MediaStream(src.stream.getAudioTracks().map((t) => t.clone()));
    window.__tracks = (window.__tracks || []).concat(s.getTracks());
    return s;
  };
};

const run = async (browser, lang) => {
  const w = W[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  await ctx.addInitScript(fakeMic);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  // the speech service answers with a full stop at the end, so the fake one does too
  let next = w.yes, delay = 0, stt = 0;
  await page.route('**/api/caps', (r) => r.fulfill({ json: { sarvam: true, voices: [], parse: false } }));
  await page.route('**/api/tts', (r) => r.fulfill({ status: 500, body: 'no' }));
  await page.route('**/api/parse', (r) => r.fulfill({ status: 500, body: 'no' }));
  await page.route('**/api/stt', async (r) => { stt++; const t = next; if (delay) await new Promise((x) => setTimeout(x, delay)); await r.fulfill({ json: { transcript: t + '.' } }).catch(() => {}); });
  const entries = () => page.evaluate(() => new Promise((res, rej) => {
    const rq = indexedDB.open('sangha-bol');
    rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => {
      const db = rq.result;
      const n = [...db.objectStoreNames].find((x) => /log|entr/i.test(x)) ?? db.objectStoreNames[0];
      const g = db.transaction(n).objectStore(n).getAll();
      g.onsuccess = () => res(g.result);
    };
  }));
  const count = async (t) => (await entries()).filter((e) => e.type === t).length;
  const look = () => page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const h1 = q('h1')?.textContent ?? '';
  const stepAt = () => [...document.querySelectorAll('.stepper li')].findIndex((li) => li.classList.contains('on'));
    const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn' : stepAt() === 2 ? 'loan' : q('.namechips') ? 'rollsum' : 'other';
    return { scr, name: q('.bigname')?.textContent?.replace(/\s*(గారు|जी)?\?$/, '').trim() ?? '', live: !!q('.talk.live'), sending: !!q('.dhint.live') && !q('.talk.live'), confirm: !!q('.dock button.yes'),
      pend: !!q('.dock button.yes.primary'), fixing: [...document.querySelectorAll('.note[role="status"]')].some((x) => x.querySelector('svg path[d^="M4 20h4L19"]')),
      trackLive: (window.__tracks || []).some((t) => t.readyState === 'live'), dock: q('.dock')?.textContent?.slice(0, 80) ?? '' };
  });
  const vis = (hidden) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  const loud = (v) => page.evaluate((v) => { window.__loud = v; }, v);
  const waitIdle = async () => { for (let i = 0; i < 100 && (await look()).live; i++) await page.waitForTimeout(150); };
  // the button shows the mic as open before the recorder has the stream, and the recorder takes the room's level
  // for 300 ms once it starts after the open tone: speak only after that, as a person does after the beep;
  // a tap that lands just as the hands-free listen opens closes it again, so tap until the recorder runs
  const recFor = () => page.evaluate(() => (window.__tracks || []).some((t) => t.readyState === 'live') && window.__recAt >= window.__gumAt ? Date.now() - window.__recAt : -1);
  // wait: how long the recorder runs before the voice starts; 0 speaks right on the beep, inside its 300 ms room window
  const openMic = async (wait = 500) => {
    for (let k = 0; k < 3; k++) {
      if (!(await look()).live) await page.click('.dock .talk');
      for (let i = 0; i < 40 && (await recFor()) < 0; i++) await page.waitForTimeout(100);
      if ((await recFor()) >= 0) break;
    }
    if ((await recFor()) < 0) console.log(`note ${lang}: the recorder did not start after 3 taps (dock "${(await look()).dock}")`);
    for (let i = 0; i < 20 && (await recFor()) < wait; i++) await page.waitForTimeout(50);
  };
  // one spoken answer: open the mic (or use the open hands-free listen), voice, then quiet until the answer is used
  // and the hands-free mic is back (or a few seconds when it does not come back)
  // when the fake mic's clock stood still while it spoke, it sent silence and nothing was sent on: said once more
  const talk = async (text, wait, again = true) => {
    next = text; delay = 0;
    const s0 = stt;
    await openMic(wait);
    const c0 = await page.evaluate(() => window.__micClock());
    await loud(true); await page.waitForTimeout(1200); await loud(false);
    const played = (await page.evaluate(() => window.__micClock())) - c0;
    for (let i = 0; i < 100 && stt === s0; i++) await page.waitForTimeout(100);
    if (stt === s0 && played < 0.6 && again) { console.log(`note ${lang}: the fake mic stalled (${played.toFixed(2)} s played), "${text}" said again`); return talk(text, wait, false); }
    for (let i = 0; i < 50 && (await look()).sending; i++) await page.waitForTimeout(100);
    for (let i = 0; i < 60 && !(await look()).live; i++) await page.waitForTimeout(150);
    await page.waitForTimeout(300);
  };
  // app switch while the mic records: the take is never sent and the mic is released
  const hiddenRec = async (where, answer, unchanged) => {
    next = answer; delay = 0;
    await openMic(); const open = (await look()).live;
    const s0 = stt;
    await vis(true); await page.waitForTimeout(200);
    await loud(true); await page.waitForTimeout(600); await loud(false); await page.waitForTimeout(3500);
    const g = await look();
    const n = await unchanged();
    await vis(false); await page.waitForTimeout(400);
    const b = await look();
    check(open && !g.live && !g.trackLive && stt === s0 && n && !b.live, `${lang}: ${where}: app switch while recording: mic released, nothing sent or saved (sent ${stt - s0})`);
  };
  // app switch while the take is sending: the late answer is dropped
  const hiddenSend = async (where, answer, unchanged) => {
    next = answer; delay = 1500;
    await openMic();
    const s0 = stt;
    await loud(true); await page.waitForTimeout(1200); await loud(false);
    for (let i = 0; i < 100 && stt === s0; i++) await page.waitForTimeout(100);
    await vis(true); await page.waitForTimeout(2500);
    const g = await look(); const n = await unchanged();
    await vis(false); await page.waitForTimeout(400);
    const b = await look();
    check(stt > s0 && n && !g.live && !b.live && !/⏳/.test(b.dock), `${lang}: ${where}: app switch while sending: late answer dropped, clear state after (sent ${stt - s0}, kept ${n}, live ${g.live}/${b.live}, dock "${b.dock}")`);
    delay = 0;
  };

  await page.goto(base + '?lang=' + lang);
  await page.waitForSelector('[data-start]'); await page.waitForTimeout(800);
  await page.click('[data-start]'); await page.waitForTimeout(1200);
  await hiddenRec('roll call', w.present, async () => (await count('attendance')) === 0);
  await talk(w.present);
  check((await count('attendance')) === 1, `${lang}: roll call answer by voice after coming back`);
  await hiddenSend('roll call', w.present, async () => (await count('attendance')) === 1);
  await talk(w.present);
  check((await count('attendance')) === 2, `${lang}: roll call answer after the dropped take (${await count('attendance')} marked)`);
  const sb = stt, ab = await count('attendance');
  await talk(w.present, 0);
  check(stt === sb + 1 && (await count('attendance')) === ab + 1, `${lang}: an answer said right on the beep is heard and marked (sent ${stt - sb}, marked ${(await count('attendance')) - ab})`);
  for (let i = 0; i < 30; i++) { const s = await look(); if (s.scr === 'turn') break; await talk(s.scr === 'rollsum' ? w.yes : w.present); }
  // first turn: read-back by voice, app switches drop the "yes", then a "yes" saves it
  const first = (await look()).name;
  await talk(w.yes);
  const t0 = await look();
  await hiddenRec('turn read-back', w.yes, async () => (await count('turn')) === 0);
  await hiddenSend('turn read-back', w.yes, async () => (await count('turn')) === 0);
  await talk(w.yes);
  const t1 = await look();
  check(t0.confirm && (await count('turn')) === 1 && t1.name !== first, `${lang}: ${first}'s turn saved by "${w.yes}", screen on ${t1.name}`);
  // "wrong" right after the save goes back to her; the fix is a new entry pointing to the first one
  await talk(w.wrong);
  const t2 = await look();
  check(t2.name === first && t2.fixing && (await count('turn')) === 1, `${lang}: "${w.wrong}" after the save goes back to ${first} to correct`);
  await talk(w.fix); await talk(w.yes);
  const own = (await entries()).filter((e) => e.type === 'turn' && e.member === 'm1');
  check(own.length === 2 && own[1].corrects === own[0].id && own[1].values.savings === 300, `${lang}: correction by voice points to ${first}'s first entry, savings 300`);
  // the rest of the turns by tap, only to reach the loan screen
  await page.evaluate(() => document.querySelector('.talk.live')?.click());
  for (let i = 0; i < 60; i++) { const x = await look(); if (x.scr !== 'turn') break; await page.click(x.confirm ? '.dock button.yes' : '.dock .primary'); await page.waitForTimeout(500); }
  await waitIdle();
  check((await look()).scr === 'loan', `${lang}: reached the loan screen`);
  await talk(w.loan); await talk(w.give);
  const l0 = await look();
  await hiddenRec('loan read-back', w.yes, async () => (await count('loan')) === 0);
  await hiddenSend('loan read-back', w.yes, async () => (await count('loan')) === 0);
  const sy = stt;
  await talk(w.yes);
  const loans = (await entries()).filter((e) => e.type === 'loan');
  check(l0.pend && loans.length === 1 && loans[0].member === 'm1' && loans[0].values.amount === 5000, `${lang}: loan given by voice after coming back: one loan (${loans.length} loans, read-back was open: ${l0.pend}, yes sent ${stt - sy}, dock "${(await look()).dock}")`);
  await page.screenshot({ path: join(out, `voice-mic-${lang}.png`) });
  check(errs.length === 0, `${lang}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
};

let browser;
try {
  await up();
  browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio', '--disable-audio-output', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  for (const lang of (process.env.LANGS || 'te,en,hi').split(',')) await run(browser, lang);
} catch (e) {
  check(false, 'run: ' + (e?.message ?? e));
} finally {
  await browser?.close().catch(() => {});
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
