// One whole meeting on the live screen, by voice, the way a mentor would see it. Not part of `npx vitest run`.
// Usage: node tests/e2e/live.mjs <baseUrl> <te|hi|en> [width height]     (serve a build at baseUrl first)
// The phone's recogniser and voice are faked: window.__hear(text) gives the open recogniser one final result.
// Env: PLAYWRIGHT_CORE, CHROME; OUT for screenshots (default: a temp folder).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [base, lang, w = '360', h = '760'] = process.argv.slice(2);
if (!base || !['te', 'hi', 'en'].includes(lang)) { console.log('usage: node tests/e2e/live.mjs <baseUrl> <te|hi|en> [width height]'); process.exit(2); }
const out = join(process.env.OUT || tmpdir(), 'live');
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
let failed = 0;
const check = (name, ok, why = '') => { console.log(ok ? `PASS ${name}` : `FAIL ${name}: ${why}`); if (!ok) failed++; };

const W = {
  en: { start: 'start meeting', all: 'everyone is present', two: 'Padma savings 80 Mary savings 70', fix: 'no, 75', due: 'how much does Lakshmi owe', junk: 'the weather is nice today', left: 'who is left',
    loan: 'give Anjamma a loan of 3000 for 6 months', no: 'no', typed: 'Rani savings 100', close: 'close the meeting', yes: 'yes' },
  te: { start: 'మీటింగ్ మొదలుపెట్టు', all: 'అందరూ వచ్చారు', two: 'పద్మ పొదుపు ఎనభై మేరీ పొదుపు డెబ్బై', fix: 'కాదు డెబ్బై ఐదు', due: 'లక్ష్మి ఎంత కట్టాలి', junk: 'ఈ రోజు వర్షం పడింది', left: 'ఇంకా ఎవరు మిగిలారు',
    loan: 'అంజమ్మకి మూడు వేలు అప్పు ఆరు నెలలు', no: 'కాదు', typed: 'రాణి పొదుపు వంద', close: 'మీటింగ్ ముగింపు', yes: 'సరే' },
  hi: { start: 'मीटिंग शुरू करो', all: 'सब हाज़िर हैं', two: 'पद्मा बचत अस्सी मैरी बचत सत्तर', fix: 'नहीं पचहत्तर', due: 'लक्ष्मी को कितना देना है', junk: 'आज बारिश हुई थी', left: 'कौन बाकी है',
    loan: 'अंजम्मा को तीन हज़ार का कर्ज दो छह महीने', no: 'नहीं', typed: 'रानी बचत सौ', close: 'मीटिंग खत्म करो', yes: 'हाँ' },
}[lang];

const fake = () => {
  const recs = [];
  window.__spoken = [];
  class Rec {
    start() { this.live = true; recs.push(this); }
    stop() { if (this.live) { this.live = false; setTimeout(() => this.onend?.(), 0); } }
    abort() { this.live = false; }
  }
  window.webkitSpeechRecognition = window.SpeechRecognition = Rec;
  window.__open = () => recs.some((r) => r.live);
  window.__hear = (text) => {
    const r = recs.filter((x) => x.live).pop();
    if (!r) return false;
    (r.all ??= []).push(Object.assign([{ transcript: text }], { isFinal: true }));
    r.onresult?.({ results: r.all });
    return true;
  };
  const synth = { speaking: false, pending: false, getVoices: () => ['te-IN', 'hi-IN', 'en-IN'].map((l) => ({ lang: l, name: l, voiceURI: l, localService: true })),
    addEventListener() {}, removeEventListener() {}, pause() {}, resume() {}, cancel() { synth.speaking = false; },
    speak(u) { window.__spoken.push(u.text); synth.speaking = true; setTimeout(() => u.onstart?.(), 10); setTimeout(() => { synth.speaking = false; u.onend?.(); }, 200); } };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.Audio = class { constructor(s) { this.src = s; } play() { window.__spoken.push('clip'); setTimeout(() => this.onplaying?.(), 10); setTimeout(() => this.onended?.(), 200); return Promise.resolve(); } pause() {} };
};

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--headless', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, serviceWorkers: 'block' });
await ctx.addInitScript(fake);
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
let n = 0;
const shot = (name) => page.screenshot({ path: join(out, `${lang}-${w}-${String(++n).padStart(2, '0')}-${name}.png`) });
const log = () => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('sangha-bol');
  rq.onsuccess = () => { const g = rq.result.transaction('log').objectStore('log').getAll(); g.onsuccess = () => { rq.result.close(); res(g.result); }; };
}));
const text = (sel) => page.locator(sel).first().textContent({ timeout: 1000 }).then((s) => s.trim(), () => '');
const say = async (words) => {
  await page.waitForFunction(() => window.__open(), null, { timeout: 5000 }).catch(() => {});
  const ok = await page.evaluate((t) => window.__hear(t), words);
  await page.waitForTimeout(2600);
  return ok;
};
// nothing on the live screen may be cut off at the edge or covered by the row below it
const fits = async (where) => {
  const bad = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.live-stage > *')].filter((e) => getComputedStyle(e).position !== 'fixed' && e.offsetParent).map((e) => [e.className.split(' ')[0] || e.tagName, e.getBoundingClientRect(), e]);
    const bad = [];
    rows.forEach(([name, r, e], i) => {
      if (r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1) bad.push(name + ' off screen');
      if (i && r.top < rows[i - 1][1].bottom - 1) bad.push(name + ' over ' + rows[i - 1][0]);
      if (e.scrollWidth > e.clientWidth + 1) bad.push(name + ' too wide');
    });
    const list = document.querySelector('.live-member-list')?.getBoundingClientRect();
    if (list && list.height < 60) bad.push('member list only ' + Math.round(list.height) + 'px');
    return bad;
  });
  check('layout ' + where, !bad.length, bad.join(', '));
};

try {
  await page.goto(`${base}?lang=${lang}`);
  await page.waitForSelector('[data-start]', { timeout: 15000 });
  await page.waitForTimeout(900);
  await shot('home');
  if (!(await page.evaluate(() => window.__open()))) await page.locator('.home-voice').first().click().catch(() => {});
  await page.waitForTimeout(900);
  await say(W.start);
  if (!(await page.locator('.live-screen').count())) { check('meeting started by voice', false, 'still on Home'); await page.locator('[data-start]').click(); await page.waitForTimeout(1500); }
  else check('meeting started by voice', true);
  await page.waitForTimeout(800);
  check('mic is open without another tap', await page.evaluate(() => window.__open()));
  await shot('live'); await fits('empty');
  await say(W.all);
  check('everyone present', (await page.locator('.live-mark.present').count()) === 12);
  await shot('present');
  const savings = async () => (await log()).filter((e) => e.type === 'turn').reduce((o, e) => ({ ...o, [e.member]: e.values.savings }), {});
  await say(W.two);
  let size;
  let got = await savings();
  check('two payments in one breath', got.m3 === 80 && got.m10 === 70, JSON.stringify(got));
  const how = await text('.live-how');
  check('shows how it was saved, with the seal code', /[0-9A-Z]{3}-[0-9A-Z]{3}/.test(how), how || 'no line');
  if (!(await page.locator('.live-proof').count())) await page.locator('.live-how').click();
  check('steps show paid against due', /80 .*100/.test(await text('.live-proof-row')), await text('.live-proof'));
  await shot('saved'); await fits('saved');
  size = (await log()).length;
  await page.locator('[data-tamper]').click();
  await page.waitForTimeout(400);
  check('a changed number is caught, the book stays as it was', (await page.locator('.live-proof .is-caught').count()) === 1 && (await log()).length === size && (await savings()).m10 === 70, await text('.live-proof p'));
  await shot('caught'); await fits('caught');
  if (+w < 1100) await page.locator('.live-proof-close').click();
  await say(W.fix);
  got = await savings();
  check('correction changes the last payment only', got.m3 === 80 && got.m10 === 75, JSON.stringify(got));
  size = (await log()).length;
  await say(W.due);
  check('balance question is answered', /\d/.test(await text('.live-answer')), await text('.live-answer'));
  await shot('balance'); await fits('balance');
  await say(W.junk);
  await say(W.left);
  await shot('left'); await fits('left');
  check('questions and room talk save nothing', (await log()).length === size);
  await say(W.loan);
  check('a loan asks first', (await page.locator('.live-choices button').count()) >= 2 && (await log()).length === size, await text('.live-answer'));
  check('the loan is 3,000 for 6 months', /3,000/.test(await text('.live-answer')) && /(^|\D)6(\D|$)/.test(await text('.live-answer')), await text('.live-answer'));
  await shot('loan'); await fits('loan');
  await say(W.no);
  check('no means no loan', !(await log()).slice(size).some((e) => e.type === 'loan' && e.values.decision === 'given'));
  await ctx.setOffline(true);
  await page.waitForTimeout(600);
  if (!(await page.locator('.live-keyboard-panel').count())) await page.locator('.live-keyboard-toggle').click();
  await page.waitForTimeout(400);
  await shot('typing'); await fits('typing');
  const box = page.locator('.live-keyboard-panel input');
  await box.fill(W.typed); await box.press('Enter');
  await page.waitForTimeout(2500);
  check('typed payment saves with no network', (await savings()).m9 === 100);
  await ctx.setOffline(false);
  if (await page.locator('.live-keyboard-panel').count()) await page.locator('.live-keyboard-toggle').click();
  await say(W.close);
  check('closing asks first', (await page.locator('.live-choices button').count()) >= 2, await text('.live-answer'));
  await shot('close');
  await say(W.yes);
  await page.waitForTimeout(1500);
  check('meeting closed with a receipt code', /[0-9A-Z]{3}-[0-9A-Z]{3}/.test(await text('.live-receipt')));
  await shot('end');
  check('no raw text on screen', !/\{[a-z]+\}|undefined|NaN/.test(await page.locator('body').innerText()));
} catch (e) { check('run', false, e.message); await shot('crash').catch(() => {}); }
check('no page errors', !errs.length, errs.join('; '));
await browser.close();
console.log(failed ? `${failed} failed` : `LIVE_OK ${lang}`, out);
process.exit(failed ? 1 : 0);
