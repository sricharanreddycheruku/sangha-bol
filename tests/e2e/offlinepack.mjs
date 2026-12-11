// Browser check of the offline voice pack. Not part of `npx vitest run`.
// Run after `npm run build`:  VOICEPACK_DIR=<dir> CLIP=<wav> node tests/e2e/offlinepack.mjs
// VOICEPACK_DIR holds te/model.int8.onnx and te/vocab.txt; with REAL=1 (the reliable way) the pack downloads from huggingface.co,
// otherwise it is answered from VOICEPACK_DIR (138 MB through a route can close the browser). CLIP is a WAV of a Telugu turn ("పొదుపు రెండు వేల ఐదు వందలు") played as the mic.
// Steps: Settings > download the pack (progress, then ready); the page goes offline; the banner says speech is heard
// on the phone; on a member's turn the mic is tapped and the read-back shows the amount heard by the pack, with no
// request leaving the page. Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT as in voice-mic.mjs; EXPECT (default 2,500).
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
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
const packDir = process.env.VOICEPACK_DIR;
const clip = process.env.CLIP;
const expect = process.env.EXPECT || '2,500';
if (!clip || (!packDir && !process.env.REAL)) { console.log('usage: VOICEPACK_DIR=<dir> CLIP=<wav> node tests/e2e/offlinepack.mjs'); process.exit(2); }
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; return ok; };
const freePort = () => new Promise((res, rej) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});
const port = Number(process.env.PORT) || await freePort();
const dir = mkdtempSync(join(tmpdir(), 'sangha-pack-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, f), join(dir, f));
symlinkSync(dist, join(dir, 'dist'));
const env = { ...process.env, PORT: String(port), SYNC_DIR: join(dir, 'data'), NO_ENV_FILE: '1' };
delete env.SARVAM_API_KEY; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;
for (let i = 0; ; i++) {
  try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
  if (i > 50) throw new Error('server did not start');
  await new Promise((r) => setTimeout(r, 100));
}

let browser;
try {
  browser = await chromium.launch({
    executablePath: chrome,
    args: ['--headless', '--mute-audio', '--disable-audio-output', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  // the app's capability check fails offline by design; anything else is an error
  page.on('console', (m) => { if (process.env.DEBUG) console.log('  [page]', m.type(), m.text()); if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text())) errs.push('console: ' + m.text()); });
  page.on('worker', (w) => { if (process.env.DEBUG) console.log('  [worker]', w.url()); });
  if (process.env.DEBUG) await ctx.addInitScript(() => {
    const R = window.webkitSpeechRecognition;
    if (R) { const st = R.prototype.start; R.prototype.start = function () { console.log('browser recogniser start, online=' + navigator.onLine + ' local=' + this.processLocally); return st.call(this); }; }
    const W = window.Worker;
    window.Worker = class extends W {
      constructor(...a) { super(...a); this.addEventListener('message', (e) => console.log('worker->', JSON.stringify(e.data).slice(0, 200))); }
      postMessage(m, ...r) { const p = m?.pcm; console.log('->worker', m?.lang, p ? p.length + ' samples, peak ' + p.reduce((x, v) => Math.max(x, Math.abs(v)), 0).toFixed(3) : 'warm'); return super.postMessage(m, ...r); }
    };
  });
  // the mic: silence until window.__say() plays the clip into it, once the app's recorder is running
  await ctx.addInitScript((b64) => {
    let src;
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...a) { window.__recAt = Date.now(); return start.apply(this, a); };
    const make = async () => {
      const ac = new AudioContext();
      const d = ac.createMediaStreamDestination();
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      src = { ac, d, buf: await ac.decodeAudioData(bytes.buffer) };
    };
    window.__say = () => { const n = src.ac.createBufferSource(); n.buffer = src.buf; n.connect(src.d); n.start(); };
    navigator.mediaDevices.getUserMedia = async () => {
      if (!src) await make();
      await Promise.race([src.ac.resume(), new Promise((r) => setTimeout(r, 500))]);
      return new MediaStream(src.d.stream.getAudioTracks().map((t) => t.clone()));
    };
  }, readFileSync(clip).toString('base64'));
  let hf = 0;
  if (!process.env.REAL) {
    await ctx.route('https://huggingface.co/**', (r) => {
      hf++;
      const f = r.request().url().endsWith('vocab.txt') ? 'vocab.txt' : 'model.int8.onnx';
      return r.fulfill({ status: 200, body: readFileSync(join(packDir, 'te', f)), headers: { 'Content-Type': 'application/octet-stream', 'Access-Control-Allow-Origin': '*' } });
    });
  }
  await page.goto(base + '?lang=te');
  await page.evaluate(() => navigator.serviceWorker?.ready);
  await page.getByRole('button', { name: /సెట్టింగ్స్|Settings/ }).first().click();
  const get = page.locator('[data-pack="get"]');
  await get.waitFor({ timeout: 15000 });
  check(/138/.test(await get.textContent()), `download button shows the size: "${await get.textContent()}"`);
  const t0 = Date.now();
  await get.click();
  const sawProgress = await page.locator('[data-pack="loading"]').waitFor({ timeout: 10000 }).then(() => true, () => false);
  await page.locator('[data-pack="ready"]').waitFor({ timeout: 600000 });
  check(sawProgress, `progress shown while downloading; ready after ${((Date.now() - t0) / 1000).toFixed(1)} s (${process.env.REAL ? 'real Hugging Face' : hf + ' requests answered locally'})`);
  await page.screenshot({ path: join(out, 'offlinepack-settings.png'), fullPage: true });

  // a reload must still find the pack
  // the phone is offline before the app opens: it starts from the service worker
  const sent = [];
  page.on('request', (r) => { if (!r.url().startsWith(base) || /\/api\/(stt|parse|intent)/.test(r.url())) sent.push(r.url()); });
  // ?screen= seeds the sample meeting but types instead of listening, so the plain address then resumes on that turn
  await page.goto(base + '?screen=turn&lang=te');
  await page.locator('.bigname').waitFor({ timeout: 15000 });
  await ctx.setOffline(true);
  await page.goto(base + '?lang=te');
  await page.locator('.bigname').waitFor({ timeout: 15000 });
  const banner = page.locator('.banner[data-ears]');
  await banner.waitFor({ timeout: 10000 });
  check(await banner.getAttribute('data-ears') === 'pack', `offline banner: ears=${await banner.getAttribute('data-ears')} "${(await banner.textContent()).trim()}"`);
  // hands-free may already be recording; otherwise tap the mic. The clip plays once the recorder runs.
  const recording = () => page.evaluate(() => !!window.__recAt);
  for (let i = 0; i < 30 && !(await recording()); i++) await page.waitForTimeout(100);
  if (!(await recording())) await page.locator('.talk').first().click();
  for (let i = 0; i < 50 && !(await recording()); i++) await page.waitForTimeout(100);
  const micState = await page.evaluate(() => document.querySelector('.dock')?.getAttribute('data-mic-state'));
  if (!(await recording())) await page.screenshot({ path: join(out, 'offlinepack-nomic.png') });
  if (!check(await recording(), `the mic records on the pack path (mic ${micState})`)) throw new Error('no recording');
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__say());
  const t1 = Date.now();
  const heard = await page.locator('[data-testid="heard"]').waitFor({ timeout: 60000 }).then(async () => (await page.locator('[data-testid="heard"]').textContent()).trim(), () => '');
  const rb = await page.locator('.readback').waitFor({ timeout: 15000 }).then(async () => (await page.locator('.readback').textContent()).trim(), () => '');
  check(!!heard, `heard offline in ${((Date.now() - t1) / 1000).toFixed(1)} s: ${heard}`);
  check(rb.includes(expect), `read-back shows ${expect}: "${rb.slice(0, 120)}"`);
  check(sent.length === 0, `no speech or outside request while offline (${sent.slice(0, 3).join(' ')})`);
  await page.screenshot({ path: join(out, 'offlinepack-turn.png') });
  check(errs.length === 0, `no page errors ${errs.slice(0, 3).join(' | ')}`);
} catch (e) {
  check(false, 'run: ' + (e?.message ?? e));
} finally {
  await browser?.close().catch(() => {});
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
