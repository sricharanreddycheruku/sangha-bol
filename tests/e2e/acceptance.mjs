// Fresh-clone acceptance: copy the files git would ship (tracked plus new, not ignored) into an empty temp
// folder with no .env, run `npm ci && npm run build`, start the server with no keys, and play the sample
// meeting to the end headless. Checks that /api/caps says speech is off while the app still works.
//   PLAYWRIGHT_CORE=... CHROME=... node tests/e2e/acceptance.mjs
// Env: PORT (default 8092), KEEP=1 keeps the temp folder, OUT for the screenshot.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const port = process.env.PORT || '8092';
const base = `http://127.0.0.1:${port}/`;
const out = process.env.OUT || tmpdir();
const dir = mkdtempSync(join(tmpdir(), 'sangha-fresh-'));
let failed = 0, server, browser;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };
const sh = (cmd, args) => execFileSync(cmd, args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, CI: '1' } });

try {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: repo, encoding: 'utf8' }).split('\0').filter(Boolean);
  let copied = 0;
  for (const f of files) {
    if (!existsSync(join(repo, f))) continue; // deleted in the working tree
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    copyFileSync(join(repo, f), join(dir, f)); copied++;
  }
  check(copied > 0 && !existsSync(join(dir, '.env')) && !existsSync(join(dir, 'node_modules')), `fresh copy: ${copied} files, no .env, no node_modules`);

  let t = Date.now();
  sh('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error']);
  check(true, `npm ci (${Math.round((Date.now() - t) / 1000)} s)`);
  t = Date.now();
  sh('npm', ['run', 'build', '--silent']);
  check(existsSync(join(dir, 'dist', 'index.html')), `npm run build (${Math.round((Date.now() - t) / 1000)} s)`);

  const env = { ...process.env, PORT: port, NO_ENV_FILE: '1', SYNC_DIR: join(dir, 'data') };
  for (const k of ['SARVAM_API_KEY', 'GEMINI_API_KEY']) delete env[k];
  server = spawn(process.execPath, ['server.mjs'], { cwd: dir, env, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = await fetch(base + 'healthz').then((r) => r.ok, () => false); if (!up) await new Promise((r) => setTimeout(r, 100)); }
  check(up, 'server starts with no keys and no .env');
  const caps = await fetch(base + 'api/caps').then((r) => r.json(), () => null);
  check(caps?.sarvam === false && !caps?.parse, `/api/caps reports speech off (${JSON.stringify(caps)})`);

  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--mute-audio'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + '?play&lang=en');
  const done = await page.locator('.demobar.done').waitFor({ timeout: 180000 }).then(() => true, () => false);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'acceptance.png') });
  const body = await page.locator('body').innerText();
  check(done, 'sample meeting plays to the end without speech keys');
  check(/Records/.test(body) && /4,850/.test(body), 'Records shows cash to withdraw Rs 4,850');
  check(errs.length === 0, `no page errors (${errs.join('; ') || 'none'})`);
} catch (e) {
  check(false, 'run: ' + e.message);
} finally {
  await browser?.close().catch(() => {});
  if (server && server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; }
  if (!process.env.KEEP) rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} check(s) failed.` : 'All acceptance checks passed.');
process.exit(failed ? 1 : 0);
