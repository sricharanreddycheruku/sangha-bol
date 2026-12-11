// Prints docs/deck.html to docs/deck.pdf (960 x 540 pt landscape pages) with headless Chromium.
//   PLAYWRIGHT_CORE=/path/to/playwright-core CHROME=/path/to/chrome node scripts/deck-pdf.mjs
// Also reports any slide whose text runs past its box or past the slide edge; exits 1 if one does.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = path.join(root, 'docs', 'deck.html');
const pdf = path.join(root, 'docs', 'deck.pdf');

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(pathToFileURL(html).href);
await page.evaluate(() => document.fonts.ready);

const problems = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll('.slide').forEach((slide, i) => {
    const s = slide.getBoundingClientRect();
    const foot = slide.querySelector('.foot');
    const limit = foot ? foot.getBoundingClientRect().top : s.bottom;
    for (const el of slide.querySelectorAll('*')) {
      if (el === foot || foot?.contains(el) || el.closest('svg')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.right > s.right - 20 || r.bottom > limit - 2) out.push(`slide ${i + 1}: <${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 50)}" ends past the slide`);
      if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflow !== 'visible') out.push(`slide ${i + 1}: <${el.tagName.toLowerCase()}> clips its text`);
    }
  });
  return [...new Set(out)];
});

// 960 x 540 pt pages, like the earlier deck: the 960 x 540 px slides drawn at 4/3.
await page.pdf({ path: pdf, width: '1280px', height: '720px', scale: 4 / 3, printBackground: true });
const slides = await page.locator('.slide').count();
await browser.close();

console.log(`${slides} slides -> ${path.relative(root, pdf)}`);
for (const p of problems) console.log('OVERFLOW ' + p);
process.exit(problems.length ? 1 : 0);
