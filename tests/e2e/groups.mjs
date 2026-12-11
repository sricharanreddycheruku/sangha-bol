// Browser check of several groups on one phone. Not part of `npx vitest run`.
// Run after `npm run build`:  node tests/e2e/groups.mjs [baseUrl]
// Steps: make group A; Settings > New group makes group B in its own books (A is not replaced); a banner says so;
// Settings lists A with an Open button; the all-groups table has both rows and a total; Open A brings A back with
// its members; a reload stays on A. Env: PLAYWRIGHT_CORE, CHROME, OUT as in the other checks.
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

const base = (process.argv[2] || 'http://localhost:8080').replace(/\/?$/, '/');
const pwPath = process.env.PLAYWRIGHT_CORE || join(homedir(), 'node_modules/playwright-core');
const chrome = process.env.CHROME || join(homedir(), '.cache/ms-playwright/chromium-1254/chrome-linux64/chrome');
const out = resolve(process.env.OUT || tmpdir());
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)(pwPath);

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; return ok; };

async function makeGroup(page, name, members) {
  await page.locator('#gname').fill(name);
  for (const m of members) { await page.locator('#madd').fill(m); await page.locator('#madd').press('Enter'); }
  await page.locator('button.primary.yes').click();
}
const settings = (page) => page.getByRole('button', { name: /Settings/ }).first().click();

let page;
const browser = await chromium.launch({ executablePath: chrome, args: ['--headless', '--mute-audio'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 860 } });
  page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));

  await page.goto(base + '?screen=setup&lang=en');
  await page.locator('#gname').waitFor({ timeout: 15000 });
  await makeGroup(page, 'Lotus SHG', ['Asha', 'Bina', 'Chitra']);
  await page.getByText('Lotus SHG').first().waitFor({ timeout: 10000 });
  check(true, 'group A made');

  await page.goto(base + '?lang=en');
  await settings(page);
  check(await page.locator('.groupswitch').count() === 0, 'no group list while only one group is here');
  await page.getByRole('button', { name: /New group/ }).first().click();
  await page.locator('#gname').waitFor({ timeout: 10000 });
  await makeGroup(page, 'Rose SHG', ['Divya', 'Esha']);
  await page.waitForURL(/[^?]*$/, { timeout: 15000 });
  await page.getByText('Rose SHG').first().waitFor({ timeout: 15000 });
  check(await page.getByText(/New group saved separately/).count() > 0, 'banner says the new group was added');
  check(!/added=1/.test(page.url()), 'the added flag is cleared from the address');

  await settings(page);
  const sw = page.locator('.groupswitch');
  await sw.waitFor({ timeout: 10000 });
  check(await sw.getByText('Lotus SHG').count() === 1 && await sw.getByText('Rose SHG').count() === 1, 'Settings lists both groups');
  await page.locator('[data-allgroups]').click();
  await page.locator('table.allgroups').waitFor({ timeout: 10000 });
  const rows = await page.locator('table.allgroups tbody tr').count();
  const total = (await page.locator('table.allgroups tfoot tr td').first().textContent())?.trim();
  check(rows === 2, `all-groups table has 2 rows (${rows})`);
  check(total === '5', `total members 5 (${total})`);
  await page.screenshot({ path: join(out, 'groups-all.png'), fullPage: true });

  await sw.locator('li', { hasText: 'Lotus SHG' }).getByRole('button').click();
  await page.waitForLoadState('load');
  await page.getByText('Lotus SHG').first().waitFor({ timeout: 15000 });
  check(true, 'Open brings group A back');
  await page.reload();
  await page.getByText('Lotus SHG').first().waitFor({ timeout: 15000 });
  check(await page.getByText('Rose SHG').count() === 0, 'a reload stays on group A');
  await settings(page);
  const openB = page.locator('.groupswitch li', { hasText: 'Rose SHG' }).getByRole('button');
  await openB.first().waitFor({ timeout: 10000 }).catch(() => {});
  check(await openB.count() === 1, 'group B still listed with Open');
  check(!errs.length, 'no page errors ' + errs.join(' | '));
} catch (e) {
  check(false, 'run: ' + e.message.split('\n')[0]);
  await page?.screenshot({ path: join(out, 'groups-fail.png'), fullPage: true });
} finally {
  await browser.close();
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
