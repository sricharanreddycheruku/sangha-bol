// Browser check of the private balance question, the consent sentence, the group grade and early warning at close,
// and the live check on About. Not part of `npx vitest run`. Run against a served build:
//   node tests/e2e/morefeatures.mjs http://localhost:8080 [en|te|hi]
// Env: PLAYWRIGHT_CORE, CHROME, OUT (screenshots).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const baseArg = process.argv[2];
if (!baseArg) { console.log('usage: node tests/e2e/morefeatures.mjs <baseUrl> [lang]'); process.exit(2); }
const base = baseArg.endsWith('/') ? baseArg : baseArg + '/';
const lang = process.argv[3] || 'en';
const pwPath = process.env.PLAYWRIGHT_CORE || '/home/sricharan_eddy/sangha-bol-buildtest/node_modules/playwright-core';
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const out = process.env.OUT || join(tmpdir(), 'sangha-more');
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };

const W = {
  en: { start: 'start meeting', all: 'all present', yes: 'yes', no: 'no', balance: 'my balance', ask: 'This will be read aloud. OK?', line: /^[^:]+: savings ₹[\d,]+\./, declined: 'Okay, not read out.', consent: 'This app uses speech tools' },
  te: { start: 'మీటింగ్ మొదలుపెట్టు', all: 'అందరూ ఉన్నారు', yes: 'సరే', no: 'కాదు', balance: 'నా బ్యాలెన్స్ ఎంత', ask: 'ఇది అందరికీ వినిపించేలా చదువుతాను. సరేనా?', line: /పొదుపు.*అప్పు/, declined: 'సరే, చదవను.', consent: 'ఈ యాప్ మాటల సాధనాలు వాడుతుంది' },
  hi: { start: 'मीटिंग शुरू करो', all: 'सब हाज़िर हैं', yes: 'हाँ', no: 'नहीं', balance: 'मेरा बैलेंस कितना है', ask: 'यह ज़ोर से सबको सुनाई देगा। ठीक है?', line: /बचत.*(कर्ज़|लोन)/, declined: 'ठीक है, नहीं पढ़ूँगी।', consent: 'यह ऐप आवाज़ के औज़ार' },
}[lang];

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
await ctx.addInitScript(() => {
  window.__said = [];
  const ss = window.speechSynthesis;
  if (ss) { const orig = ss.speak.bind(ss); ss.speak = (u) => { window.__said.push(u.text); return orig(u); }; }
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
const box = 'form.sim input';
const said = () => page.evaluate(() => window.__said.at(-1) ?? '');
const saidAll = () => page.evaluate(() => window.__said.join(' | '));
const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
const shot = (n) => page.screenshot({ path: join(out, `${n}-${lang}-360.png`), fullPage: true });

await page.goto(base + '?sim&lang=' + lang);
await page.waitForSelector(box); await page.waitForTimeout(800);
await say(W.start);

// the first roll call carries the consent with the speech-tools sentence, spoken before the first name
await page.waitForSelector('.note.consent', { timeout: 5000 }).catch(() => {});
const consentShown = await page.textContent('.note.consent').catch(() => '');
check(consentShown.includes(W.consent), `${lang}: consent note shows the speech-tools sentence`);
check((await saidAll()).includes(W.consent), `${lang}: consent sentence was spoken before roll call`);
await shot('consent');

for (let i = 0; i < 20 && !(await page.$('section.turn')); i++) await say(i ? W.yes : W.all);
check(!!(await page.$('section.turn')), `${lang}: on the turns`);

// private balance: ask first, nothing about her money is said until she agrees
await say(W.balance);
check((await said()) === W.ask, `${lang}: balance asks "${W.ask}" first (said "${await said()}")`);
check(!/\d/.test(await page.textContent('.readback')), `${lang}: no number on screen before she agrees`);
await shot('priv-ask');
await say(W.yes);
const line = await said();
check(W.line.test(line) && !/₹[\d,]+.*₹[\d,]+.*₹[\d,]+/.test(line), `${lang}: after yes only savings and loan are said ("${line}")`);
await shot('priv-yes');
await say(W.balance); await say(W.no);
check((await said()) === W.declined, `${lang}: a no keeps it quiet ("${await said()}")`);

// the close summary is driven with English words only; the other languages are covered by the unit tests
if (lang === 'en') {
// to Close: everyone as due, then the totals page shows the indicative grade and its three factors
for (let i = 0; i < 40 && !(await page.$('section.screen.two .totals')); i++) await say(i % 2 ? W.yes : 'sare');
if (!(await page.$('.gradecard'))) { await say('close meeting'); await page.waitForTimeout(500); }
const grade = await page.textContent('.gradecard').catch(() => '');
check(/[ABC]/.test(grade) && grade.includes('%'), `${lang}: close summary shows indicative grade with factors (${grade.slice(0, 80)})`);
await page.locator('.gradecard').scrollIntoViewIfNeeded().catch(() => {});
await shot('close-grade');

}

// About: the live check is computed in the browser
await page.goto(base + '?screen=about&lang=' + lang); await page.waitForTimeout(800);
await page.waitForSelector('[data-eval]', { timeout: 5000 }).catch(() => {});
await page.waitForFunction(() => /\d+\/\d+/.test(document.querySelector('[data-eval]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
const ev = await page.textContent('[data-eval]').catch(() => '');
const m = ev.match(/(\d+)\/(\d+)/);
check(!!m && Number(m[2]) > 100 && Number(m[1]) <= Number(m[2]), `${lang}: About live check: "${ev}"`);
await page.locator('.evalstrip').scrollIntoViewIfNeeded().catch(() => {});
await shot('about-eval');

check(errs.length === 0, `no page errors ${errs.join(' / ')}`);
await browser.close();
process.exit(failed ? 1 : 0);
