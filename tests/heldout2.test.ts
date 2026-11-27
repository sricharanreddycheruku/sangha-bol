import { describe, expect, it } from 'vitest';
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseNumber, parseUtterance, type Cmd, type Field } from '../src/parser';
import { sampleGroup } from '../src/sample';
import heldout2 from './heldout2/heldout2.json';

// Held-out set 2: written without running the parser and never used to tune it.
// It is a measurement, not a gate: the test prints the pass rate and does not fail on a low score.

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
      // a spoken correction arrives as a correction; apply it as the app does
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

describe('held-out set 2', () => {
  it('loads and is scored', () => {
    const items = heldout2 as Item[];
    expect(items.length).toBe(125);
    const misses: string[] = [];
    const byCat: Record<string, [number, number]> = {};
    const byLang: Record<string, [number, number]> = {};
    items.forEach((it, i) => {
      const miss = check(it);
      for (const [tab, key] of [[byCat, it.cat], [byLang, it.l]] as const) {
        const row = (tab[key] ??= [0, 0]);
        row[1]++;
        if (miss === null) row[0]++;
      }
      if (miss !== null) misses.push(`  #${i + 1} [${it.cat}/${it.l}] "${it.say}": ${miss}`);
    });
    const ok = items.length - misses.length;
    const pct = (100 * ok) / items.length;
    const fmt = (t: Record<string, [number, number]>) => Object.entries(t).map(([c, [a, b]]) => `${c} ${a}/${b}`).join(', ');
    console.log(`held-out 2: ${ok}/${items.length} = ${pct.toFixed(1)}%\n  by category: ${fmt(byCat)}\n  by language: ${fmt(byLang)}${misses.length && (globalThis as any).process?.env?.HELDOUT_SHOW ? '\n' + misses.join('\n') : ''}`);
    expect(typeof pct).toBe('number');
  });
});
