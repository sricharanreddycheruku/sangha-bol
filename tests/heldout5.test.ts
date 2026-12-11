// Fifth held-out set: typed phrases in Telugu, Hindi and English (native, romanised and mixed) that are not in any other set.
import { expect, it } from 'vitest';
import { hasCmd, isLoanRequest, parseLoanRequest, parseMonths, parseRate, parseUtterance, type Cmd } from '../src/parser';
import { parseArrival } from '../src/rollcall';
import { saysPrevious, saysSkip, saysUndo } from '../src/screens/turnLogic';
import phrases from './heldout5/heldout5.json';

const NAMES = ['Padma', 'Lakshmi', 'Mary', 'Rani'];

it('scores the new typed phrases', () => {
  expect(new Set(phrases.map(({ say }) => say)).size).toBe(phrases.length);
  expect(phrases.length).toBeGreaterThanOrEqual(300);
  const misses: string[] = [];
  for (const row of phrases as any[]) {
    let actual: unknown;
    let expected: unknown = true;
    switch (row.cat) {
      case 'turn': {
        const parsed = parseUtterance(row.say);
        const fields = { ...parsed.fields };
        for (const c of parsed.corrections) if (c.field) fields[c.field] = c.to;
        actual = Object.entries(fields).sort();
        expected = Object.entries(row.fields ?? {}).sort();
        break;
      }
      case 'nopay': {
        // nothing may be saved: no field above zero
        const parsed = parseUtterance(row.say);
        actual = Object.values(parsed.fields).every((v) => !v);
        break;
      }
      case 'loan': {
        const { amount, purpose, months } = parseLoanRequest(row.say);
        actual = [isLoanRequest(row.say), amount, row.purpose && purpose, row.months && months];
        expected = [true, row.amount, row.purpose, row.months];
        break;
      }
      case 'months': actual = parseMonths(row.say); expected = row.months; break;
      case 'rate': {
        const r = parseRate(row.say);
        actual = r === null ? null : Math.round(r * 1e6) / 1e6;
        expected = row.rate;
        break;
      }
      case 'cmd': actual = hasCmd(row.say, row.cmd as Cmd); break;
      case 'arrival': actual = JSON.stringify(parseArrival(row.say, NAMES)); expected = JSON.stringify({ kind: row.kind, name: row.name }); break;
      case 'undo': actual = saysUndo(row.say); break;
      case 'skip': actual = saysSkip(row.say); break;
      case 'prev': actual = saysPrevious(row.say); break;
      case 'notyes': actual = !hasCmd(row.say, 'yes'); break;
    }
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      misses.push(`[${row.cat}] ${row.say} | ${JSON.stringify(actual)} | expected ${JSON.stringify(expected)}`);
    }
  }
  const passed = phrases.length - misses.length;
  console.log(`Held-out 5: ${passed}/${phrases.length} (${(100 * passed / phrases.length).toFixed(1)}%)`);
  if (misses.length) console.log(misses.join('\n'));
  expect(passed / phrases.length).toBeGreaterThanOrEqual(0.98);
});
