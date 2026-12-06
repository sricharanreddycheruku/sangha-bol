// Browser check of "any other business" at close: a tidy line from the AI that adds an amount not said is
// refused and the notes are kept as said; two typed notes are read back, a spoken yes adds them, and after the
// lock both lines are in the minutes and in the meeting CSV. Not part of `npx vitest run`. Run against a served build:
//   node tests/e2e/aob.mjs http://localhost:8080
// Env: PLAYWRIGHT_CORE, CHROME, OUT (screenshots). The AI is faked with routes, so no key or quota is used.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const baseArg = process.argv[2];
if (!baseArg) { console.log('usage: node tests/e2e/aob.mjs <baseUrl>'); process.exit(2); }
const base = baseArg.endsWith('/') ? baseArg : baseArg + '/';
const pwPath = process.env.PLAYWRIGHT_CORE || '/home/sricharan_eddy/sangha-bol-buildtest/node_modules/playwright-core';
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const out = process.env.OUT || join(tmpdir(), 'sangha-aob');
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, acceptDownloads: true });
await ctx.addInitScript(() => {
  window.__said = [];
  const ss = window.speechSynthesis;
  if (ss) { const orig = ss.speak.bind(ss); ss.speak = (u) => { window.__said.push(u.text); return orig(u); }; }
});
// the AI tidy step is on, but its first answer adds ₹500 that was never said; later answers fail
const asked = [];
await ctx.route('**/api/caps', (r) => r.fulfill({ json: { sarvam: false, voices: [], parse: 'gemini' } }));
await ctx.route(/\/api\/(parse|intent)$/, (r) => r.fulfill({ status: 503, json: { error: 'off' } }));
await ctx.route('**/api/notes', (r) => {
  asked.push(JSON.parse(r.request().postData() || '{}').text);
  return asked.length === 1 ? r.fulfill({ json: { lines: ['Lakshmi deposits 500 at the bank'] } }) : r.fulfill({ status: 503, json: { error: 'off' } });
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
const box = 'form.sim input';
const note = '[data-testid="aob"] input';
const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
const saidAll = () => page.evaluate(() => window.__said.join(' | '));
const draft = () => page.$$eval('[data-testid="aob"] .readback li', (x) => x.map((li) => li.textContent.trim()));
const shot = (n) => page.screenshot({ path: join(out, `${n}-en-360.png`), fullPage: true });
const readLog = () => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('sangha-bol');
  rq.onsuccess = () => { const g = rq.result.transaction('log').objectStore('log').getAll(); g.onsuccess = () => res(g.result); };
}));

await page.goto(base + '?sim&lang=en');
await page.waitForSelector(box); await page.waitForTimeout(800);
await say('start meeting');
for (let i = 0; i < 20 && !(await page.$('section.turn')); i++) await say(i ? 'yes' : 'all present');
for (let i = 0; i < 40 && !(await page.$('section.screen.two .totals')); i++) await say(i % 2 ? 'yes' : 'sare');
if (!(await page.$('[data-testid="aob"]'))) await say('close meeting');
check(!!(await page.$('[data-testid="aob"]')), 'on Close with the other business box');

// the AI line adds ₹500: refused, the notes stay as said
await page.fill(note, 'Lakshmi goes to the bank'); await page.press(note, 'Enter');
await page.waitForSelector('[data-testid="aob"] .readback li', { timeout: 5000 }).catch(() => {});
let d = await draft();
check(asked.length === 1 && d.length === 1 && d[0] === 'Lakshmi goes to the bank', `AI line with an unsaid 500 is refused, notes kept as said (${JSON.stringify(d)})`);
await say('no');
check((await draft()).length === 0 && !(await page.$('[data-testid="aob-notes"]')), 'a no drops the draft');

// two notes: read back, a spoken yes adds both
await page.evaluate(() => { window.__said = []; });
const lines = ['Next meeting on the 15th.', 'Lakshmi takes 500 to the bank.'];
await page.fill(note, lines.join(' ')); await page.press(note, 'Enter');
await page.waitForFunction(() => document.querySelectorAll('[data-testid="aob"] .readback li').length === 2, null, { timeout: 5000 }).catch(() => {});
d = await draft();
check(JSON.stringify(d) === JSON.stringify(lines), `two notes read back as two lines (${JSON.stringify(d)})`);
const ask = await saidAll();
check(ask.includes('Add these to the minutes?') && lines.every((l) => ask.includes(l.slice(0, -1))), `read-back spoken (${ask.slice(0, 100)})`);
await shot('aob-draft');
await say('yes');
const kept = await page.$$eval('[data-testid="aob-notes"] li', (x) => x.length);
check(kept === 2 && (await saidAll()).includes('Added.'), `yes adds 2 lines (${kept})`);
await shot('aob-added');

// lock: the close entry carries the notes, the minutes show them
const lock = 'button.yes[aria-label="Yes, lock"]';
for (let i = 0; i < 2 && !(await readLog()).some((e) => e.type === 'close'); i++) { await page.click(lock).catch(() => {}); await page.waitForTimeout(900); }
const close = (await readLog()).find((e) => e.type === 'close');
check(JSON.stringify(close?.values?.notes) === JSON.stringify(lines), `locked with the notes on the close entry (${JSON.stringify(close?.values?.notes)})`);
const mins = await page.textContent('.minutes').catch(() => '');
check(mins.includes('Other business: ' + lines.join('; ')), `minutes show the other business line (${mins.slice(mins.indexOf('Other'), mins.indexOf('Other') + 80)})`);
await shot('aob-minutes');

// the meeting CSV from Records has one "other business" row per note
await page.goto(base + '?screen=records&lang=en'); await page.waitForTimeout(900);
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('button[aria-label="Download CSV"]')]).catch(() => [null]);
const csv = dl ? readFileSync(await dl.path(), 'utf8') : '';
const rows = csv.split('\n').filter((r) => r.includes(',other business,'));
check(rows.length === 2 && lines.every((l) => rows.some((r) => r.includes(l))), `CSV has both notes (${rows.length} rows)`);

check(errs.length === 0, `no page errors ${errs.join(' / ')}`);
await browser.close();
process.exit(failed ? 1 : 0);
