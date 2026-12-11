// Privacy check: on a keyless server, play the whole sample meeting and then run a typed turn, record every
// network request the browser makes (page, workers, websockets), and assert none leaves the app origin.
// Run after npm run build, with PLAYWRIGHT_CORE and CHROME set if needed. PORT default 8141. Headless and muted.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const port = process.env.PORT || '8141';
const dir = mkdtempSync(join(tmpdir(), 'privacy-data-'));
const env = { ...process.env, PORT: port, SYNC_DIR: dir, NO_ENV_FILE: '1' };
delete env.SARVAM_API_KEY; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(repo, 'server.mjs')], { env, cwd: repo, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;
const origin = new URL(base).origin;
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const seen = [];
const note = (via, url) => seen.push({ via, url });
const type = async (page, text) => { const box = page.locator('form.sim input'); await box.fill(text); await box.press('Enter'); await page.waitForTimeout(120); };

try {
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = await fetch(base + 'healthz').then((r) => r.ok, () => false); if (!up) await new Promise((r) => setTimeout(r, 100)); }
  check(up, 'server starts with no keys and no .env');
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--headless', '--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  ctx.on('request', (r) => note('request', r.url()));
  ctx.on('page', (p) => p.on('websocket', (w) => note('websocket', w.url())));
  ctx.on('serviceworker', (w) => note('worker', w.url()));
  const page = await ctx.newPage();
  page.on('websocket', (w) => note('websocket', w.url()));
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));

  await page.goto(base + '?play&lang=te');
  const done = await page.locator('.demobar.done').waitFor({ timeout: 240000 }).then(() => true, () => false);
  check(done, 'Telugu sample meeting plays to the end');
  const playCount = seen.length;

  await page.goto(base + '?sim&lang=en'); await page.locator('[data-start]').waitFor();
  await type(page, 'start meeting'); await type(page, 'present'); await type(page, 'savings 100');
  check(await page.locator('form.sim').count() > 0, 'typed turn went through the box');
  await page.waitForTimeout(1500);

  const outside = seen.filter((x) => /^(https?|wss?|ftp):/i.test(x.url) && new URL(x.url).origin.replace(/^ws/, 'http') !== origin);
  const apis = [...new Set(seen.filter((x) => x.url.startsWith(origin + '/api/')).map((x) => new URL(x.url).pathname))];
  console.log(`requests: ${seen.length} total (${playCount} during the sample meeting); hosts: ${[...new Set(seen.map((x) => { try { return new URL(x.url).protocol + '//' + new URL(x.url).host; } catch { return x.url.slice(0, 5); } }))].join(', ')}`);
  console.log('same-origin api paths: ' + (apis.join(', ') || 'none'));
  for (const x of outside) console.log('OUTSIDE ' + x.via + ' ' + x.url);
  check(outside.length === 0, `zero requests to hosts other than ${origin} (${outside.length} found)`);
  check(errs.length === 0, `no page errors (${errs.join('; ') || 'none'})`);
} catch (e) {
  check(false, 'run: ' + e.message);
} finally {
  await browser?.close().catch(() => {});
  if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; }
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} check(s) failed.` : 'All privacy checks passed.');
process.exit(failed ? 1 : 0);
