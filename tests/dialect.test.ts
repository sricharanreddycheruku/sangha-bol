import { describe, expect, it } from 'vitest';
import { hasCmd, parseLoanRequest, parseMonths, parseUtterance, type Cmd, type Field } from '../src/parser';
import dev from './dialect/te_dialects.json';
import held from './dialect/te_dialects_heldout.json';

// Telugu phrases tagged by region, written before the parser was fixed for them.
// The held-out file was never read while fixing; its floor is separate.

type Item = { region: string; kind: string; l: string; say: string; [k: string]: any };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

const check = (it: Item): string | null => {
  switch (it.kind) {
    case 'turn': {
      const p = parseUtterance(it.say, it.asked as Field | undefined);
      return same(sorted(p.fields as Record<string, number>), sorted(it.fields)) ? null : `fields ${JSON.stringify(p.fields)}, wanted ${JSON.stringify(it.fields)}`;
    }
    case 'correction': {
      const p = parseUtterance(it.say);
      const got = p.corrections.map((c) => ({ from: c.from, to: c.to }));
      return same(got, it.corrections) ? null : `corrections ${JSON.stringify(got)}, wanted ${JSON.stringify(it.corrections)}`;
    }
    case 'cmd':
      return hasCmd(it.say, it.cmd as Cmd) ? null : `command ${it.cmd} not found`;
    case 'months': {
      const m = parseMonths(it.say);
      return m === it.months ? null : `months ${m}, wanted ${it.months}`;
    }
    default: {
      const r = parseLoanRequest(it.say);
      if (r.amount !== it.amount) return `amount ${r.amount}, wanted ${it.amount}`;
      if (r.purpose !== it.purpose) return `purpose "${r.purpose}", wanted "${it.purpose}"`;
      if (it.months !== undefined && r.months !== it.months) return `months ${r.months}, wanted ${it.months}`;
      return null;
    }
  }
};

const score = (items: Item[]) => {
  const byRegion: Record<string, [number, number]> = {};
  const misses: string[] = [];
  let ok = 0;
  for (const it of items) {
    const miss = check(it);
    const row = (byRegion[it.region] ??= [0, 0]);
    row[1]++;
    if (miss === null) { row[0]++; ok++; } else misses.push(`  [${it.region}/${it.kind}] "${it.say}": ${miss}`);
  }
  const pct = (a: number, b: number) => ((100 * a) / b).toFixed(1) + '%';
  const text = `${ok}/${items.length} = ${pct(ok, items.length)}; ` + Object.entries(byRegion).map(([r, [a, b]]) => `${r} ${a}/${b} (${pct(a, b)})`).join(', ');
  return { ok, total: items.length, text, misses, byRegion };
};

const DEV_FLOOR = 0.9;
const HELD_FLOOR = 0.9;

describe('Telugu dialect phrases', () => {
  it('has at least 150 dev phrases and 4 regions plus two mixes', () => {
    expect((dev as Item[]).length).toBeGreaterThanOrEqual(150);
    expect(new Set((dev as Item[]).map((i) => i.region)).size).toBe(6);
  });

  it('dev set meets its floor, per region reported', () => {
    const s = score(dev as Item[]);
    console.log(`dialect dev ${s.text}${s.misses.length ? '\n' + s.misses.join('\n') : ''}`);
    expect(s.ok / s.total).toBeGreaterThanOrEqual(DEV_FLOOR);
  });

  it('held-out set meets its floor, per region reported', () => {
    const s = score(held as Item[]);
    console.log(`dialect held-out ${s.text}`);
    expect(s.ok / s.total).toBeGreaterThanOrEqual(HELD_FLOOR);
  });
});
