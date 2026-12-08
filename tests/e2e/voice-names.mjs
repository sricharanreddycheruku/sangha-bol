// Browser check of names the phone learns. Not part of `npx vitest run`.
// Run after `npm run build`:  node tests/e2e/voice-names.mjs
// Speech is typed into the ?sim box. For Telugu, English and Hindi: on a turn, a name heard between two members
// ("Ranamma": Rani or Ramanamma) asks which one; the secretary taps Ramanamma, the line "will remember" shows, and the
// same word later goes straight to her with no question. On the loan screen a name that matches no one ("Lacchi")
// shows all members; after Lakshmi is tapped once, the same sentence goes straight to Lakshmi.
// Screenshots are 360 px wide.
// Env: PLAYWRIGHT_CORE, CHROME, DIST, OUT as in sync2.mjs; PORT to use a fixed port; LANGS=te,en,hi to pick languages.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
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

const freePort = () => new Promise((res, rej) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  s.on('error', rej);
});
const port = Number(process.env.PORT) || await freePort();
const dir = mkdtempSync(join(tmpdir(), 'sangha-names-'));
for (const f of ['server.mjs', 'api.mjs', 'sync.mjs', 'intent.mjs', 'phone.mjs']) copyFileSync(join(repo, f), join(dir, f));
symlinkSync(dist, join(dir, 'dist'));
const env = { ...process.env, PORT: String(port), SYNC_DIR: join(dir, 'data') };
delete env.SARVAM_API_KEY; env.NO_ENV_FILE = "1";
delete env.GEMINI_API_KEY;
// a server left on a fixed port would answer for this build and test the wrong one
if (await fetch(`http://127.0.0.1:${port}/healthz`).then(() => true, () => false)) throw new Error(`port ${port} is already in use`);
const server = spawn(process.execPath, [join(dir, 'server.mjs')], { env, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/`;
const up = async () => {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + 'healthz')).ok) return; } catch {}
    if (i > 50) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
};

const words = {
  en: { start: 'start meeting', present: 'present', yes: 'yes', off: 'Ranamma savings 100', offWord: 'ranamma', loanOff: 'Lacchi 5000 for buffalo 10 months', loanWord: 'lacchi' },
  te: { start: 'మీటింగ్ మొదలుపెట్టు', present: 'ఉన్నారు', yes: 'సరే', off: 'రానమ్మ పొదుపు వంద', offWord: 'రానమ్మ', loanOff: 'లచ్చికి ఐదు వేలు గేదె కోసం పది నెలలు', loanWord: 'లచ్చి' },
  hi: { start: 'मीटिंग शुरू करो', present: 'हाज़िर', yes: 'हाँ', off: 'रानम्मा बचत सौ', offWord: 'रानम्मा', loanOff: 'लच्छी को पाँच हज़ार भैंस के लिए दस महीने', loanWord: 'लच्छी' },
};

const state = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const h1 = q('h1')?.textContent ?? '';
  const stepAt = () => [...document.querySelectorAll('.stepper li')].findIndex((li) => li.classList.contains('on'));
  const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn'
    : stepAt() === 2 ? 'loan' : q('.namechips') ? 'rollsum' : 'other';
  const asks = [...document.querySelectorAll('[role="group"] .choice .pill')].map((b) => b.textContent);
  return { scr, name: q('.bigname')?.textContent?.replace(/\s*(గారు|जी)?\?$/, '').trim() ?? '', confirm: !!q('.dock button.yes'), asks,
    grid: document.querySelectorAll('.namegrid .pill').length,
    learnt: [...document.querySelectorAll('.note.learnt')].map((x) => x.textContent).find(Boolean) ?? '' };
});

// every stored entry, straight from the browser's database
const entries = (page) => page.evaluate(() => new Promise((res, rej) => {
  const rq = indexedDB.open('sangha-bol');
  rq.onerror = () => rej(rq.error);
  rq.onsuccess = () => {
    const db = rq.result;
    const name = [...db.objectStoreNames].find((n) => /log|entr/i.test(n)) ?? db.objectStoreNames[0];
    const g = db.transaction(name).objectStore(name).getAll();
    g.onsuccess = () => res(g.result);
  };
}));

const run = async (browser, lang) => {
  const W = words[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box);
  await page.waitForTimeout(800);
  for (let i = 0; i < 40; i++) {
    const s = await state(page);
    if (s.scr === 'turn') break;
    if (s.scr === 'home') await say(W.start);
    else if (s.scr === 'roll') await say(W.present);
    else if (s.scr === 'rollsum') await say(W.yes);
    else await page.waitForTimeout(300);
  }
  // turn: the word sits between two members, so the app asks; the tap teaches it
  const first = (await state(page)).name;
  await say(W.off);
  const a = await state(page);
  check(a.name === first && a.asks.includes('Rani') && a.asks.includes('Ramanamma'), `${lang}: "${W.off}" on ${first}'s turn asks which one (${a.asks.join(', ')})`);
  await page.click('[role="group"] .choice .pill:text-is("Ramanamma")');
  await page.waitForTimeout(700);
  const b = await state(page);
  check(b.name === 'Ramanamma' && b.learnt.includes(W.offWord) && b.learnt.includes('Ramanamma'), `${lang}: the tap goes to Ramanamma and says it will remember ("${b.learnt}")`);
  if (lang === 'te') await page.screenshot({ path: join(out, `voice-names-${lang}-turn.png`) });
  await say(W.yes);
  const c = await state(page);
  check(c.name !== 'Ramanamma' && (await entries(page)).filter((e) => e.type === 'turn' && e.member === 'm4').length === 1, `${lang}: Ramanamma's turn saved, screen on ${c.name}`);
  // later, the same word: straight to her, no question
  await say(W.off);
  const d = await state(page);
  check(d.name === 'Ramanamma' && d.asks.length === 0, `${lang}: "${W.off}" again goes straight to Ramanamma with no question (on ${d.name}, asked ${d.asks.length})`);
  // a name said in full still wins over the learned word
  await say('Rani');
  const e = await state(page);
  check(e.name === 'Rani' && e.asks.length === 0, `${lang}: "Rani" said in full still goes to Rani (on ${e.name})`);
  // the rest of the turns by tap, only to reach the loan screen
  for (let i = 0; i < 80; i++) { const x = await state(page); if (x.scr !== 'turn') break; await page.click(x.confirm ? '.dock button.yes' : '.dock .primary'); await page.waitForTimeout(400); }
  check((await state(page)).scr === 'loan', `${lang}: reached the loan screen`);
  // loan: a name nobody matches shows every member; the tap teaches it
  await say(W.loanOff);
  const f = await state(page);
  check(!f.name && f.grid > 1, `${lang}: "${W.loanOff}" matches no one: all ${f.grid} members shown`);
  await page.click('.namegrid .pill:text-is("Lakshmi")');
  await page.waitForTimeout(500);
  const g = await state(page);
  check(g.name === 'Lakshmi' && g.learnt.includes(W.loanWord), `${lang}: Lakshmi tapped, it will remember ("${g.learnt}")`);
  if (lang === 'te') await page.screenshot({ path: join(out, `voice-names-${lang}-loan.png`) });
  await page.click('.dock button.secondary:has(svg path[d^="M9 14 4 9"])');
  await page.waitForTimeout(500);
  await say(W.loanOff);
  const h = await state(page);
  check(h.name === 'Lakshmi' && !h.grid, `${lang}: the same sentence again goes straight to Lakshmi (on "${h.name}", grid ${h.grid})`);
  const kept = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('sb-names-')).map(([, v]) => v).join(''));
  check(kept.includes('"m4"') && kept.includes('"m2"'), `${lang}: both words kept for this group on this phone (${kept})`);
  check((await entries(page)).filter((x) => x.type === 'loan').length === 0, `${lang}: no loan given by these checks`);
  check(errs.length === 0, `${lang}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
};

let browser;
try {
  await up();
  browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
  for (const lang of (process.env.LANGS || 'te,en,hi').split(',')) await run(browser, lang);
} catch (e) {
  check(false, 'run: ' + (e?.message ?? e));
} finally {
  await browser?.close().catch(() => {});
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
