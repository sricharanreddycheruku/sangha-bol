// Checks microphone UI events with a fake recogniser, not real audio or recognition accuracy.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'mic-shots-'))); mkdirSync(out, { recursive: true });
const port = process.env.PORT || '8090', base = `http://127.0.0.1:${port}/`;
const env = { ...process.env, PORT: port }; delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1"; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(repo, 'server.mjs')], { env, cwd: repo, stdio: 'ignore', windowsHide: true });
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
// the app CSP blocks page.waitForFunction (it needs eval), so poll with evaluate instead
const until = async (page, fn, arg, timeout = 5000) => {
  for (const end = Date.now() + timeout; Date.now() < end; await page.waitForTimeout(50)) if (await page.evaluate(fn, arg)) return;
  throw new Error('timed out waiting for ' + fn.toString());
};
// the recogniser starts after the open tone, so wait for the new one
const listenOn = async (page) => {
  // roll call opens the mic by itself; a tap then would end that take instead of opening one
  await page.waitForTimeout(300);
  if (await page.locator('.dock[data-mic-state="listening"]').count() && await page.evaluate(() => !!window.testRecognizer)) return;
  await page.evaluate(() => { window.testRecognizer = undefined; });
  await page.locator('.talk').click(); await page.locator('.dock[data-mic-state="listening"]').waitFor();
  await until(page, () => !!window.testRecognizer);
};
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(base + 'healthz')).ok) break; } catch {} if (i === 59) throw new Error('server did not start'); await new Promise((r) => setTimeout(r, 100)); }
  browser = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--mute-audio'] });
  for (const lang of ['te', 'hi', 'en']) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      window.testAborts = 0;
      class Recognition { start() { window.testRecognizer = this; } stop() {} abort() { window.testAborts++; this.onend?.(); } }
      window.webkitSpeechRecognition = Recognition;
      window.testSpoken = [];
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => ['te', 'hi', 'en'].map((lang) => ({ lang: lang + '-IN', name: lang, voiceURI: lang })), addEventListener() {}, cancel() {}, speaking: false, pending: false, speak(u) { window.testSpoken.push(u.text); queueMicrotask(() => { u.onstart?.(); u.onend?.(); }); } } });
    });
    const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    const type = async (text) => { const box = page.locator('input[aria-label="simulate speech"]'); await box.fill(text); await box.press('Enter'); await page.waitForTimeout(150); };
    const listen = () => listenOn(page);
    const states = async (screen) => {
      await listen();
      // a few words, then quiet: the take ends and the words are still being turned into text
      await page.evaluate(() => window.testRecognizer.onresult({ results: [Object.assign([{ transcript: 'mm' }], { isFinal: false })] }));
      await page.locator('.dock[data-mic-state="sending"]').waitFor();
      check(!!await page.locator('.dhint').innerText(), `${lang} ${screen}: Listening then Sending is visible`);
      await page.screenshot({ path: join(out, `${lang}-${screen}-sending.png`) });
      if (screen === 'rollcall') {
        await page.locator('.dock[data-mic-state="missed"]').waitFor({ timeout: 8000 });
        check(true, `${lang} rollcall: a missing native end event recovers to the missed state`);
      } else await page.evaluate(() => window.testRecognizer.onend());
      await page.locator('.dock[data-mic-state="missed"]').waitFor();
      check(await page.locator('.talk').getAttribute('aria-label') === ({ te: 'వినపడలేదు. 🎤 నొక్కి, దగ్గరగా చెప్పండి', hi: 'सुनाई नहीं दिया। 🎤 दबाकर पास से बोलें', en: "Didn't hear. Tap 🎤 and speak closer" })[lang], `${lang} ${screen}: missed take says it did not hear`);
      await page.screenshot({ path: join(out, `${lang}-${screen}-missed.png`) });
      await listen();
      await page.evaluate(() => window.testRecognizer.onend());
    };
    try {
      await page.goto(base + '?dev&lang=' + lang); await page.locator('[data-start]').waitFor();
      await type('start meeting'); await page.locator('.bigname').waitFor(); await page.waitForTimeout(800); await states('rollcall');
      await type('all present'); await type('next'); await page.locator('.turn').waitFor(); await states('turn');
      await listen();
      const beforeTyping = await page.evaluate(() => window.testAborts);
      await type('savings 300'); await page.locator('.readback', { hasText: /300/ }).first().waitFor();
      check(await page.evaluate(() => window.testAborts) === beforeTyping + 1, `${lang}: typing releases the actual open recogniser`);
      await listen();
      await page.evaluate(() => window.testRecognizer.onresult({ results: [Object.assign([{ transcript: 'yes' }], { isFinal: true })] }));
      await type('no');
      check(await page.locator('.readback').count() === 0, `${lang}: cancelling by typing ignores the aborted take's final yes`);
      check(await page.locator('.heard').count() === 0, `${lang}: rejecting the draft clears its old heard words`);
      await page.locator('.dock button.primary').click(); await page.locator('.readback').first().waitFor();
      await page.locator('.dock button.no').click();
      await page.screenshot({ path: join(out, `${lang}-typed-takeover.png`) });
      const heard = async (text) => {
        await until(page, () => !!window.testRecognizer);
        await page.evaluate((text) => {
          const r = window.testRecognizer; window.testRecognizer = undefined;
          r.onresult({ results: [Object.assign([{ transcript: text }], { isFinal: true })] }); r.onend();
        }, text);
      };
      const yes = ({ te: 'సరే', hi: 'हाँ', en: 'yes' })[lang];
      // a bare yes first offers "all as due"; a second yes makes that draft and reads it back
      await listen(); await heard(yes);
      await page.locator('.dock[data-mic-state="listening"]').waitFor(); await page.waitForTimeout(900); await heard(yes);
      await page.locator('.readback').first().waitFor(); await page.locator('.dock[data-mic-state="listening"]').waitFor();
      // a yes within ECHO_MS (800 ms) of the read-back is treated as the app's own voice, so answer like a person
      await page.waitForTimeout(900);
      const spokenBeforeSave = await page.evaluate(() => window.testSpoken.length), began = Date.now();
      await heard(yes);
      await page.locator('.turn .bigname', { hasText: 'Lakshmi' }).waitFor();
      await page.locator('.dock[data-mic-state="listening"]').waitFor();
      const elapsed = Date.now() - began;
      const afterSave = await page.evaluate((n) => window.testSpoken.slice(n), spokenBeforeSave);
      check(afterSave.length <= 1 && afterSave.every((t) => t.startsWith('Lakshmi')), `${lang}: next member listens after only her name is said (${elapsed} ms, fake events) ${JSON.stringify(afterSave)}`);
      await page.waitForTimeout(900);
      await heard(({ te: 'పొదుపు రెండు వందలు', hi: 'बचत दो सौ', en: 'savings 200' })[lang]);
      await page.locator('.readback', { hasText: /200/ }).first().waitFor();
      await page.locator('.dock[data-mic-state="listening"]').waitFor(); await page.waitForTimeout(900); await heard(yes);
      await page.locator('.turn .bigname', { hasText: 'Padma' }).waitFor();
      const saved = await page.evaluate(() => new Promise((done) => { const r = indexedDB.open('sangha-bol'); r.onsuccess = () => { const q = r.result.transaction('log').objectStore('log').getAll(); q.onsuccess = () => { done(q.result.filter((e) => e.type === 'turn')); r.result.close(); }; }; }));
      check(saved.length === 2 && saved[0].member === 'm1' && saved[1].member === 'm2' && saved[1].values.savings === 200, `${lang}: immediate next words save only to the next member`);
      check(saved[0].mode === 'voice' && !saved[0].values.flags.includes('typed'), `${lang}: a rejected keypad draft never labels the later voice payment as keypad`);
      await page.screenshot({ path: join(out, `${lang}-handoff.png`) });
      await page.locator('.stepper button').nth(2).click(); await states('loan');
      check(errors.length === 0, `${lang}: no page errors`);
    } catch (e) { check(false, `${lang}: ${e.message}; page errors: ${errors.join('; ')}`); await page.screenshot({ path: join(out, `${lang}-failure.png`) }); }
    await ctx.close();
  }
  for (const failure of ['context', 'recorder', 'stop', 'no-stop', 'device-error']) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    await ctx.addInitScript((failure) => {
      window.testReleasedTracks = 0; window.testClosedContexts = 0;
      localStorage.setItem('sangha-voice-en', 'browser:en');
      class Recognition { start() { window.testRecognizer = this; } stop() {} abort() {} }
      window.webkitSpeechRecognition = Recognition;
      window.AudioContext = class {
        constructor() { this.started = Date.now(); if (failure === 'context') throw new Error('test audio context failure'); }
        resume() { return Promise.resolve(); }
        close() { window.testClosedContexts++; return Promise.resolve(); }
        createAnalyser() { const started = this.started; return { fftSize: 1024, getFloatTimeDomainData(data) { data.fill(Date.now() - started < 800 ? 0.12 : 0.005); } }; }
        createMediaStreamSource() { return { connect() {} }; }
      };
      window.MediaRecorder = class {
        static isTypeSupported() { return true; }
        constructor() { if (failure === 'recorder') throw new Error('test recorder failure'); this.state = 'inactive'; this.mimeType = 'audio/webm'; }
        start() { this.state = 'recording'; if (failure === 'device-error') setTimeout(() => this.onerror?.(), 400); }
        stop() { if (failure === 'stop') throw new Error('test stop failure'); this.state = 'inactive'; if (failure !== 'no-stop') this.onstop?.(); }
      };
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => ({ getTracks: () => [{ stop() { window.testReleasedTracks++; } }] }) });
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ lang: 'en-IN', name: 'en', voiceURI: 'en' }], addEventListener() {}, cancel() {}, speaking: false, pending: false, speak(u) { queueMicrotask(() => { u.onstart?.(); u.onend?.(); }); } } });
    }, failure);
    const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/caps', (route) => route.fulfill({ contentType: 'application/json', body: '{"sarvam":true,"voices":[],"parse":false}' }));
    try {
      const caps = page.waitForResponse((r) => r.url().endsWith('/api/caps'));
      await page.goto(base + '?dev&lang=en'); await page.locator('[data-start]').waitFor(); await caps;
      await page.getByRole('button', { name: /Settings/ }).first().click();
      await page.getByRole('checkbox', { name: /Hands-free/ }).uncheck();
      const input = page.locator('input[aria-label="simulate speech"]'); await input.fill('start meeting'); await input.press('Enter'); await page.locator('.bigname').waitFor();
      // the recorder path has no browser recogniser unless setup falls back to one
      await page.locator('.talk').click(); await page.locator('.dock[data-mic-state="listening"]').waitFor();
      if (failure === 'context' || failure === 'recorder') await until(page, () => !!window.testRecognizer);
      if (failure === 'context' || failure === 'recorder') check(await page.evaluate(() => !!window.testRecognizer), `${failure}: recorder setup failure falls back to a usable browser recogniser`);
      else {
        if (failure === 'no-stop') await page.locator('.dock[data-mic-state="sending"]').waitFor({ timeout: 5000 });
        await page.locator('.dock[data-mic-state="missed"]').waitFor({ timeout: 10000 });
        check(await page.locator('.talk').getAttribute('aria-label') === "Didn't hear. Tap 🎤 and speak closer", `${failure}: a broken capture returns to the missed state`);
      }
      if (failure !== 'context') check(await page.evaluate(() => window.testReleasedTracks === 1 && window.testClosedContexts === 1), `${failure}: failed capture releases its stream and audio context once`);
      check(errors.length === 0, `${failure}: recorder failure produces no page error`);
      await page.screenshot({ path: join(out, `recorder-${failure}-recovery.png`), fullPage: true });
    } catch (e) { check(false, `${failure}: setup recovery: ${e.message}`); await page.screenshot({ path: join(out, `recorder-${failure}-failure.png`), fullPage: true }); }
    await ctx.close();
  }
  const playbackContext = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
  await playbackContext.addInitScript(() => {
    window.testAudioCreated = 0; window.testAudioPlayed = 0; window.testAudioPaused = 0;
    window.Audio = class {
      constructor(src) { this.src = src; window.testAudioCreated++; }
      play() { window.testAudioPlayed++; return Promise.resolve(); }
      pause() { window.testAudioPaused++; }
    };
  });
  const playbackPage = await playbackContext.newPage(), playbackErrors = [], heldAudio = []; let holdAudio = true;
  playbackPage.on('pageerror', (e) => playbackErrors.push(e.message));
  await playbackPage.route('**/api/caps', (route) => route.fulfill({ contentType: 'application/json', body: '{"sarvam":true,"voices":["priya"],"parse":false}' }));
  await playbackPage.route('**/api/tts', (route) => {
    if (holdAudio) { heldAudio.push(route); return; }
    return route.fulfill({ contentType: 'audio/wav', body: Buffer.from('test audio') });
  });
  try {
    const caps = playbackPage.waitForResponse((r) => r.url().endsWith('/api/caps'));
    await playbackPage.goto(base + '?dev&lang=en'); await playbackPage.locator('[data-start]').waitFor(); await caps;
    const input = playbackPage.locator('input[aria-label="simulate speech"]'); await input.fill('start meeting'); await input.press('Enter');
    await playbackPage.getByRole('button', { name: 'Stop', exact: true }).first().click();
    check(heldAudio.length > 0, 'playback: the read-back request was still pending when Stop was pressed');
    holdAudio = false;
    for (const route of heldAudio) await route.fulfill({ contentType: 'audio/wav', body: Buffer.from('test audio') });
    await playbackPage.waitForTimeout(250);
    check(await playbackPage.evaluate(() => window.testAudioCreated === 0 && window.testAudioPlayed === 0), 'playback: a stopped read-back stays silent when the delayed request finishes');
    await playbackPage.screenshot({ path: join(out, 'readback-cancelled-360.png'), fullPage: true });
    await playbackPage.getByRole('button', { name: /Repeat/ }).click();
    await until(playbackPage, () => window.testAudioPlayed === 1);
    await playbackPage.getByRole('button', { name: 'Stop', exact: true }).first().click();
    check(await playbackPage.evaluate(() => window.testAudioPaused === 1), 'playback: the next read-back still works and Stop pauses its audio');
    check(playbackErrors.length === 0, 'playback: delayed audio cancellation produces no page error');
  } catch (e) { check(false, `playback: ${e.message}`); await playbackPage.screenshot({ path: join(out, 'readback-cancel-failure.png'), fullPage: true }); }
  await playbackContext.close();
} finally { await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; } }
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Fake browser recognition events only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
