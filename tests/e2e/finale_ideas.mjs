// Browser check of the voice extras: private balances, speech speed, "slower" and "help" by voice, the
// Wispr-ready typed box (a dictated burst sends itself) and the "40 or 140?" question when guesses differ in one amount.
// Not part of `npx vitest run`. Run after a build:  DIST=dist node tests/e2e/finale_ideas.mjs
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT (screenshots), PORT, LANGS=te,hi,en.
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

const port = Number(process.env.PORT) || 18604;
const dir = mkdtempSync(join(tmpdir(), 'sangha-ideas-'));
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
  en: { sav: 'Savings', start: 'start meeting', all: 'all present', yes: 'yes', help: 'help', intro: 'You can say', slower: 'slower', balance: 'my balance', private: 'Shown on the screen', n140: '140', choice: '40 or 140?' },
  hi: { sav: 'बचत', start: 'मीटिंग शुरू करो', all: 'सब हाज़िर हैं', yes: 'हाँ', help: 'क्या बोलूँ', intro: 'आप ऐसे बोल सकती हैं', slower: 'धीरे बोलो', balance: 'मेरा बैलेंस कितना है', private: 'स्क्रीन पर दिखा दिया', n140: 'एक सौ चालीस', choice: '40 या 140?' },
  te: { sav: 'పొదుపు', start: 'మీటింగ్ మొదలుపెట్టు', all: 'అందరూ ఉన్నారు', yes: 'సరే', help: 'ఏమి చెప్పాలి', intro: 'ఇలా చెప్పవచ్చు', slower: 'నెమ్మదిగా', balance: 'నా బ్యాలెన్స్ ఎంత', private: 'తెరపై చూపించాను', n140: 'నూట నలభై', choice: '40 ఆ, 140 ఆ?' },
};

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
    if (ss) { const orig = ss.speak.bind(ss); ss.speak = (u) => { window.__said.push({ text: u.text, rate: u.rate }); return orig(u); }; }
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const box = 'form.sim input';
  const said = () => page.evaluate(() => window.__said.at(-1) ?? { text: '', rate: 0 });
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  // nothing in the dock may run under the typed box: every dock button ends above the box's top edge
  const dockClear = async (what) => {
    const r = await page.evaluate(() => {
      const top = document.querySelector('form.sim')?.getBoundingClientRect().top ?? 9999;
      const low = Math.max(0, ...[...document.querySelectorAll('.dock button')].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect().bottom));
      return { top: Math.round(top), low: Math.round(low) };
    });
    check(r.low <= r.top + 1, `${lang}: ${what}: dock buttons end at ${r.low}, typed box starts at ${r.top}`);
  };
  const shot = async (n) => {
    await page.screenshot({ path: join(out, `${n}-${lang}-360.png`), fullPage: true });
    await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${n}-${lang}-1366.png`), fullPage: true });
    await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(300);
  };
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);

  // a dictated burst sends itself after a pause; letters typed one by one do not
  check(await page.isVisible('.simhint.dictate'), `${lang}: typed box says Wispr Flow and keyboard mics work here`);
  await page.fill(box, w.help); await page.waitForTimeout(1800);
  let s = await said();
  check(s.text.startsWith(w.intro) && (await page.inputValue(box)) === '', `${lang}: "${w.help}" dictated in one burst is sent with no Enter and answered with help (${s.text.slice(0, 70)})`);
  await page.click(box); await page.keyboard.type('abc', { delay: 80 }); await page.waitForTimeout(1600);
  check((await page.inputValue(box)) === 'abc', `${lang}: letters typed one by one wait for Enter`);
  await page.fill(box, '');
  await shot('help');

  // "slower" says the last line again, slower, and the choice stays
  const before = s.rate;
  await say(w.slower);
  s = await said();
  check(s.text.startsWith(w.intro) && s.rate < before && await page.evaluate(() => localStorage.getItem('sb-rate')) === '0.75', `${lang}: "${w.slower}" repeats the last line at rate ${s.rate} (was ${before})`);

  // settings: private balances and the speed choice
  await page.click('.tiles button:nth-child(3)'); await page.waitForTimeout(400);
  check(await page.inputValue('#rpick') === '0.75' && await page.locator('#rpick option').count() === 3, `${lang}: speech speed setting shows the slower choice`);
  await page.check('input[data-private]');
  await page.selectOption('#rpick', String(0.9));
  await page.evaluate(() => document.querySelector('#rpick')?.scrollIntoView({ block: 'center' }));
  await shot('settings');
  check(await page.evaluate(() => localStorage.getItem('sb-private')) === '1', `${lang}: private mode is kept`);

  // into the turns
  await say(w.start);
  for (let i = 0; i < 20 && !(await page.$('section.turn')); i++) await say(i ? w.yes : w.all);
  check(!!(await page.$('section.turn')), `${lang}: on the turns`);

  // private: the balance is on screen, the room hears only "shown on the screen"
  await say(w.balance);
  s = await said();
  const rb = await page.textContent('.readback').catch(() => '');
  check(s.text === w.private && /\d/.test(rb), `${lang}: balance shown (${rb.trim().slice(0, 50)}) but said as "${s.text}"`);
  await dockClear('360 private');
  await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `private-view-${lang}-1366.png`) });
  await dockClear('1366 private');
  await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(400);
  await shot('private');

  // two guesses that differ in one amount: the first is read back with the other named in it, so one yes settles it
  // and saying the other amount takes that one instead
  await page.evaluate(() => { window.__said = []; });
  await say('savings 40 | savings 140');
  s = await said();
  const q = (await page.textContent('section.turn .readback').catch(() => '')) ?? '';
  check(s.text.endsWith('?') && /40/.test(q) && /140/.test(q) && q.includes(w.sav), `${lang}: reads back "${q.trim().slice(0, 80)}" and asks "${s.text.slice(0, 80)}"`);
  check(!(await page.$('[role="group"] .choice')), `${lang}: no extra question with buttons for one differing amount`);
  await shot('choice');
  // what she sees: the read-back must sit above the fixed dock, not under it
  await page.screenshot({ path: join(out, `choice-view-${lang}-360.png`) });
  await dockClear('360 choice');
  await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `choice-view-${lang}-1366.png`) });
  await dockClear('1366 choice');
  await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(400);
  const box2 = await page.locator('section.turn .readback').first().boundingBox();
  const dockTop = await page.evaluate(() => Math.min(...[...document.querySelectorAll('.dock, form.sim')].map((e) => e.getBoundingClientRect().top), 9999));
  check(!!box2 && box2.y + box2.height <= dockTop, `${lang}: the read-back is above the dock (${Math.round(box2?.y ?? -1)} + ${Math.round(box2?.height ?? 0)} vs ${Math.round(dockTop)})`);
  await say(w.n140);
  const shown = await page.textContent('section.turn').catch(() => '');
  const rb140 = (await page.textContent('section.turn .readback').catch(() => '')) ?? '';
  check(/140/.test(shown) && !/(^|\D)40(\D|$)/.test(rb140.replace(/140/g, '')), `${lang}: "${w.n140}" picks 140 and reads it back (${rb140.trim().slice(0, 60)})`);
  await say(w.yes);
  const log = await readLog(page);
  const turn = log.filter((e) => e.type === 'turn').at(-1);
  check(turn?.values?.savings === 140, `${lang}: saved savings ${turn?.values?.savings}`);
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
