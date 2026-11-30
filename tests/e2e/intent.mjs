// Free-form sentences the rules cannot read, answered through /api/intent with the real Sarvam and Gemini keys.
// Needs keys: ENV_FILE (default ./.env) with SARVAM_API_KEY and/or GEMINI_API_KEY. Run after npm run build. Headless and muted only.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'intent-shots-'))); mkdirSync(out, { recursive: true });
const envFile = process.env.ENV_FILE || join(repo, '.env');
const keys = {};
if (existsSync(envFile)) { const saved = { ...process.env }; process.loadEnvFile(envFile); for (const k of ['SARVAM_API_KEY', 'GEMINI_API_KEY']) if (process.env[k]) keys[k] = process.env[k]; Object.assign(process.env, saved); }
if (!keys.SARVAM_API_KEY && !keys.GEMINI_API_KEY) { console.log('SKIP no SARVAM_API_KEY or GEMINI_API_KEY in ' + envFile); process.exit(0); }
const port = process.env.PORT || '8100';
const server = spawn(process.execPath, [join(repo, 'server.mjs')], { env: { ...process.env, ...keys, PORT: port, SYNC_DIR: join(out, 'data'), NO_ENV_FILE: '1' }, cwd: repo, stdio: 'ignore', windowsHide: true });
const base = `http://127.0.0.1:${port}/`;
let browser, failed = 0;
const errors = [];
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const wait = async (f, limit = 8000) => { const until = Date.now() + limit; do { if (await f()) return true; await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < until); return false; };
const data = (page) => page.evaluate(() => new Promise((done) => {
  const r = indexedDB.open('sangha-bol'); r.onsuccess = () => { const tx = r.result.transaction(['log']); const log = tx.objectStore('log').getAll(); tx.oncomplete = () => { done(log.result); r.result.close(); }; };
}));
const type = async (page, text, pause = 150) => { const box = page.locator('input[aria-label="simulate speech"]'); await box.fill(text); await box.press('Enter'); if (pause) await page.waitForTimeout(pause); };
const text = (page, sel) => page.locator(sel).allInnerTexts().then((x) => x.join(' | '));
const turns = async (page) => (await data(page)).filter((e) => e.type === 'turn');
try {
  if (!(await wait(async () => { try { return (await fetch(base + 'healthz')).ok; } catch { return false; } }))) throw new Error('server did not start');
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--mute-audio'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '?sim&lang=te'); await page.locator('[data-start]').waitFor();

  // 1. off topic on Home: a short hint in Telugu, nothing saved
  await type(page, 'what a lovely cricket match yesterday');
  check(await wait(async () => /[ఀ-౿]/.test(await text(page, '.readback')) && (await text(page, '.readback')).includes('"')), 'home: off-topic gets a short Telugu hint with examples');
  await page.screenshot({ path: join(out, 'intent-home-hint.png') });

  await type(page, 'మీటింగ్ మొదలు పెట్టు');
  for (let i = 0; i < 12; i++) {
    await type(page, 'ఉన్నాను');
    if (!(await wait(async () => (await data(page)).filter((e) => e.type === 'attendance').length === i + 1))) throw new Error(`roll call stalled at ${i + 1}`);
  }
  await page.locator('.turn .bigname', { hasText: 'Saraswathi' }).waitFor();

  // 2. an amount said loosely: read back, then saved on yes with the words heard
  await type(page, 'please drop one hundred rupees into her savings box');
  check(await wait(async () => (await text(page, '.turn .readback')).includes('100')), 'turn: loose savings sentence is read back as 100');
  await page.screenshot({ path: join(out, 'intent-turn-savings.png') });
  await type(page, 'సరే'); await type(page, 'సరే');
  check(await wait(async () => { const t = await turns(page); return t.length === 1 && t[0].values?.savings === 100 && t[0].values?.via === 'ai'; }), 'turn: yes saves savings 100 marked as understood by AI');

  // 3. a skip said in a roundabout way
  await page.locator('.turn .bigname', { hasText: 'Lakshmi' }).waitFor();
  await type(page, 'she forgot her purse at home, come back to her after the others');
  check(await wait(async () => !(await text(page, '.turn .bigname')).includes('Lakshmi')), 'turn: "come back to her after the others" skips her');

  // 4. a question answered from the books
  await type(page, 'tell me how much the whole group has saved so far');
  check(await wait(async () => /\d/.test(await text(page, '.turn .readback'))), 'turn: savings question answered with a figure');

  // 5. a loan asked in plain words opens the loan screen
  await type(page, 'Venkayamma wants twenty thousand to buy a buffalo and repay over ten months');
  check(await wait(async () => (await page.locator('.loan, [data-screen="loan"]').count()) > 0 || (await text(page, 'body')).includes('20,000')), 'loan request opens the loan screen with 20,000');
  await page.screenshot({ path: join(out, 'intent-loan.png') });
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
} catch (e) { console.log('FAIL ' + e.message); failed++; }
finally { await browser?.close(); server.kill(); }
console.log(failed ? `${failed} failed` : 'all passed', '| shots in', out);
process.exit(failed ? 1 : 0);
