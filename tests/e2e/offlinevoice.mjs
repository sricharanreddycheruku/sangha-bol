// Browser check of the offline read-back voice. Not part of `npx vitest run`.
// Run after `npm run build`:  node tests/e2e/offlinevoice.mjs [lang]   (te by default; REAL=1 is the only mode: the voice downloads from huggingface.co)
// Steps: Settings > download the read-back voice (progress, then ready); the phone has no voice of its own
// (speechSynthesis.getVoices() is empty) and goes offline; a member's turn is typed; the read-back is made on the phone
// by the offline voice and played to the end, the next step comes, and no request leaves the page.
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT as in offlinepack.mjs.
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
// per language: download size in MB, what is typed for the turn, the words the voice must get, and "yes"
const LANGS = {
  te: { mb: 82, turn: 'పొదుపు రెండు వేల ఐదు వందలు', said: 'రెండు వేల ఐదు వందలు', yes: 'అవును' },
  ta: { mb: 96, turn: 'சேமிப்பு 2500', said: '2,500', yes: 'ஆம்' },
};
const lang = process.argv[2] || 'te';
const L = LANGS[lang];
if (!L) throw new Error('no e2e words for ' + lang);

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; return ok; };
const freePort = () => new Promise((res, rej) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});
const port = Number(process.env.PORT) || await freePort();
const dir = mkdtempSync(join(tmpdir(), 'sangha-voice-'));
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
    args: ['--headless', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (process.env.DEBUG) console.log('  [page]', m.type(), m.text()); if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED/.test(m.text())) errs.push('console: ' + m.text()); });
  // a phone with no voice of its own; note what goes to the voice worker, what the page plays and what the phone voice is asked
  await ctx.addInitScript(() => {
    window.__toVoice = []; window.__played = []; window.__ended = 0; window.__phone = 0;
    const s = window.speechSynthesis;
    if (s) { s.getVoices = () => []; const speak = s.speak.bind(s); s.speak = (u) => { window.__phone++; return speak(u); }; }
    const W = window.Worker;
    window.Worker = class extends W {
      constructor(url, ...a) { super(url, ...a); this.say = /sayWorker/.test(String(url)); }
      postMessage(m, ...r) { if (this.say && m?.text) window.__toVoice.push(m.text); return super.postMessage(m, ...r); }
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.__played.push(this.src);
      this.addEventListener('ended', () => window.__ended++, { once: true });
      return play.call(this);
    };
  });
  await page.goto(base + '?lang=' + lang);
  await page.evaluate(() => navigator.serviceWorker?.ready);
  await page.getByRole('button', { name: /సెట్టింగ్స్|Settings|அமைப்புகள்/ }).first().click();
  const get = page.locator('[data-voice="get"]');
  await get.waitFor({ timeout: 15000 });
  check(new RegExp(String(L.mb)).test(await get.textContent()), `download button shows the size: "${await get.textContent()}"`);
  const t0 = Date.now();
  await get.click();
  const sawProgress = await page.locator('[data-voice="loading"]').waitFor({ timeout: 10000 }).then(() => true, () => false);
  await page.locator('[data-voice="ready"]').waitFor({ timeout: 600000 });
  check(sawProgress, `progress shown while downloading; ready after ${((Date.now() - t0) / 1000).toFixed(1)} s from real Hugging Face`);
  await page.screenshot({ path: join(out, `offlinevoice-settings-${lang}.png`), fullPage: true });

  // ?screen= seeds the sample meeting on a member's turn, ?sim shows the typed box; then the phone goes offline
  await page.goto(base + '?sim&screen=turn&lang=' + lang);
  await page.locator('.bigname').waitFor({ timeout: 15000 });
  const first = (await page.locator('.bigname').textContent()).trim();
  await ctx.setOffline(true);
  const sent = [];
  // blob: and data: addresses are the page's own memory, not requests
  page.on('request', (r) => { const u = r.url(); if (!/^(blob|data):/.test(u) && (!u.startsWith(base) || /\/api\//.test(u))) sent.push(u); });
  await page.waitForTimeout(500);
  const box = page.locator('form.sim input');
  await box.fill(L.turn);
  await box.press('Enter');
  await page.locator('.readback').waitFor({ timeout: 15000 });
  const rb = (await page.locator('.readback').textContent()).trim();
  check(rb.includes('2,500'), `read-back shows 2,500: "${rb.slice(0, 100)}"`);
  const t1 = Date.now();
  await page.waitForFunction(() => window.__ended > 0 && window.__played.every((u) => u.startsWith('blob:')), null, { timeout: 60000 }).catch(() => {});
  const v = await page.evaluate(() => ({ to: window.__toVoice, played: window.__played, ended: window.__ended, phone: window.__phone }));
  check(v.to.length > 0 && v.to.join(' ').includes(L.said), `read-back sent to the offline voice as words: "${v.to.join(' ').slice(0, 100)}"`);
  check(v.played.length > 0 && v.played.every((u) => u.startsWith('blob:')), `played ${v.played.length} piece(s) made on the phone, ended ${v.ended} in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
  check(v.phone === 0, `phone voice not used (${v.phone} utterance(s))`);
  await page.screenshot({ path: join(out, `offlinevoice-turn-${lang}.png`) });
  // the read-back has ended; "yes" saves and the next member's turn comes
  await box.fill(L.yes);
  await box.press('Enter');
  const next = await page.waitForFunction((n) => { const b = document.querySelector('.bigname'); return b && b.textContent.trim() !== n; }, first, { timeout: 30000 }).then(() => true, () => false);
  check(next, `after yes the next turn comes: ${first} -> ${(await page.locator('.bigname').textContent().catch(() => '')).trim()}`);
  check(sent.length === 0, `no outside or server request while offline (${sent.slice(0, 3).join(' ')})`);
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
