import { describe, expect, it } from 'vitest';
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseNumber, parseUtterance, type Cmd, type Field } from '../src/parser';
import { sampleGroup } from '../src/sample';
import heldout from './heldout/heldout.json';

// Held-out phrases, written before the parser fixes and never used to tune it.
// Split rule: inside each category, the 1st, 3rd, 5th... item is "dev" (used to find bugs),
// the 2nd, 4th, 6th... item is "test" (scored once, at the end).
// The test-half floor below is the measured score rounded down to 5%, so it cannot be tuned quietly.

type Item = { cat: string; l: string; say: string; [k: string]: any };
const NAMES = sampleGroup().members.map((m) => m.name);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

const check = (it: Item): string | null => {
  switch (it.cat) {
    case 'number': {
      const got = parseNumber(it.say);
      return got === it.n ? null : `number ${got}, wanted ${it.n}`;
    }
    case 'turn': {
      const p = parseUtterance(it.say, it.asked as Field | undefined);
      // a spoken correction ("hundred, no, two hundred") arrives as a correction; apply it as the app does
      for (const c of p.corrections) if (c.field) (p.fields as Record<string, number>)[c.field] = c.to;
      return same(sorted(p.fields as Record<string, number>), sorted(it.fields)) ? null : `fields ${JSON.stringify(p.fields)}, wanted ${JSON.stringify(it.fields)}`;
    }
    case 'months': {
      const m = parseMonths(it.say);
      return m === it.months ? null : `months ${m}, wanted ${it.months}`;
    }
    case 'loan': {
      const r = parseLoanRequest(it.say);
      if (r.amount !== it.amount) return `amount ${r.amount}, wanted ${it.amount}`;
      if (it.months !== undefined && r.months !== it.months) return `months ${r.months}, wanted ${it.months}`;
      if (it.purpose !== undefined && r.purpose !== it.purpose) return `purpose "${r.purpose}", wanted "${it.purpose}"`;
      return null;
    }
    case 'cmd': {
      const hit = (it.is_ as string[]).some((c) => hasCmd(it.say, c as Cmd));
      if (!hit) return `none of ${it.is_.join('/')} found`;
      for (const c of it.not ?? []) if (hasCmd(it.say, c as Cmd)) return `command ${c} found by mistake`;
      return null;
    }
    default: {
      const best = matchName(it.say, NAMES).best;
      return best === it.best ? null : `best ${best}, wanted ${it.best}`;
    }
  }
};

const split = (half: 'dev' | 'test') => {
  const seen: Record<string, number> = {};
  return (heldout as Item[]).filter((it) => ((seen[it.cat] = (seen[it.cat] ?? -1) + 1) % 2 === 0) === (half === 'dev'));
};

// measured on the test half after the fixes: 89 of 89 (see docs/EVAL.md); rounded down to 5% that is 100%
const TEST_FLOOR = 1;

describe('held-out set', () => {
  for (const half of ['dev', 'test'] as const) {
    it(`${half} half`, () => {
      const items = split(half);
      const misses: string[] = [];
      const byCat: Record<string, [number, number]> = {};
      let ok = 0;
      for (const it of items) {
        const miss = check(it);
        const row = (byCat[it.cat] ??= [0, 0]);
        row[1]++;
        if (miss === null) { ok++; row[0]++; } else misses.push(`  [${it.cat}/${it.l}] "${it.say}": ${miss}`);
      }
      const pct = ((100 * ok) / items.length).toFixed(1);
      console.log(`held-out ${half}: ${ok}/${items.length} = ${pct}%\n  ${Object.entries(byCat).map(([c, [a, b]]) => `${c} ${a}/${b}`).join(', ')}${misses.length && (half === 'dev' || (globalThis as any).process?.env?.HELDOUT_SHOW) ? '\n' + misses.join('\n') : ''}`);
      if (half === 'test') expect(ok / items.length).toBeGreaterThanOrEqual(TEST_FLOOR);
    });
  }
});
