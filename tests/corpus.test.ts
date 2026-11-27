import { describe, expect, it } from 'vitest';
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseNumber, parseRate, parseUtterance, type Cmd, type Field } from '../src/parser';
import numbers from './corpus/numbers.json';
import turns from './corpus/turns.json';
import commands from './corpus/commands.json';
import loans from './corpus/loans.json';
import names from './corpus/names.json';
import noisy from './corpus/noisy.json';

// Each entry is what a speaker means, written down by hand. A miss is a parser bug.
// The corpus must pass at 95% or better; every miss is printed.

type Item = { l: string; say: string; [k: string]: any };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

const checks: Record<string, (it: Item) => string | null> = {
  numbers: (it) => {
    const got = parseNumber(it.say);
    return got === it.n ? null : `number ${got}, wanted ${it.n}`;
  },
  turns: (it) => {
    const p = parseUtterance(it.say, it.asked as Field | undefined);
    if (!same(sorted(p.fields as Record<string, number>), sorted(it.fields))) return `fields ${JSON.stringify(p.fields)}, wanted ${JSON.stringify(it.fields)}`;
    if (it.corrections && !same(p.corrections.map((c) => ({ from: c.from, to: c.to, ...(it.corrections.some((x: any) => x.field) ? { field: c.field } : {}) })), it.corrections)) {
      return `corrections ${JSON.stringify(p.corrections)}, wanted ${JSON.stringify(it.corrections)}`;
    }
    for (const c of it.cmds ?? []) if (!p.cmds.includes(c as Cmd)) return `missing command ${c}`;
    return null;
  },
  commands: (it) => {
    if (it.cmd && !hasCmd(it.say, it.cmd as Cmd)) return `command ${it.cmd} not found`;
    for (const c of it.not ?? []) if (hasCmd(it.say, c as Cmd)) return `command ${c} found by mistake`;
    return null;
  },
  loans: (it) => {
    if (it.kind === 'months') {
      const m = parseMonths(it.say);
      return m === it.months ? null : `months ${m}, wanted ${it.months}`;
    }
    if (it.kind === 'rate') {
      const r = parseRate(it.say);
      return r !== null && Math.abs(r - it.rate) < 1e-9 ? null : `rate ${r}, wanted ${it.rate}`;
    }
    const r = parseLoanRequest(it.say);
    if (r.amount !== it.amount) return `amount ${r.amount}, wanted ${it.amount}`;
    if (r.purpose !== it.purpose) return `purpose "${r.purpose}", wanted "${it.purpose}"`;
    if (it.months !== undefined && r.months !== it.months) return `months ${r.months}, wanted ${it.months}`;
    if (it.rate !== undefined && r.rate !== it.rate) return `rate ${r.rate}, wanted ${it.rate}`;
    return null;
  },
  names: (it) => {
    const r = matchName(it.say, it.names);
    if (r.best !== it.best) return `best ${r.best}, wanted ${it.best}`;
    if (it.ambiguous && (!r.ambiguous || !it.ambiguous.every((n: string) => r.close.includes(n)))) return `close ${JSON.stringify(r.close)}, wanted ${JSON.stringify(it.ambiguous)}`;
    return null;
  },
};

// the noisy file mixes all kinds; each entry says which check applies in "set"
const noisySets = (noisy as Item[]).reduce<Record<string, Item[]>>((o, it) => ((o[`noisy-${it.set}`] ??= []).push(it), o), {});
const sets: Record<string, Item[]> = { numbers, turns, commands, loans, names, ...noisySets } as Record<string, Item[]>;

describe('phrase corpus', () => {
  it('is large enough', () => {
    const total = Object.values(sets).reduce((n, s) => n + s.length, 0);
    expect(total).toBeGreaterThanOrEqual(200);
  });

  it('is understood at 95% or better', () => {
    const byLang: Record<string, [number, number]> = {};
    const misses: string[] = [];
    let ok = 0, total = 0;
    const lines: string[] = [];
    for (const [name, items] of Object.entries(sets)) {
      let setOk = 0;
      for (const it of items) {
        const miss = checks[name.replace('noisy-', '')](it);
        const row = (byLang[it.l] ??= [0, 0]);
        row[1]++; total++;
        if (miss === null) { row[0]++; ok++; setOk++; } else misses.push(`  [${name}/${it.l}] "${it.say}": ${miss}`);
      }
      lines.push(`${name} ${setOk}/${items.length}`);
    }
    const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) : '-') + '%';
    console.log(`corpus accuracy ${ok}/${total} = ${pct(ok, total)}\n  sets: ${lines.join(', ')}\n  by language: ${Object.entries(byLang).map(([l, [a, b]]) => `${l} ${a}/${b}`).join(', ')}${misses.length ? '\n' + misses.join('\n') : ''}`);
    expect(ok / total).toBeGreaterThanOrEqual(0.95);
  });
});
