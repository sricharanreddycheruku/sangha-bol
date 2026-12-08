// Browser check of the close step: a present member left without a turn is listed on Close, the first yes only
// warns and the second locks; a cash count off by ₹50 asks why, and the reason reaches the minutes.
// Not part of `npx vitest run`. Run after a build:  DIST=dist node tests/e2e/closegaps.mjs
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT (screenshots), PORT, LANGS=te,en.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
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

const port = Number(process.env.PORT) || 18603;
const dir = mkdtempSync(join(tmpdir(), 'sangha-close-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, f), join(dir, f));
symlinkSync(dist, join(dir, 'dist'));
const env = { ...process.env, PORT: String(port), SYNC_DIR: join(dir, 'data') };
delete env.SARVAM_API_KEY;
delete env.GEMINI_API_KEY;
if (await fetch(`http://127.0.0.1:${port}/healthz`).then(() => true, () => false)) throw new Error(`port ${port} is already in use`);
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;
for (let i = 0; ; i++) {
  try { if ((await fetch(base + 'healthz')).ok) break; } catch {}
  if (i > 50) throw new Error('server did not start');
  await new Promise((r) => setTimeout(r, 100));
}

const W = {
  en: { start: 'start meeting', present: 'present', absent: 'absent', yes: 'yes', reason: 'Lakshmi will bring the rest tomorrow', diff: 'Cash difference ₹50 short' },
  hi: { start: 'मीटिंग शुरू करो', present: 'हाज़िर', absent: 'गैरहाज़िर', yes: 'हाँ', reason: 'लक्ष्मी बाकी कल लाएगी', diff: 'पैसे में फ़र्क ₹50 कम है' },
  te: { start: 'మీటింగ్ మొదలుపెట్టు', present: 'ఉన్నారు', absent: 'రాలేదు', yes: 'సరే', reason: 'లక్ష్మి మిగతాది రేపు తెస్తుంది', diff: 'డబ్బు తేడా ₹50 తక్కువ ఉంది' },
};

const look = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const h1 = q('h1')?.textContent ?? '';
  const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn' : ['అప్పు అడగండి', 'कर्ज़ माँगें', 'Loan request'].includes(h1.trim()) ? 'loan' : q('.cashbox') ? 'close' : q('.namechips') ? 'rollsum' : 'other';
  return { scr, name: q('.bigname')?.textContent?.replace(/\s*(గారు|जी)?\?$/, '').trim() ?? '' };
});
const readLog = (page) => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('sangha-bol');
  rq.onsuccess = () => { const g = rq.result.transaction('log').objectStore('log').getAll(); g.onsuccess = () => res(g.result); };
}));

const run = async (browser, lang) => {
  const w = W[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  await ctx.addInitScript(() => {
    window.__said = [];
    const ss = window.speechSynthesis;
    if (ss) { const orig = ss.speak.bind(ss); ss.speak = (u) => { window.__said.push(u.text); return orig(u); }; }
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  const shot = async (n) => {
    await page.screenshot({ path: join(out, `${n}-${lang}-360.png`), fullPage: true });
    await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${n}-${lang}-1366.png`), fullPage: true });
    await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(300);
  };
  const toClose = async () => { await page.click('.stepper li:nth-child(4) button'); await page.waitForTimeout(700); };
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);

  // roll call with Mary absent, then every present member pays except the last one
  await say(w.start);
  let s;
  for (let i = 0; i < 40; i++) {
    s = await look(page);
    if (s.scr === 'turn') break;
    if (s.scr === 'roll') await say(s.name === 'Mary' ? w.absent : w.present);
    else if (s.scr === 'rollsum') await say(w.yes);
    else await page.waitForTimeout(300);
  }
  for (let i = 0; i < 40; i++) {
    const log = await readLog(page);
    const present = log.filter((e) => e.type === 'attendance' && e.values.status === 'present').length;
    if (log.filter((e) => e.type === 'turn').length >= present - 1) break;
    await say(w.yes); await say(w.yes);
  }
  s = await look(page);
  const skipped = s.name;
  check(s.scr === 'turn' && !!skipped, `${lang}: on the last turn (${skipped}), going to close without it`);
  await page.evaluate(() => { window.__said = []; });
  await toClose();
  s = await look(page);
  const gapText = await page.textContent('.gaps').catch(() => '');
  check(s.scr === 'close' && gapText.includes(skipped), `${lang}: Close lists ${skipped} as not done (${gapText.trim().slice(0, 80)})`);
  const said = await page.evaluate(() => window.__said[0] ?? '');
  check(said.startsWith({ en: 'Not done yet', hi: 'अभी बाकी', te: 'ఇంకా పూర్తి కానివారు' }[lang]) && said.split('.')[0].includes(skipped), `${lang}: close summary names ${skipped} (${said.slice(0, 100)})`);
  await shot('close-gaps');

  // the gap button opens her turn
  await page.click(`.gaps button:has-text("${skipped}")`); await page.waitForTimeout(700);
  s = await look(page);
  check(s.scr === 'turn' && s.name === skipped, `${lang}: gap button opens ${skipped}'s turn (on ${s.scr} ${s.name})`);
  await toClose();

  // first yes warns, nothing is locked
  await say(w.yes);
  let log = await readLog(page);
  s = await look(page);
  const warnText = await page.textContent('.readback[role="alert"]').catch(() => '');
  check(s.scr === 'close' && !log.some((e) => e.type === 'close') && warnText.includes(skipped), `${lang}: first yes does not lock, warns (${warnText.trim().slice(0, 80)})`);
  await shot('close-warn');

  // count the box ₹50 short: the reason is asked, said, and kept
  // blind count: no digits before the count; the treasurer can still ask for the book figure on purpose
  const hidden = await page.textContent('.cashbox .num');
  check(!/\d/.test(hidden) && await page.isVisible('.cashbox .showbook'), `${lang}: book cash hidden before the count (${hidden})`);
  await shot('close-blind');
  await page.click('.cashbox .showbook');
  const book = Number((await page.textContent('.cashbox .num')).replace(/[^\d]/g, ''));
  await page.evaluate(() => { window.__said = []; });
  await say(String(book - 50));
  const asked = await page.evaluate(() => window.__said.join(' | '));
  check(await page.isVisible('.reasonbox input'), `${lang}: a count ₹50 short shows the reason box (book ₹${book}; said: ${asked.slice(0, 90)})`);
  await say(w.reason);
  const typed = await page.inputValue('.reasonbox input');
  check(typed === w.reason, `${lang}: spoken reason fills the box (${typed})`);
  await shot('close-reason');

  // second yes locks with the count and the reason on the close entry, and says the meeting seal code letter by letter
  await page.evaluate(() => { window.__said = []; });
  await say(w.yes);
  await page.waitForTimeout(500);
  log = await readLog(page);
  const close = log.find((e) => e.type === 'close');
  check(!!close && close.values.counted === book - 50 && close.values.cashReason === w.reason, `${lang}: second yes locks with counted and reason (${JSON.stringify(close?.values?.cashReason)})`);
  const mins = await page.textContent('.minutes').catch(() => '');
  check(mins.includes(`${w.diff}: ${w.reason}`), `${lang}: minutes show "${w.diff}: ${w.reason}"`);
  const seal = (await page.textContent('.seal .sealcode').catch(() => '')).trim();
  const sealSaid = await page.evaluate(() => window.__said.join(' | '));
  check(/^[0-9A-Z]{3}-[0-9A-Z]{3}$/.test(seal) && mins.includes(seal) && [...seal.replace(/[^A-Z]/g, '')].every((c) => new RegExp(`(^|\\s)${c}(\\s|,|$)`).test(sealSaid)),
    `${lang}: seal code ${seal} shown, in the minutes and said letter by letter (${sealSaid.slice(-60)})`);
  await page.evaluate(() => document.querySelector('.seal')?.scrollIntoView({ block: 'center' }));
  await shot('seal');
  await page.evaluate(() => document.querySelector('.minutes')?.scrollIntoView({ block: 'center' }));
  await shot('minutes');
  check(errs.length === 0, `${lang}: no console errors (${errs.slice(0, 2).join(' / ')})`);
  await ctx.close();
};

const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--headless', '--mute-audio'] });
try {
  for (const lang of (process.env.LANGS || 'te,hi,en').split(',')) await run(browser, lang);
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `${failed} failed` : 'all pass');
process.exit(failed ? 1 : 0);
