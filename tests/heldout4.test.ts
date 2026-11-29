// Second new held-out set (120 typed phrases), written with the parser-ai work.
import { expect, it } from 'vitest';
import { hasCmd, isLoanRequest, parseLoanRequest, parseUtterance, type Cmd } from '../src/parser';
import phrases from './heldout4/heldout4.json';

it('scores 120 new typed phrases', () => {
  expect(phrases).toHaveLength(120);
  expect(new Set(phrases.map(({ say }) => say)).size).toBe(120);
  const misses: string[] = [];
  for (const row of phrases) {
    let actual: unknown;
    let expected: unknown;
    if (row.cat === 'turn') {
      const parsed = parseUtterance(row.say);
      const fields = { ...parsed.fields };
      for (const c of parsed.corrections) if (c.field) fields[c.field] = c.to;
      actual = Object.entries(fields).sort();
      expected = Object.entries(row.fields ?? {}).sort();
    } else if (row.cat === 'loan') {
      const { amount, purpose, months } = parseLoanRequest(row.say);
      actual = [isLoanRequest(row.say), amount, row.purpose && purpose, row.months && months];
      expected = [true, row.amount, row.purpose, row.months];
    } else {
      actual = hasCmd(row.say, row.cmd as Cmd);
      expected = true;
    }
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      misses.push(`${row.say} | ${JSON.stringify(actual)} | expected ${JSON.stringify(expected)}`);
    }
  }
  const passed = phrases.length - misses.length;
  console.log(`Held-out 4: ${passed}/${phrases.length} (${(100 * passed / phrases.length).toFixed(1)}%)`);
  if (misses.length) console.log(misses.join('\n'));
  expect(passed).toBeGreaterThanOrEqual(119);
});
