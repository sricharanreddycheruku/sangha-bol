// Browser check that a reload or a tap away in the middle of the voice flow loses nothing and leaves nothing open.
// Not part of `npx vitest run`. Run after `npm run build`:  node tests/e2e/voice-reload.mjs
// Speech is typed into the ?sim box. One meeting reloads the page after a voice save, inside and past the correction window,
// after a correction, with the big-amount question open, then a tap on the restored Fix button, after a skip, at the loan decision, at the loan read-back
// and at the loan switch question, and checks the stored entries, the chain banner and that voice still works.
// A second and third meeting tap Back, Home and Pick someone else while a read-back is speaking or the mic is
// open: the speech stops, the mic closes and a later "yes" saves nothing for the member or screen that was left.
// A fourth meeting sends the app to the background (app switch, phone call) on RollCall, Turn and Loan.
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
const dir = mkdtempSync(join(tmpdir(), 'sangha-voice-'));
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

const W = {
  en: { start: 'start meeting', present: 'present', absent: 'absent', yes: 'yes', wrong: 'wrong', fix: 'savings 300', big: 'savings 50000',
    loan: 'Saraswathi 5000 for buffalo 10 months', other: 'Lakshmi 3000 for seeds 6 months', no: 'no', give: 'give', skip: 'skip', close: 'close meeting' },
  te: { start: 'మీటింగ్ మొదలుపెట్టు', present: 'ఉన్నారు', absent: 'రాలేదు', yes: 'సరే', wrong: 'తప్పు', fix: 'పొదుపు మూడు వందలు', big: 'పొదుపు యాభై వేలు',
    loan: 'సరస్వతికి ఐదు వేలు గేదె కోసం పది నెలలు', other: 'లక్ష్మికి మూడు వేలు విత్తనాల కోసం ఆరు నెలలు', no: 'కాదు', give: 'ఇవ్వండి', skip: 'తర్వాత చూద్దాం', close: 'ముగింపు' },
  hi: { start: 'मीटिंग शुरू करो', present: 'हाज़िर', absent: 'नहीं आई', yes: 'हाँ', wrong: 'गलत', fix: 'बचत तीन सौ', big: 'बचत पचास हज़ार',
    loan: 'सरस्वती को पाँच हज़ार भैंस के लिए दस महीने', other: 'लक्ष्मी को तीन हज़ार बीज के लिए छह महीने', no: 'नहीं', give: 'दे दो', skip: 'बाद में', close: 'मीटिंग खत्म करो' },
};

const look = (page) => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const h1 = q('h1')?.textContent ?? '';
  const stepAt = () => [...document.querySelectorAll('.stepper li')].findIndex((li) => li.classList.contains('on'));
  const scr = q('[data-start]') ? 'home' : q('.row.answer') ? 'roll' : q('section.turn') ? 'turn' : stepAt() === 2 ? 'loan' : stepAt() === 3 ? 'close' : q('.namechips') ? 'rollsum' : 'other';
  return { scr, name: q('.bigname')?.textContent?.replace(/\s*(గారు|जी)?\?$/, '').trim() ?? '', confirm: !!q('.dock button.yes'), pend: !!q('.dock button.yes.primary'),
    decide: !!q('.row.decide'), done: !!q('.note') && [...document.querySelectorAll('.note')].some((x) => x.querySelector('svg path[d^="M4 12.5"]')),
    fixing: [...document.querySelectorAll('.note[role="status"]')].some((x) => x.querySelector('svg path[d^="M4 20h4L19"]')), pills: document.querySelectorAll('.choice .pill').length,
    live: !!q('.talk.live'), saved: q('.savedok')?.textContent ?? '', savedFix: !!q('.savedok button'), red: document.querySelectorAll('.banner.red').length, readback: q('.readback')?.textContent ?? '' };
});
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
  const w = W[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  const reload = async () => { await page.waitForTimeout(400); await page.reload(); await page.waitForSelector(box); await page.waitForTimeout(900); };
  const turnsOf = async (id) => (await entries(page)).filter((e) => e.type === 'turn' && e.member === id);
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);
  for (let i = 0; i < 30; i++) {
    const s = await look(page);
    if (s.scr === 'turn') break;
    if (s.scr === 'home') await say(w.start);
    else if (s.scr === 'roll') await say(s.name === 'Mary' ? w.absent : w.present);
    else if (s.scr === 'rollsum') await say(w.yes);
    else await page.waitForTimeout(300);
  }
  // reload right after a voice save
  let s = await look(page);
  const first = s.name;
  await say(w.yes); await say(w.yes);
  await reload();
  s = await look(page);
  check((await turnsOf('m1')).length === 1 && s.scr === 'turn' && s.name !== first && !s.confirm, `${lang}: reload after ${first}'s save: one entry, screen on ${s.name}`);
  check(s.saved.includes(first) && s.savedFix, `${lang}: ${first}'s saved line with its Fix button is back after the reload`);
  if (lang !== 'hi') await page.screenshot({ path: join(out, `reload-saved-${lang}.png`) });
  // the correction window outlives the reload: "wrong" goes back to her, the fix is a new entry
  await say(w.wrong); s = await look(page);
  check(s.name === first && s.fixing && (await turnsOf('m1')).length === 1 && !s.saved, `${lang}: "${w.wrong}" a moment after the reload goes back to ${first} to correct, saved line gone`);
  await say(w.fix); await say(w.yes);
  const sar = await turnsOf('m1');
  check(sar.length === 2 && sar[1].corrects === sar[0].id && sar[1].values.savings === 300, `${lang}: correction after the reload points to ${first}'s first entry`);
  s = await look(page);
  if (s.done) { await say(w.yes); s = await look(page); }
  await say(w.yes); s = await look(page);
  check(s.confirm && s.name !== first, `${lang}: voice works after reload (read-back open on ${s.name})`);
  // past the correction window: Lakshmi saved, reload, wait, then "wrong"
  await say(w.yes); const savedAt = Date.now();
  await reload();
  s = await look(page);
  const keptSave = JSON.parse((await page.evaluate(() => sessionStorage.getItem('sangha-bol-lastsave'))) ?? 'null');
  const turnsNow = (await entries(page)).filter((e) => e.type === 'turn').map((e) => `${e.member}:${e.id.slice(0, 8)}@${e.time.slice(11, 23)}`).join(' ');
  check(s.saved.includes('Lakshmi') && !s.saved.includes(first) && s.savedFix, `${lang}: after the next save and a reload the line shows Lakshmi, not ${first} ("${s.saved}", ${Date.now() - savedAt} ms, on ${s.name}, kept ${keptSave?.id}:${keptSave?.entry?.slice(0, 8)} at ${keptSave ? new Date(keptSave.at).toISOString().slice(11, 23) : '-'}, turns ${turnsNow})`);
  await page.waitForTimeout(10500);
  const s2 = await look(page);
  check(!s2.saved, `${lang}: the restored saved line goes when the correction window ends`);
  await say(w.wrong); s = await look(page);
  const all2 = await entries(page);
  check(all2.filter((e) => e.type === 'turn').length === 3 && s.name === s2.name && !s.fixing, `${lang}: "${w.wrong}" after a reload and 10 s saves nothing and stays on ${s2.name}`);
  // correction by the Fix path through the member list: tap Lakshmi, Fix, savings 300, yes
  await page.click('.whotop .mini.phone'); await page.waitForTimeout(200);
  await page.click('.mrow:has-text("Lakshmi")'); await page.waitForTimeout(400);
  await page.click('.note button.mini'); await page.waitForTimeout(300);
  await say(w.fix); await say(w.yes);
  // reload after a correction
  await reload();
  const all3 = await entries(page);
  const lak = all3.filter((e) => e.type === 'turn' && e.member === 'm2');
  s = await look(page);
  check(lak.length === 2 && lak[1].corrects === lak[0].id && lak[1].values.savings === 300 && s.red === 0, `${lang}: correction survives reload and points to Lakshmi's first entry, chain clean`);
  // move to the first pending member
  if (s.done) { await say(w.yes); s = await look(page); }
  // big-amount question open, reload
  const bigWho = s.name;
  await say(w.big); s = await look(page);
  // the big amount is asked in the read-back: "Savings 50,000? Usually 100 ... Correct?"
  const bigOpen = s.confirm && /50,000/.test(s.readback);
  await reload(); s = await look(page);
  check(bigOpen && s.name === bigWho && !s.confirm && s.pills === 0 && (await entries(page)).filter((e) => e.type === 'turn').length === 4,
    `${lang}: reload with the big-amount question open: nothing saved, back on ${bigWho}`);
  await say(w.yes); s = await look(page);
  check(s.confirm, `${lang}: "yes" after that reload opens the read-back as due`);
  await say(w.yes);
  // a tap on the restored Fix button after a reload opens her correction; the fix is a new entry pointing to the first
  const bigId = (await entries(page)).filter((e) => e.type === 'turn').at(-1)?.member;
  await reload(); s = await look(page);
  const fixBack = s.savedFix && s.saved.includes(bigWho);
  await page.click('.savedok button'); await page.waitForTimeout(400); s = await look(page);
  check(fixBack && s.name === bigWho && s.fixing && !s.saved, `${lang}: Fix tapped on the restored line opens ${bigWho}'s correction (on ${s.name}, fixing ${s.fixing})`);
  await say(w.fix); await say(w.yes);
  const bt = await turnsOf(bigId);
  check(bt.length === 2 && bt[1].corrects === bt[0].id && bt[1].values.savings === 300, `${lang}: that correction points to ${bigWho}'s first entry`);
  s = await look(page);
  if (s.done) { await say(w.yes); }
  // skip then reload
  s = await look(page); const skipped = s.name;
  await say(w.skip); s = await look(page); const after = s.name;
  await reload(); s = await look(page);
  check(after !== skipped && s.name === after, `${lang}: reload after skipping ${skipped} resumes on ${after}`);
  // finish all turns
  for (let i = 0; i < 40; i++) { s = await look(page); if (s.scr !== 'turn') break; await say(w.yes); }
  const tAll = (await entries(page)).filter((e) => e.type === 'turn');
  const per = {}; for (const e of tAll) if (!e.corrects) per[e.member] = (per[e.member] ?? 0) + 1;
  check(s.scr === 'loan' && Object.keys(per).length === 11 && Object.values(per).every((n) => n === 1), `${lang}: every member saved once (${Object.keys(per).length}), skipped one included`);
  // loan read-back (decide) and pend, reload each
  await say(w.loan); s = await look(page);
  const dec = s.decide;
  await reload(); s = await look(page);
  check(dec && s.scr === 'loan' && !s.decide && !(await entries(page)).some((e) => e.type === 'loan'), `${lang}: reload at the loan decision saves no loan`);
  await say(w.loan); await say(w.give); s = await look(page);
  const pend = s.pend;
  await reload(); s = await look(page);
  check(pend && !s.pend && !(await entries(page)).some((e) => e.type === 'loan'), `${lang}: reload at the loan read-back saves no loan`);
  // switch question, reload
  await say(w.loan); await say(w.other); s = await look(page);
  const sw = s.pills >= 2 || /Lakshmi/.test(s.readback);
  await reload(); s = await look(page);
  check(sw && !s.decide && !(await entries(page)).some((e) => e.type === 'loan'), `${lang}: reload at the loan switch question saves nothing`);
  await say(w.loan); await say(w.give); await say(w.yes);
  const loans = (await entries(page)).filter((e) => e.type === 'loan');
  check(loans.length === 1 && loans[0].member === 'm1' && loans[0].values.amount === 5000, `${lang}: loan by voice after reloads: one loan`);
  await reload();
  s = await look(page);
  check(s.scr === 'loan' && (await entries(page)).filter((e) => e.type === 'loan').length === 1 && s.red === 0, `${lang}: reload after the loan keeps one loan, chain clean`);
  await page.screenshot({ path: join(out, `voice-reload-${lang}-loan.png`) });
  check(errs.length === 0, `${lang}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
};

// Back and Home while a read-back speaks or a tapped mic is open: speech stops, the mic closes, nothing is saved
const spLog = () => {
  window.__sp = [];
  const P = SpeechSynthesis.prototype, sp = P.speak, ca = P.cancel;
  P.speak = function (u) { window.__sp.push('say:' + u.text); return sp.call(this, u); };
  P.cancel = function () { window.__sp.push('cancel'); return ca.call(this); };
};
// the last thing done to speech: true when the last spoken line was cancelled after it
const cut = (page) => page.evaluate(() => { const l = window.__sp; const i = l.map((x) => x.startsWith('say:')).lastIndexOf(true); return { cut: l.slice(i + 1).includes('cancel'), last: l[i] }; });
const nav = async (browser, lang) => {
  const w = W[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  await ctx.addInitScript(spLog);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  const turns = async () => (await entries(page)).filter((e) => e.type === 'turn');
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);
  for (let i = 0; i < 30; i++) {
    const s = await look(page);
    if (s.scr === 'turn') break;
    if (s.scr === 'home') await say(w.start);
    else if (s.scr === 'roll') await say(s.name === 'Mary' ? w.absent : w.present);
    else if (s.scr === 'rollsum') await say(w.yes);
    else await page.waitForTimeout(300);
  }
  await say(w.yes); await say(w.yes); // Saraswathi saved
  await say(w.yes); // Lakshmi read-back open, then Back with no mic: the read-back stops
  await page.click('.navrow button >> nth=0'); await page.waitForTimeout(400);
  const ca = await cut(page);
  check(ca.cut, `${lang}: Lakshmi's read-back stops when Back opens Saraswathi (last: ${ca.last?.slice(0, 40)})`);
  await page.click('.navrow button >> nth=1'); await page.waitForTimeout(400);
  await say(w.yes);
  await page.click('header .hbtn >> nth=0'); await page.waitForTimeout(400);
  const ch = await cut(page);
  check(ch.cut, `${lang}: the read-back stops on Home (last: ${ch.last?.slice(0, 40)})`);
  await page.click('[data-start]'); await page.waitForTimeout(600);
  const back = await look(page);
  check(back.scr === 'turn' && back.name === 'Lakshmi', `${lang}: Home then continue goes back to Lakshmi (${back.scr} ${back.name})`);
  await say(w.yes);
  let s = await look(page);
  // mic open, Back to Saraswathi (saved), then "yes"
  await page.click('.dock .talk'); await page.waitForTimeout(200);
  const live = (await look(page)).live;
  await page.click('.navrow button >> nth=0'); await page.waitForTimeout(400);
  const a = await look(page);

  await say(w.yes);
  const b = await look(page);
  const lakA = (await turns()).filter((e) => e.member === 'm2').length;
  check(s.confirm && live && lakA === 0, `${lang}: "yes" after Back with the mic open does not save Lakshmi's read-back`);
  check(!a.live, `${lang}: mic closes when Back opens another member`);
  // back to Lakshmi with read-back open, mic open, Home, then "yes"
  for (let i = 0; i < 5 && (await look(page)).name !== 'Lakshmi'; i++) await page.click('.navrow button >> nth=1').then(() => page.waitForTimeout(300));
  if (!(await look(page)).confirm) await say(w.yes);
  await page.click('.dock .talk'); await page.waitForTimeout(200);
  await page.click('header .hbtn >> nth=0'); await page.waitForTimeout(400);
  const h = await look(page);

  await say(w.yes); await page.waitForTimeout(300);
  const lakB = (await turns()).filter((e) => e.member === 'm2').length - lakA;
  const h2 = await look(page);
  check(h.scr === 'home' && lakB === 0, `${lang}: "yes" on Home after leaving with the mic open saves nothing`);
  check(!h.live, `${lang}: mic closes on Home`);
  check(errs.length === 0, `${lang}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
};

// RollCall and Loan: mic open, leave the screen, then the answer
const nav2 = async (browser, lang) => {
  const w = W[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);
  await say(w.start);
  let s = await look(page);
  await page.click('.dock .talk'); await page.waitForTimeout(200);
  await page.click('.navrow button >> nth=0'); await page.waitForTimeout(400);
  const r1 = await look(page);
  await say(w.present);
  const att = (await entries(page)).filter((e) => e.type === 'attendance').length;
  check(s.scr === 'roll' && att === 0 && !r1.live, `${lang}: roll call answer after leaving with the mic open marks nothing`);
  await page.click('[data-start]'); await page.waitForTimeout(600);
  for (let i = 0; i < 80; i++) {
    s = await look(page);
    if (s.scr === 'loan') break;
    if (s.scr === 'home') await page.click('[data-start]').then(() => page.waitForTimeout(500));
    else if (s.scr === 'roll') await say(s.name === 'Mary' ? w.absent : w.present);
    else if (s.scr === 'rollsum' || s.scr === 'turn') await say(w.yes);
    else await page.waitForTimeout(300);
  }
  await say(w.loan); await say(w.give); s = await look(page);
  await page.click('.dock .talk'); await page.waitForTimeout(200);
  await page.click('.navrow button >> nth=0'); await page.waitForTimeout(400);
  const l1 = await look(page);
  await say(w.yes); await page.waitForTimeout(300);
  const loans = (await entries(page)).filter((e) => e.type === 'loan').length;
  check(s.pend && loans === 0 && !l1.live, `${lang}: "yes" after leaving the loan read-back with the mic open gives no loan`);
  await say(w.loan); s = await look(page);
  await page.click('.dock .talk'); await page.waitForTimeout(200);
  await page.click('button.secondary:has(svg path[d^="M9 14 4 9"])', { timeout: 5000 }); await page.waitForTimeout(400);
  const c1 = await look(page);
  await say(w.give); const c2 = await look(page); await say(w.yes);
  const loans2 = (await entries(page)).filter((e) => e.type === 'loan');
  check(s.decide && loans2.length === loans && !c2.pend, `${lang}: "give" after Choose other with the mic open gives no loan`);
  check(errs.length === 0, `${lang}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
};

// App switch or a phone call: the page goes hidden (visibilitychange or pagehide) with the mic open, while a
// read-back speaks or with a question open. The mic closes, speech stops, an answer typed while hidden saves
// nothing, and after coming back the next answer works.
const away = async (browser, lang) => {
  const w = W[lang];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 760 } });
  await ctx.addInitScript(spLog);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const box = 'form.sim input';
  const say = async (t) => { await page.fill(box, t); await page.press(box, 'Enter'); await page.waitForTimeout(700); };
  const count = async (type) => (await entries(page)).filter((e) => e.type === type).length;
  const vis = (hidden, how) => page.evaluate(([hidden, how]) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    if (how === 'vis') document.dispatchEvent(new Event('visibilitychange'));
    else window.dispatchEvent(new PageTransitionEvent(hidden ? 'pagehide' : 'pageshow', { persisted: true }));
  }, [hidden, how]);
  // goes away, types the answer while away, comes back
  const trip = async (how, answer, mic) => {
    if (mic) { await page.click('.dock .talk'); await page.waitForTimeout(200); }
    const open = (await look(page)).live;
    await vis(true, how); await page.waitForTimeout(300);
    const gone = await look(page); const sp = await cut(page);
    await say(answer);
    await vis(false, how); await page.waitForTimeout(300);
    return { open, gone, sp, back: await look(page) };
  };
  await page.goto(base + '?sim&lang=' + lang);
  await page.waitForSelector(box); await page.waitForTimeout(800);
  await say(w.start);
  // RollCall: mic open, then the roll question speaking
  let s = await look(page);
  let t = await trip('vis', w.present, true);
  check(t.open && !t.gone.live && (await count('attendance')) === 0 && t.back.name === s.name && !t.back.live,
    `${lang}: roll call, mic open, app hidden: mic closes, "${w.present}" while hidden marks nothing`);
  await say(w.present);
  check((await count('attendance')) === 1, `${lang}: roll call answer after coming back marks ${s.name}`);
  s = await look(page);
  t = await trip('page', w.present, false);
  check(t.sp.cut && (await count('attendance')) === 1 && t.back.name === s.name, `${lang}: roll call question stops speaking on pagehide, nothing marked`);
  await say(w.present);
  for (let i = 0; i < 30; i++) {
    s = await look(page);
    if (s.scr === 'turn') break;
    if (s.scr === 'roll') await say(s.name === 'Mary' ? w.absent : w.present);
    else if (s.scr === 'rollsum') await say(w.yes);
    else await page.waitForTimeout(300);
  }
  // Turn: read-back speaking, then mic open at the read-back, then the big-amount question with the mic open
  await say(w.yes); s = await look(page);
  t = await trip('page', w.yes, false);
  check(s.confirm && t.sp.cut && (await count('turn')) === 0 && t.back.confirm && t.back.name === s.name,
    `${lang}: turn read-back stops speaking on pagehide, "${w.yes}" while hidden saves nothing`);
  t = await trip('vis', w.yes, true);
  check(t.open && !t.gone.live && (await count('turn')) === 0 && t.back.confirm && !t.back.live,
    `${lang}: turn read-back, mic open, app hidden: mic closes, nothing saved`);
  await say(w.yes);
  check((await count('turn')) === 1, `${lang}: "${w.yes}" after coming back saves ${s.name}`);
  s = await look(page);
  await say(w.big);
  t = await trip('vis', w.yes, true);
  check(t.open && t.back.confirm && /50,000/.test(t.back.readback) && (await count('turn')) === 1 && t.back.name === s.name && !t.back.live,
    `${lang}: big-amount question, mic open, app hidden: question stays, nothing answered`);
  await say(w.yes);
  check((await count('turn')) === 2 && (await entries(page)).filter((e) => e.type === 'turn').at(-1).values.savings === 50000, `${lang}: "${w.yes}" after coming back answers the question`);
  for (let i = 0; i < 40; i++) { if ((await look(page)).scr !== 'turn') break; await say(w.yes); }
  // Loan: decision speaking, read-back with the mic open, switch question with the mic open
  await say(w.loan); s = await look(page);
  t = await trip('vis', w.give, false);
  check(s.decide && t.sp.cut && t.back.decide && !t.back.pend, `${lang}: loan decision stops speaking when hidden, "${w.give}" while hidden does nothing`);
  await say(w.give);
  t = await trip('page', w.yes, true);
  check(t.open && !t.gone.live && (await count('loan')) === 0 && t.back.pend && !t.back.live, `${lang}: loan read-back, mic open, pagehide: no loan given`);
  await say(w.no);
  await say(w.loan); await say(w.other); s = await look(page);
  t = await trip('vis', w.yes, true);
  check(t.open && !t.gone.live && t.back.pills >= 2 && (await count('loan')) === 0, `${lang}: loan switch question, mic open, app hidden: question stays, nothing taken`);
  await say(w.no); await say(w.give); await say(w.yes);
  const loans = (await entries(page)).filter((e) => e.type === 'loan');
  check(loans.length === 1 && loans[0].member === 'm1', `${lang}: loan by voice after coming back: one loan for Saraswathi`);
  check(errs.length === 0, `${lang}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
};

let browser;
try {
  await up();
  browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
  for (const lang of (process.env.LANGS || 'te,en,hi').split(',')) { await run(browser, lang); await nav(browser, lang); await nav2(browser, lang); await away(browser, lang); }
} catch (e) {
  check(false, 'run: ' + (e?.message ?? e));
} finally {
  await browser?.close().catch(() => {});
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
