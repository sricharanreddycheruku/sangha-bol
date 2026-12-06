// A small live re-run of the phrase corpus through the rules parser, for the About screen. Same checks as tests/corpus.test.ts,
// but each miss is also told apart: nothing found (the app asks again) or a wrong value read (still read back and waiting for yes).
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseNumber, parseRate, parseUtterance, paymentMember, type Cmd, type Field } from '../parser';
import { parseArrival, parseBulkRoll } from '../rollcall';
import { groupAsk } from '../groupAsk';
import { closesLoan, noneOf, saysNo, saysPrevious, saysSkip } from '../screens/turnLogic';

export type Item = { l: string; say: string; [k: string]: any };
export type Verdict = 'ok' | 'missed' | 'wrong';
export interface EvalResult { total: number; understood: number; missed: number; wrong: number }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const eq = (got: unknown, want: unknown): Verdict => (same(got, want) ? 'ok' : got === null || got === undefined || got === '' ? 'missed' : 'wrong');

// Rosters the meeting phrases name (tests/corpus/meeting.json).
const ROSTER: Record<string, string[]> = {
  te: ['Lakshmi', 'Padma', 'Saraswathi', 'Radha', 'Sujatha', 'Kavitha', 'Anasuya', 'Venkayamma'],
  hi: ['Sunita', 'Geeta', 'Rekha', 'Pooja', 'Kamla', 'Savitri', 'Meena', 'Anita'],
};
const helpers: Record<string, (s: string) => boolean> = { closeLoan: closesLoan, skip: saysSkip, undo: saysNo, previous: saysPrevious };

const checks: Record<string, (it: Item) => Verdict> = {
  numbers: (it) => eq(parseNumber(it.say), it.n),
  turns: (it) => {
    const p = parseUtterance(it.say, it.asked as Field | undefined);
    if (!same(sorted(p.fields as Record<string, number>), sorted(it.fields))) return Object.keys(p.fields).length ? 'wrong' : 'missed';
    if (it.corrections && !same(p.corrections.map((c) => ({ from: c.from, to: c.to, field: c.field })), it.corrections)) return p.corrections.length ? 'wrong' : 'missed';
    for (const c of it.cmds ?? []) if (!p.cmds.includes(c as Cmd)) return 'missed';
    return 'ok';
  },
  commands: (it) => {
    for (const c of it.not ?? []) if (hasCmd(it.say, c as Cmd)) return 'wrong';
    return !it.cmd || hasCmd(it.say, it.cmd as Cmd) ? 'ok' : 'missed';
  },
  loans: (it) => {
    if (it.kind === 'months') return eq(parseMonths(it.say), it.months);
    if (it.kind === 'rate') { const r = parseRate(it.say); return r !== null && Math.abs(r - it.rate) < 1e-9 ? 'ok' : eq(r, it.rate); }
    const r = parseLoanRequest(it.say);
    if (r.amount !== it.amount) return eq(r.amount, it.amount);
    if (r.purpose !== it.purpose) return 'wrong';
    return (it.months === undefined || r.months === it.months) && (it.rate === undefined || r.rate === it.rate) ? 'ok' : 'wrong';
  },
  names: (it) => {
    const r = matchName(it.say, it.names);
    if (r.best !== it.best) return r.best ? 'wrong' : 'missed';
    return !it.ambiguous || (r.ambiguous && it.ambiguous.every((n: string) => r.close.includes(n))) ? 'ok' : 'wrong';
  },
  roll: (it) => {
    const all = ROSTER[it.roster];
    const r = parseBulkRoll(it.say, all.map((n) => ({ id: n, name: n })), { named: true });
    if (it.ask) return !r || r.ask ? 'ok' : 'wrong';
    if (!r) return 'missed';
    const others = all.filter((n) => !it.present.includes(n) && !it.absent.includes(n));
    const present = [...it.present, ...(it.rest === 'present' ? others : [])].sort();
    const absent = [...it.absent, ...(it.rest === 'absent' ? others : [])].sort();
    return same([...r.present].sort(), present) && same([...r.absent].sort(), absent) ? 'ok' : 'wrong';
  },
  arrival: (it) => {
    const r = parseArrival(it.say, ROSTER[it.roster]);
    if (!r) return 'missed';
    return r.kind === it.kind && 'name' in r && r.name === it.name ? 'ok' : 'wrong';
  },
  ask: (it) => eq(groupAsk(it.say), it.ask),
  member: (it) => eq(paymentMember(it.say, ROSTER[it.roster]).best, it.best),
  helper: (it) => {
    if (it.fn === 'none') { const r = noneOf(it.say); return eq(r && sorted(r as Record<string, number>), sorted(it.want)); }
    return helpers[it.fn](it.say) === it.want ? 'ok' : 'wrong';
  },
  nosave: (it) => {
    const p = parseUtterance(it.say);
    return Object.keys(p.fields).length || p.corrections.length || p.loose.length ? 'wrong' : 'ok';
  },
};

/** One phrase in one set ("noisy-turns" and "meeting-turns" run the turns check). */
export const checkItem = (set: string, it: Item): Verdict => checks[set.replace(/^(noisy|meeting)-/, '')](it);

/** Every step-th phrase of each set, in order: a fixed slice, the same on every run. */
export const sliceOf = (sets: Record<string, Item[]>, step: number): Record<string, Item[]> =>
  Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, v.filter((_, i) => i % step === 0)]));

export function runEval(sets: Record<string, Item[]>): EvalResult {
  const r: EvalResult = { total: 0, understood: 0, missed: 0, wrong: 0 };
  for (const [name, items] of Object.entries(sets)) {
    for (const it of items) {
      const v = checkItem(name, it);
      r.total++;
      if (v === 'ok') r.understood++; else if (v === 'missed') r.missed++; else r.wrong++;
    }
  }
  return r;
}

/** The corpus files as the test reads them; "noisy" splits by the set each phrase names. */
export async function loadCorpus(): Promise<Record<string, Item[]>> {
  const [numbers, turns, commands, loans, names, noisy, meeting] = (await Promise.all([
    import('../../tests/corpus/numbers.json'), import('../../tests/corpus/turns.json'), import('../../tests/corpus/commands.json'),
    import('../../tests/corpus/loans.json'), import('../../tests/corpus/names.json'), import('../../tests/corpus/noisy.json'),
    import('../../tests/corpus/meeting.json'),
  ])).map((m) => m.default as Item[]);
  const sets: Record<string, Item[]> = { numbers, turns, commands, loans, names };
  for (const it of noisy) (sets[`noisy-${it.set}`] ??= []).push(it);
  for (const it of meeting) (sets[`meeting-${it.set}`] ??= []).push(it);
  return sets;
}
