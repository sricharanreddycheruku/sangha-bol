// What a judge sees first: the sample meeting plays by itself and ends with its totals.
// Not part of `npx vitest run`. Runs against a server that is already up:
//   PORT=8080 node server.mjs   (or docker compose up)   then   node tests/e2e/judge-check.mjs
// Env: BASE (default http://127.0.0.1:$PORT/, PORT default 8080), PLAYWRIGHT_CORE (path to a
// playwright-core install), CHROME (Chromium binary; left out, playwright-core uses its own download),
// OUT (folder for the screenshot, default the temp folder).
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = process.env.BASE || `http://127.0.0.1:${process.env.PORT || 8080}/`;
const pwPath = process.env.PLAYWRIGHT_CORE || '/home/sricharan_eddy/sangha-bol-buildtest/node_modules/playwright-core';
const out = process.env.OUT || tmpdir();
const { chromium } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };

let browser;
try {
  const health = await fetch(base + 'healthz').then((r) => r.ok, () => false);
  check(health, `server answers ${base}healthz`);
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--headless', '--mute-audio'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + '?play&lang=en');
  const done = await page.locator('.demobar.done').waitFor({ timeout: 180000 }).then(() => true, () => false);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'judge-check.png') });
  const body = await page.locator('body').innerText();
  check(done, 'sample meeting finished by itself');
  check(/Records/.test(body) && /4,850/.test(body), 'Records shows the meeting totals (cash to withdraw Rs 4,850)');
  check(errs.length === 0, `no page errors (${errs.join('; ') || 'none'})`);
} catch (e) {
  check(false, 'run: ' + e.message);
} finally {
  await browser?.close().catch(() => {});
}
console.log(failed ? `${failed} check(s) failed. Screenshot in ${out}` : `All checks passed. Screenshot in ${out}`);
process.exit(failed ? 1 : 0);
