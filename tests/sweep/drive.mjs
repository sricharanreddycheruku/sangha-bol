// Secretary sweep: types every phrase in phrases.json into the real app, step by step like a meeting.
// Not part of `npx vitest run`. Run after a build:  DIST=<built folder> node tests/sweep/drive.mjs
// Env: PLAYWRIGHT_CORE, CHROME, DIST as in tests/e2e/firstvisit.mjs; ONLY=<text> runs matching scenarios.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const pwPath = process.env.PLAYWRIGHT_CORE || '/home/sricharan_eddy/sangha-bol-buildtest/node_modules/playwright-core';
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const dist = resolve(process.env.DIST || join(repo, 'dist'));
const { chromium } = createRequire(import.meta.url)(pwPath);
const { prefixes, scenarios } = JSON.parse(readFileSync(join(repo, 'tests/sweep/phrases.json'), 'utf8'));

const freePort = () => new Promise((res, rej) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});
const port = await freePort();
const dir = mkdtempSync(join(tmpdir(), 'sangha-sweep-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs']) copyFileSync(join(repo, f), join(dir, f));
symlinkSync(dist, join(dir, 'dist'));
const env = { ...process.env, PORT: String(port) };
delete env.SARVAM_API_KEY;
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));

const screen = (page) => page.locator('body').innerText().then((t) => t.replace(/\s*\n\s*/g, ' | '));

async function run(page, step) {
  if (step.click) {
    await page.locator('button', { hasText: new RegExp(step.click) }).first().click({ timeout: 3000 });
  } else {
    const box = page.locator('input[aria-label="simulate speech"]');
    if (!(await box.isVisible())) await page.locator('button', { hasText: '⌨' }).first().click({ timeout: 3000 });
    await box.fill(step.say);
    await box.press('Enter');
  }
  await page.waitForTimeout(300);
}

let pass = 0, fail = 0;
const browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
try {
  for (const sc of scenarios) {
    if (process.env.ONLY && !sc.name.includes(process.env.ONLY)) continue;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(`http://127.0.0.1:${port}/${sc.url || '?lang=' + sc.lang}`);
    await page.waitForTimeout(700);
    try {
      for (const s of sc.pre ? prefixes[sc.pre] : []) { await run(page, s); await page.waitForTimeout(400); }
    } catch (e) {
      console.log(`FAIL [${sc.name}] setup steps: ${e.message.split('\n')[0]}`);
      fail += sc.steps.filter((s) => s.say).length;
      await ctx.close();
      continue;
    }
    for (const st of sc.steps) {
      let text = '', ok = false, why = '';
      try {
        await run(page, st);
        if (!st.say) continue;
        for (let i = 0; i < 10 && !ok; i++) {
          text = await screen(page);
          const miss = (st.expect || []).filter((x) => !new RegExp(x).test(text));
          const bad = (st.not || []).filter((x) => new RegExp(x).test(text));
          ok = !miss.length && !bad.length;
          why = [...miss.map((x) => 'missing ' + x), ...bad.map((x) => 'has ' + x)].join(', ');
          if (!ok) await page.waitForTimeout(300);
        }
      } catch (e) { why = e.message.split('\n')[0]; }
      if (!st.say) { if (why) console.log(`FAIL [${sc.name}] click ${st.click}: ${why}`); continue; }
      if (ok) pass++;
      else { fail++; console.log(`FAIL [${sc.name}] "${st.say}": ${why}\n     screen: ${text.slice(text.indexOf('Step'), text.indexOf('Step') + 420)}`); }
    }
    if (errs.length) console.log(`PAGE ERRORS [${sc.name}]: ${errs.join('; ')}`);
    await ctx.close();
  }
} finally {
  await browser.close().catch(() => {});
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`Sweep: ${pass} passed, ${fail} failed of ${pass + fail} phrases`);
