import { describe, expect, it } from 'vitest';
import { hasCmd, parseNumber, parseUtterance, paymentMember, type Cmd, type Field } from '../src/parser';
import { parseArrival, parseBulkRoll } from '../src/rollcall';
import { groupAsk } from '../src/groupAsk';
import { closesLoan, noneOf, saysNo, saysPrevious, saysSkip } from '../src/screens/turnLogic';
import meeting from './corpus/meeting.json';

// Real meeting phrasings: confirm and deny, corrections, payments, roll call, numbers, meeting control,
// fillers, and the basics of the seven added languages. Each entry says which check applies in "set".

type Item = { l: string; say: string; set: string; [k: string]: any };
const items = meeting as Item[];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const ROSTER: Record<string, string[]> = {
  te: ['Lakshmi', 'Padma', 'Saraswathi', 'Radha', 'Sujatha', 'Kavitha', 'Anasuya', 'Venkayamma'],
  hi: ['Sunita', 'Geeta', 'Rekha', 'Pooja', 'Kamla', 'Savitri', 'Meena', 'Anita'],
};
const members = (r: string) => ROSTER[r].map((n) => ({ id: n, name: n }));

const helpers: Record<string, (s: string) => boolean> = {
  closeLoan: closesLoan, skip: saysSkip, undo: saysNo, previous: saysPrevious,
};

const checks: Record<string, (it: Item) => string | null> = {
  numbers: (it) => {
    const got = parseNumber(it.say);
    return got === it.n ? null : `number ${got}, wanted ${it.n}`;
  },
  turns: (it) => {
    const p = parseUtterance(it.say, it.asked as Field | undefined);
    if (!same(sorted(p.fields as Record<string, number>), sorted(it.fields))) return `fields ${JSON.stringify(p.fields)}, wanted ${JSON.stringify(it.fields)}`;
    if (it.corrections && !same(p.corrections.map((c) => ({ from: c.from, to: c.to, field: c.field })), it.corrections)) {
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
  roll: (it) => {
    const all = ROSTER[it.roster];
    const r = parseBulkRoll(it.say, members(it.roster), { named: true });
    if (it.ask) return !r || r.ask ? null : `marked ${JSON.stringify(r)}, wanted a question`;
    if (!r) return 'not read as a roll call';
    const others = all.filter((n) => !it.present.includes(n) && !it.absent.includes(n));
    const present = [...it.present, ...(it.rest === 'present' ? others : [])].sort();
    const absent = [...it.absent, ...(it.rest === 'absent' ? others : [])].sort();
    return same([...r.present].sort(), present) && same([...r.absent].sort(), absent)
      ? null : `present ${r.present} absent ${r.absent}, wanted present ${present} absent ${absent}`;
  },
  arrival: (it) => {
    const r = parseArrival(it.say, ROSTER[it.roster]);
    return r && r.kind === it.kind && 'name' in r && r.name === it.name ? null : `arrival ${JSON.stringify(r)}, wanted ${it.kind} ${it.name}`;
  },
  ask: (it) => {
    const r = groupAsk(it.say);
    return r === it.ask ? null : `asked ${r}, wanted ${it.ask}`;
  },
  member: (it) => {
    const r = paymentMember(it.say, ROSTER[it.roster]);
    return r.best === it.best ? null : `member ${r.best}, wanted ${it.best}`;
  },
  helper: (it) => {
    if (it.fn === 'none') {
      const r = noneOf(it.say);
      return same(r && sorted(r as Record<string, number>), sorted(it.want)) ? null : `none ${JSON.stringify(r)}, wanted ${JSON.stringify(it.want)}`;
    }
    return helpers[it.fn](it.say) === it.want ? null : `${it.fn} gave ${!it.want}`;
  },
  nosave: (it) => {
    const p = parseUtterance(it.say);
    return Object.keys(p.fields).length || p.corrections.length || p.loose.length ? `heard money ${JSON.stringify(p.fields)} ${JSON.stringify(p.loose)}` : null;
  },
};

// The two ways a read-back is confirmed on the turn screen (Turn.tsx): a bare yes from the parser while
// waiting at the read-back, or hasCmd yes with no "no" and no amount in the sentence.
function confirms(text: string): boolean {
  const p = parseUtterance(text);
  const noAmount = !Object.keys(p.fields).length && !p.corrections.length && !p.loose.length;
  return noAmount && (p.cmds.includes('yes') || (hasCmd(text, 'yes') && !saysNo(text)));
}

describe('meeting phrase corpus', () => {
  it('has the real meeting phrasings', () => {
    expect(items.length).toBeGreaterThanOrEqual(600);
    for (const it of items) expect(checks[it.set], it.say).toBeTypeOf('function');
  });

  it('is understood at 95% or better', () => {
    const byLang: Record<string, [number, number]> = {};
    const misses: string[] = [];
    for (const it of items) {
      const miss = checks[it.set](it);
      const row = (byLang[it.l] ??= [0, 0]);
      row[1]++;
      if (miss) misses.push(`[${it.set}/${it.l}] "${it.say}": ${miss}`);
      else row[0]++;
    }
    const ok = items.length - misses.length;
    console.log(`meeting corpus ${ok}/${items.length}`, Object.entries(byLang).map(([l, [a, b]]) => `${l} ${a}/${b}`).join(', '));
    if (misses.length) console.log(misses.join('\n'));
    expect(ok / items.length).toBeGreaterThanOrEqual(0.95);
  });

  it('saves only on a plain yes: no other phrase confirms a read-back', () => {
    const isYes = (it: Item) => it.set === 'commands' && it.cmd === 'yes';
    const wrong = items.filter((it) => !isYes(it) && confirms(it.say)).map((it) => `${it.set}/${it.l} "${it.say}"`);
    expect(wrong).toEqual([]);
    const yeses = items.filter(isYes);
    expect(yeses.filter((it) => confirms(it.say)).length / yeses.length).toBeGreaterThanOrEqual(0.95);
  });
});
