// Browser check of the judge's first minute and of every screen's layout. Not part of `npx vitest run`.
// Run against a served build:  node tests/e2e/judgeflow.mjs http://localhost:8080
// Env: PLAYWRIGHT_CORE, CHROME (as the other e2e scripts), BROWSER=webkit (Playwright WebKit instead of Chromium), OUT (folder for screenshots), LANGS (default "te hi en").
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const baseArg = process.argv[2];
if (!baseArg) { console.log('usage: node tests/e2e/judgeflow.mjs <baseUrl>'); process.exit(2); }
const base = baseArg.endsWith('/') ? baseArg : baseArg + '/';
const pwPath = process.env.PLAYWRIGHT_CORE || '/home/sricharan_eddy/sangha-bol-buildtest/node_modules/playwright-core';
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const out = process.env.OUT || join(tmpdir(), 'sangha-judgeflow');
mkdirSync(out, { recursive: true });
const LANGS = (process.env.LANGS || 'te hi en').split(/\s+/).filter(Boolean);
const { chromium, webkit } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (name, ok, why = '') => { console.log(ok ? `PASS ${name}` : `FAIL ${name}: ${why}`); if (!ok) failed++; return ok; };

const fakeSpeech = () => {
  window.__recs = [];
  window.__spoken = [];
  class Rec {
    start() { this.live = true; window.__recs.push(this); }
    stop() { if (!this.live) return; this.live = false; setTimeout(() => this.onend?.(), 0); }
    abort() { this.live = false; }
  }
  window.webkitSpeechRecognition = Rec;
  window.__hear = (text) => {
    const r = window.__recs.filter((x) => x.live).pop();
    if (!r) return false;
    r.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: true })] });
    r.live = false; r.onend?.();
    return true;
  };
  const voices = ['te-IN', 'hi-IN', 'en-IN'].map((l) => ({ lang: l, name: 'Fake ' + l, voiceURI: 'fake-' + l, localService: true, default: false }));
  const synth = {
    speaking: false, pending: false, onvoiceschanged: null,
    getVoices: () => voices, addEventListener() {}, removeEventListener() {}, pause() {}, resume() {},
    cancel() { synth.speaking = false; },
    speak(u) {
      const item = { text: u.text };
      window.__spoken.push(item);
      synth.speaking = true;
      setTimeout(() => u.onstart?.(), 10);
      setTimeout(() => { if (window.__spoken[window.__spoken.length - 1] !== item) return; synth.speaking = false; u.onend?.(); }, 200);
    },
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
  window.Audio = class { constructor(src) { this.src = src; } play() { setTimeout(() => this.onended?.(), 50); return Promise.resolve(); } pause() {} };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.lang = ''; this.rate = 1; this.pitch = 1; this.voice = null; } };
};

const W = {
  te: { all: 'అందరూ వచ్చారు', wait: 'అందరూ వచ్చారు ఆగండి', yes: 'సరే', off: 'పొదుపు వంద వడ్డీ డెబ్బై', latin: 'podupu vanda', script: /[ఀ-౿]/ },
  hi: { all: 'सब हाज़िर हैं', wait: 'सब हाज़िर हैं रुको', yes: 'हाँ', off: 'बचत सौ ब्याज सत्तर', latin: 'bachat sau', script: /[ऀ-ॿ]/ },
  en: { all: 'all present', wait: 'all present wait', yes: 'yes', off: 'savings 100 interest 70', latin: '', script: /[A-Za-z]/ },
  // the seven added languages: phrases from tests/languages.test.ts; no wait word is listed for them
  bn: { all: 'সবাই আছি', yes: 'হ্যাঁ', off: 'সঞ্চয় একশো সুদ সত্তর', latin: '' },
  mr: { all: 'सगळे हजर', yes: 'हो', off: 'बचत शंभर व्याज सत्तर', latin: '' },
  ta: { all: 'எல்லோரும் வந்தார்கள்', yes: 'ஆம்', off: 'சேமிப்பு நூறு வட்டி எழுபது', latin: '' },
  kn: { all: 'ಎಲ್ಲರೂ ಬಂದರು', yes: 'ಹೌದು', off: 'ಉಳಿತಾಯ ನೂರು ಬಡ್ಡಿ ಎಪ್ಪತ್ತು', latin: '' },
  od: { all: 'ସମସ୍ତେ ଆସିଛନ୍ତି', yes: 'ହଁ', off: 'ସଞ୍ଚୟ ଶହେ ସୁଧ ସତୁରି', latin: '' },
  ml: { all: 'എല്ലാവരും വന്നു', yes: 'അതെ', off: 'സമ്പാദ്യം നൂറ് പലിശ എഴുപത്', latin: '' },
  gu: { all: 'બધા આવ્યા', yes: 'હા', off: 'બચત સો વ્યાજ સિત્તેર', latin: '' },
};

const browser = process.env.BROWSER === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
const errs = [];
const open = async (w, h, locale = 'en-US') => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', locale });
  await ctx.addInitScript(fakeSpeech);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page };
};
const live = (page) => page.evaluate(() => window.__recs.some((x) => x.live)).catch(() => false);
// seeded ?screen= pages run with simulated speech, so their words go through the typed box (same path as the mic)
const hear = async (page, text) => {
  if (new URL(page.url()).searchParams.has('screen')) {
    await page.waitForTimeout(400);
    if (!(await page.locator('form.sim input').count())) {
      const more = page.locator('.dock [data-more]');
      if (await more.count()) await more.first().click();
      await page.locator('.dock button[aria-label]:has(svg)').filter({ hasText: /Type/ }).first().click().catch(() => {});
    }
    await page.locator('form.sim input').fill(text);
    await page.locator('form.sim input').press('Enter');
    await page.waitForTimeout(900);
    return true;
  }
  for (let i = 0; i < 40 && !(await live(page)); i++) {
    if (i === 10) await page.locator('.talk:visible').first().click().catch(() => {});
    await page.waitForTimeout(100);
  }
  const ok = await page.evaluate((t) => window.__hear(t), text).catch(() => false);
  await page.waitForTimeout(900);
  return ok;
};
const spoken = (page) => page.evaluate(() => window.__spoken.map((x) => x.text)).catch(() => []);
const entries = (page) => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('sangha-bol');
  rq.onsuccess = () => { const db = rq.result; const g = db.transaction('log').objectStore('log').getAll(); g.onsuccess = () => { db.close(); res(g.result); }; };
  rq.onerror = () => res([]);
})).catch(() => []);
const where = (page) => page.evaluate(() => (document.querySelector('section.turn') ? 'turn' : document.querySelector('.row.answer') ? 'roll' : document.querySelector('.namechips') ? 'rollsum' : document.querySelector('[data-start]') ? 'home' : 'other'));

// layout faults on the screen as shown: words split across lines, controls under the panel, mic controls
const layout = (page) => page.evaluate(() => {
  const broken = [];
  const walker = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !el.offsetParent || getComputedStyle(el).visibility === 'hidden') continue;
    const text = n.textContent;
    const re = /[^\s/·,–-]{4,}/gu;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
      if (tops.size > 1) broken.push(m[0]);
    }
  }
  const dock = document.querySelector('.dockin');
  const dr = dock?.getBoundingClientRect();
  const micPath = document.querySelector('.talk svg path')?.getAttribute('d');
  // the "speak the notes" button on Close listens for the notes only, so it is not a second talk button
  const mics = micPath ? [...document.querySelectorAll('button, a')].filter((b) => b.offsetParent && !b.closest('[data-testid="aob"]') && [...b.querySelectorAll('svg path')].some((p) => p.getAttribute('d') === micPath)).length : 0;
  const panel = [...(document.querySelector('.drow')?.children ?? [])].flatMap((c) => (c.classList.contains('dact') ? [...c.children] : [c])).filter((x) => x.offsetParent).length;
  return { broken: [...new Set(broken)], dockH: dr ? dr.height : 0, vh: innerHeight, mics, panel };
});
// scrolled to the end: the last thing on the screen ends above the panel
const clearOfPanel = (page) => page.evaluate(async () => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  await new Promise((r) => setTimeout(r, 150));
  const dock = document.querySelector('.dockin')?.getBoundingClientRect();
  if (!dock) return { ok: true, gap: 0 };
  const els = [...document.querySelectorAll('main button, main input, main select, main .readback, main h1, main .bigname, main p')].filter((e) => e.offsetParent && !e.closest('.dock, .side:not(.always)') && !e.closest('details:not([open]) > :not(summary)'))
    // only what shares the panel's columns can sit under it; a side column scrolls in its own box
    .filter((e) => { const r = e.getBoundingClientRect(); return r.right > dock.left && r.left < dock.right; });
  const low = Math.max(...els.map((e) => e.getBoundingClientRect().bottom));
  window.scrollTo(0, 0);
  return { ok: low <= dock.top + 1, gap: Math.round(dock.top - low) };
});

const SCREENS = ['home', 'setup', 'rollcall', 'turn', 'loan', 'close', 'records', 'reports', 'about', 'speechtest'];
try {
  // a4: the browser language picks the first visit's language, anything else gets the spoken picker
  for (const [locale, want] of [['en-US', 'en'], ['hi-IN', 'hi'], ['te-IN', null], ['ta-IN', null]]) {
    const { ctx, page } = await open(360, 740, locale);
    // a line can come from the server's voice cache instead of the phone's voice, so both count as said
    const server = [];
    page.on('request', (r) => { if (r.url().includes('/api/tts')) { try { server.push(JSON.parse(r.postData() || '{}').text || ''); } catch { /* not json */ } } });
    await page.goto(base); await page.waitForTimeout(1500);
    const st = await page.evaluate(() => ({ lang: document.documentElement.lang, picker: !!document.querySelector('.firstlang'), names: [...document.querySelectorAll('[data-firstlang]')].map((b) => b.textContent.trim()) }));
    if (want) check(`a4 ${locale} browser opens in ${want}`, st.lang === want && !st.picker, JSON.stringify(st));
    else {
      let said = '';
      for (let t = 0; t < 10; t++) {
        said = [...server, ...(await spoken(page))].join(' ');
        if (/తెలుగు|భాష/.test(said) && /भाषा/.test(said) && /language/i.test(said)) break;
        await page.waitForTimeout(500);
      }
      check(`a4 ${locale} browser gets the 3-language picker, spoken`, st.picker && st.names.length === 3 && /తెలుగు|భాష/.test(said) && /भाषा/.test(said) && /language/i.test(said), JSON.stringify(st) + ' said: ' + said.slice(0, 120));
      await page.screenshot({ path: join(out, `firstlang-${locale}.png`) });
      await page.locator('[data-firstlang="hi"]').click(); await page.waitForTimeout(500);
      const after = await page.evaluate(() => ({ lang: document.documentElement.lang, picker: !!document.querySelector('.firstlang') }));
      check(`a4 ${locale} picking Hindi closes the picker`, after.lang === 'hi' && !after.picker, JSON.stringify(after));
    }
    await ctx.close();
  }

  for (const lang of LANGS) {
    const L = W[lang];
    // a5: first heard take on Home in Latin letters is caught on Home, with Chrome and keypad offered
    if (L.latin) {
      const { ctx, page } = await open(360, 740);
      await page.goto(base + '?lang=' + lang); await page.waitForTimeout(1200);
      await page.locator('.talk').first().click();
      await hear(page, L.latin);
      const st = await page.evaluate(() => ({ card: document.querySelector('[data-miccheck]')?.dataset.miccheck, chrome: !!document.querySelector('[data-chrome]'), keypad: !!document.querySelector('[data-keypad]'), home: !!document.querySelector('[data-start]') }));
      check(`a5 ${lang} Latin letters caught on Home with Chrome and keypad`, st.card === 'latin' && st.chrome && st.keypad && st.home, JSON.stringify(st));
      await page.screenshot({ path: join(out, `miccheck-latin-${lang}-360.png`) });
      await page.locator('[data-keypad]').click(); await page.waitForTimeout(300);
      check(`a5 ${lang} keypad offer switches to keypad`, !(await page.locator('.talk').count()), 'mic still shown');
      await ctx.close();
    }

    // a2 + a1: all present goes to the first turn; an off-due turn takes at most 2 replies
    if (L.wait) {
      const { ctx, page } = await open(360, 740);
      await page.goto(base + '?screen=rollcall&lang=' + lang); await page.waitForTimeout(1500);
      await hear(page, L.wait);
      check(`a2 ${lang} "wait" stays on the roll call`, ['roll', 'rollsum'].includes(await where(page)), await where(page));
      await ctx.close();
    }
    {
      const { ctx, page } = await open(360, 740);
      await page.goto(base + '?screen=rollcall&lang=' + lang); await page.waitForTimeout(1500);
      await hear(page, L.all);
      await page.waitForTimeout(800);
      const scr = await where(page);
      const said = (await spoken(page)).slice(-3).join(' | ');
      check(`a2 ${lang} "all present" opens the first turn with no extra yes`, scr === 'turn', `${scr}; said: ${said.slice(0, 160)}`);
      if (scr === 'turn') {
        const name = await page.locator('.bigname').textContent();
        const before = (await entries(page)).filter((e) => e.type === 'turn').length;
        let replies = 0;
        await hear(page, L.off); replies++;
        const rb = await page.locator('.readback').first().textContent().catch(() => '');
        await page.screenshot({ path: join(out, `turn-readback-${lang}-360.png`) });
        await hear(page, L.yes); replies++;
        const saved = (await entries(page)).filter((e) => e.type === 'turn');
        check(`a1 ${lang} off-due turn saved in ${replies} replies, one read-back`, saved.length === before + 1 && replies <= 2, `${name}: read-back "${rb}" saved ${saved.length - before}`);
        const lay = await layout(page);
        check(`a8 ${lang} one mic on a turn and 3 panel controls`, lay.mics === 1 && lay.panel === 3, JSON.stringify(lay));
      }
      await ctx.close();
    }

    // every screen at 360x740 and 1366x768: one mic at most, no split words, nothing under the panel
    for (const [w, h] of [[360, 740], [1366, 768]]) {
      for (const scr of SCREENS) {
        const { ctx, page } = await open(w, h);
        await page.goto(base + `?screen=${scr}&lang=${lang}`); await page.waitForTimeout(1300);
        if (scr === 'turn') await hear(page, L.off);
        const lay = await layout(page);
        const clear = await clearOfPanel(page);
        await page.screenshot({ path: join(out, `${scr}-${lang}-${w}.png`) });
        check(`${scr} ${lang} ${w}: no word split across lines`, lay.broken.length === 0, lay.broken.slice(0, 6).join(', '));
        check(`${scr} ${lang} ${w}: at most one mic`, lay.mics <= 1, String(lay.mics));
        if (lay.dockH) check(`${scr} ${lang} ${w}: nothing left under the panel`, clear.ok, `gap ${clear.gap}px`);
        if (w === 360 && lay.dockH && ['home', 'turn'].includes(scr)) check(`a9 ${scr} ${lang}: panel ${Math.round((lay.dockH / lay.vh) * 100)}% of the screen`, lay.dockH / lay.vh <= 0.24, `${lay.dockH}px`);
        if (scr === 'turn' && w === 1366) {
          const two = await page.evaluate(() => { const a = document.querySelector('.turn .pane')?.getBoundingClientRect(); const b = document.querySelector('.turn .side')?.getBoundingClientRect(); return a && b && b.width > 0 ? { left: Math.round(a.left), right: Math.round(b.left), top: Math.round(b.top) } : null; });
          check(`a10 turn ${lang} 1366: card left, live ledger right`, !!two && two.right > two.left + 300, JSON.stringify(two));
        }
        await ctx.close();
      }
    }
  }
  check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
} finally {
  await browser.close().catch(() => {});
}
if (failed === 0) console.log('JUDGEFLOW_OK');
process.exit(failed ? 1 : 0);
