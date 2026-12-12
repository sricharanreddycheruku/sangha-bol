// Browser check of a judge's first visit. Not part of `npx vitest run`.
// Run after `npm run build`:  node tests/e2e/firstvisit.mjs
// Env: PLAYWRIGHT_CORE (path to a playwright-core install), CHROME (Chromium binary),
// DIST (built app folder, default dist/), OUT (folder for screenshots, default the temp folder).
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

// server.mjs serves the dist folder next to it, so run a copy beside a link to the chosen build
const freePort = () => new Promise((res, rej) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});
const port = Number(process.env.PORT) || await freePort();
const dir = mkdtempSync(join(tmpdir(), 'sangha-e2e-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, f), join(dir, f));
symlinkSync(dist, join(dir, 'dist'));
const env = { ...process.env, PORT: String(port) };
delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1";
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;

let browser;
const fresh = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(e.message));
  return page;
};
const type = async (page, text) => {
  const box = page.locator('form.sim input');
  if (!(await box.isVisible())) {
    // on a phone the type button sits in the More menu, after the examples and before Wispr Flow
    const more = page.locator('.dock [data-more]:visible');
    if (await more.count() && (await more.getAttribute('aria-expanded')) !== 'true') await more.click();
    await page.locator('.dock .tbtn:visible:not(.flowb):not([data-more]):not(.stopbtn)').last().click();
  }
  await box.fill(text);
  await box.press('Enter');
  await page.waitForTimeout(300);
};

try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
    if (i > 50) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });

  // 1. the sample meeting plays by itself and ends on Records
  const play = await fresh();
  await play.goto(base + '?play&lang=en');
  const done = await play.locator('.demobar.done').waitFor({ timeout: 150000 }).then(() => true, () => false);
  await play.waitForTimeout(500);
  await play.screenshot({ path: join(out, 'firstvisit-play.png') });
  check(done, 'sample meeting finished (green done bar)');
  check(/4,850/.test(await play.locator('body').innerText()), 'Records shows cash to withdraw Rs 4,850');
  check(play.errs.length === 0, `no page errors during the sample (${play.errs.length})`);
  await play.context().close();

  // 2. a typed turn on the ordinary page ends in a read-back
  const own = await fresh();
  await own.goto(base + '?lang=en');
  await own.waitForTimeout(800);
  // the meeting opens on the Live screen; words are typed in its keyboard panel
  await own.locator('[data-start]').click();
  await own.locator('.live-screen').waitFor();
  if (!(await own.locator('.live-keyboard-panel').count())) await own.locator('.live-keyboard-toggle').click();
  const liveType = async (t) => { const box = own.locator('.live-keyboard-panel input'); await box.fill(t); await box.press('Enter'); await own.waitForTimeout(700); };
  await liveType('all present');
  await liveType('Saraswathi savings 100');
  const read = own.locator('.live-answer', { hasText: /100/ });
  const heard = await read.first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  const text = heard ? await read.first().innerText() : '';
  await own.screenshot({ path: join(out, 'firstvisit-turn.png') });
  check(heard, `typed turn read back the amounts ("${text.replace(/\s+/g, ' ').slice(0, 80)}")`);
  // 3. naming another member at the open read-back moves the sentence to her, with her own dues
  await liveType('Lakshmi savings 200');
  const moved = own.locator('.live-answer', { hasText: /Lakshmi.*200/ });
  check(await moved.first().waitFor({ timeout: 5000 }).then(() => true, () => false), 'another member named at the read-back gets her own dues');
  check(own.errs.length === 0, `no page errors on the typed turn (${own.errs.length})`);
} catch (e) {
  check(false, 'run: ' + e.message);
} finally {
  await browser?.close().catch(() => {});
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}

console.log(failed ? `${failed} check(s) failed. Screenshots in ${out}` : `All checks passed. Screenshots in ${out}`);
process.exit(failed ? 1 : 0);
