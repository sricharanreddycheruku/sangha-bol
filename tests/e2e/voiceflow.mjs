// Complete Telugu and English meetings with simulated words. This does not measure speech recognition.
// Run after npm run build, with PLAYWRIGHT_CORE and CHROME set if needed. Headless and muted only.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyBackup } from '../../sync.mjs';
const repo = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const out = resolve(process.env.OUT || mkdtempSync(join(tmpdir(), 'meeting-shots-'))); mkdirSync(out, { recursive: true });
const port = process.env.PORT || '8090';
const env = { ...process.env, PORT: port, SYNC_DIR: join(out, 'data') }; delete env.SARVAM_API_KEY; delete env.GEMINI_API_KEY;
const server = spawn(process.execPath, [join(repo, 'server.mjs')], { env, cwd: repo, stdio: 'ignore', windowsHide: true });
const base = `http://127.0.0.1:${port}/`;
let browser, failed = 0;
const check = (ok, text) => { console.log((ok ? 'PASS ' : 'FAIL ') + text); if (!ok) failed++; };
const wait = async (f, limit = 6000) => { const until = Date.now() + limit; do { if (await f()) return true; await new Promise((r) => setTimeout(r, 50)); } while (Date.now() < until); return false; };
const data = (page) => page.evaluate(() => new Promise((done) => {
  const r = indexedDB.open('sangha-bol'); r.onsuccess = () => { const tx = r.result.transaction(['log', 'kv']); const log = tx.objectStore('log').getAll(), group = tx.objectStore('kv').get('group'); tx.oncomplete = () => { done({ group: group.result, log: log.result }); r.result.close(); }; };
}));
const type = async (page, text, pause = 90) => { const box = page.locator('input[aria-label="simulate speech"]'); await box.fill(text); await box.press('Enter'); if (pause) await page.waitForTimeout(pause); };
const shot = (page, name) => page.screenshot({ path: join(out, name + '.png'), fullPage: true });
try {
  if (!(await wait(async () => { try { return (await fetch(base + 'healthz')).ok; } catch { return false; } }))) throw new Error('server did not start');
  browser = await chromium.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined), headless: true, args: ['--mute-audio'] });
  for (const lang of ['te', 'en']) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
    const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(base + '?sim&lang=' + lang); await page.locator('[data-start]').waitFor();
      const yes = lang === 'te' ? 'సరే' : 'yes';
      await type(page, lang === 'te' ? 'మీటింగ్ మొదలు పెట్టు' : 'start meeting');
      for (let i = 0; i < 12; i++) {
        await type(page, lang === 'te' ? 'ఉన్నాను' : 'present');
        if (!(await wait(async () => (await data(page)).log.filter((e) => e.type === 'attendance').length === i + 1))) throw new Error(`roll call stalled at ${i + 1}`);
      }
      await page.locator('.turn .bigname').waitFor(); await shot(page, lang + '-roll-complete');
      for (let i = 0; i < 12; i++) {
        // The next utterance arrives as soon as the preceding save advances the member.
        await type(page, yes); await type(page, yes, 0);
        if (!(await wait(async () => (await data(page)).log.filter((e) => e.type === 'turn').length === i + 1))) throw new Error(`turn stalled at ${i + 1}`);
        if (i < 11) await page.locator('.turn .bigname', { hasText: (await data(page)).group.members[i + 1].name }).waitFor();
        if (i === 0 || i === 5) await shot(page, `${lang}-turn-${i + 1}`);
      }
      await type(page, lang === 'te' ? 'తప్పు' : 'correct it');
      await page.locator('.turn .bigname', { hasText: 'Bhavani' }).waitFor();
      await type(page, lang === 'te' ? 'పొదుపు రెండు వందలు' : 'savings 200'); await type(page, yes);
      check(await wait(async () => (await data(page)).log.filter((e) => e.type === 'turn').length === 13), `${lang}: last member can be corrected after Loans has opened`);
      await type(page, lang === 'te' ? 'వెంకాయమ్మకు వెయ్యి అప్పు మేకల కోసం పది నెలలు' : 'Venkayamma loan 1000 for goats ten months');
      await type(page, lang === 'te' ? 'ఇవ్వండి' : 'give');
      const read = await page.locator('.readback[role="status"]').boundingBox(), dock = await page.locator('.dock').boundingBox();
      check(read && dock && read.y >= 0 && read.y + read.height <= dock.y, `${lang}: loan read-back is visible above the action dock`);
      await shot(page, lang + '-loan-confirm'); await type(page, yes);
      if (!(await wait(async () => (await data(page)).log.some((e) => e.type === 'loan' && e.values.decision === 'given')))) throw new Error('loan did not save');
      await type(page, lang === 'te' ? 'మీటింగ్ ముగింపు' : 'close meeting'); await shot(page, lang + '-close'); await type(page, yes);
      if (!(await wait(async () => (await data(page)).log.some((e) => e.type === 'close')))) throw new Error('meeting did not lock');
      const b = await data(page);
      const ts = b.log.filter((e) => e.type === 'turn');
      check(ts.length === 13 && new Set(ts.map((e) => e.member)).size === 12 && ts.filter((e) => e.corrects).length === 1
        && b.log.filter((e) => e.type === 'loan').length === 1 && verifyBackup(b), `${lang}: twelve member payments, one correction, one loan, lock and verified chain`);
      check(errors.length === 0, `${lang}: no page errors`); await shot(page, lang + '-records');

      // A fresh meeting checks a correction after automatic advancement, and immediate next-member words.
      await page.getByRole('button', { name: /Home|హోమ్/ }).first().click();
      await type(page, lang === 'te' ? 'మీటింగ్ మొదలు పెట్టు' : 'start meeting');
      await type(page, lang === 'te' ? 'అందరూ ఉన్నారు' : 'all present'); await type(page, lang === 'te' ? 'తర్వాతి' : 'next');
      await page.locator('.turn .bigname').waitFor();
      await type(page, yes); await type(page, yes, 0);
      await page.locator('.turn .bigname', { hasText: 'Lakshmi' }).waitFor();
      await type(page, lang === 'te' ? 'కాదు' : 'wrong');
      await page.locator('.turn .bigname', { hasText: 'Saraswathi' }).waitFor();
      await shot(page, lang + '-recent-correction');
      await type(page, lang === 'te' ? 'పొదుపు రెండు వందలు' : 'savings 200'); await type(page, yes, 0);
      await page.locator('.turn .bigname', { hasText: 'Lakshmi' }).waitFor();
      await type(page, lang === 'te' ? 'పొదుపు మూడు వందలు' : 'savings 300', 0); await type(page, yes);
      const corrected = await data(page), recent = corrected.log.filter((e) => e.type === 'turn').slice(-3);
      check(recent.length === 3 && recent[0].member === 'm1' && recent[0].values.savings === 100
        && recent[1].member === 'm1' && recent[1].values.savings === 200 && recent[1].corrects === recent[0].id
        && recent[2].member === 'm2' && recent[2].values.savings === 300, `${lang}: recent correction appends a new entry and next words reach the next member`);
      check(verifyBackup(corrected), `${lang}: original correction history and chain remain intact`);
      await shot(page, lang + '-next-member');
    } catch (e) { check(false, `${lang}: ${e.message}`); await shot(page, lang + '-failure'); }
    await ctx.close();
  }
} finally {
  await browser?.close(); if (server.exitCode === null) { const end = once(server, 'exit'); server.kill(); await end; }
}
console.log(`${failed ? failed + ' failed' : 'All checks passed'}. Simulated words only. Screenshots: ${out}`); process.exitCode = failed ? 1 : 0;
