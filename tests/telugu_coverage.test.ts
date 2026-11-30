import { describe, expect, it } from 'vitest';
import { hasCmd, normalise, parseLoanRequest, parseMonths, parseNumber, parseRate, parseUtterance, type Cmd, type Field } from '../src/parser';
import evalDoc from '../docs/EVAL.md?raw';

// Telugu coverage table in docs/EVAL.md: how many corpus phrases use each kind of Telugu and how many pass.
// The same checks as tests/corpus.test.ts, grouped by what the phrase contains.
type Item = { l: string; say: string; set?: string; [k: string]: any };
const files = import.meta.glob('./corpus/*.json', { eager: true, import: 'default' }) as Record<string, Item[]>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sorted = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

function passes(set: string, it: Item): boolean {
  if (set === 'numbers') return parseNumber(it.say) === it.n;
  if (set === 'turns') {
    const p = parseUtterance(it.say, it.asked as Field | undefined);
    if (!same(sorted(p.fields as Record<string, number>), sorted(it.fields))) return false;
    if (it.corrections && !same(p.corrections.map((c) => ({ from: c.from, to: c.to, ...(it.corrections.some((x: any) => x.field) ? { field: c.field } : {}) })), it.corrections)) return false;
    return (it.cmds ?? []).every((c: string) => p.cmds.includes(c as Cmd));
  }
  if (set === 'commands') return (!it.cmd || hasCmd(it.say, it.cmd as Cmd)) && !(it.not ?? []).some((c: string) => hasCmd(it.say, c as Cmd));
  if (set === 'loans') {
    if (it.kind === 'months') return parseMonths(it.say) === it.months;
    if (it.kind === 'rate') { const r = parseRate(it.say); return r !== null && Math.abs(r - it.rate) < 1e-9; }
    const r = parseLoanRequest(it.say);
    return r.amount === it.amount && r.purpose === it.purpose && (it.months === undefined || r.months === it.months) && (it.rate === undefined || r.rate === it.rate);
  }
  return true;
}

const TELUGU = /[ఀ-౿]/;
const words = (s: string) => normalise(s).split(' ').filter(Boolean);
const NUMBER_SET = new Set(['numbers']);
const MONEY = ['పొదుపు', 'podupu', 'వాయిదా', 'vaayida', 'vayida', 'కిస్తీ', 'kisthi', 'వడ్డీ', 'vaddi', 'అప్పు', 'appu', 'జరిమానా', 'jarimana', 'అసలు', 'asalu'];
// spoken and older forms the parser carries next to the textbook word
const SPOKEN = ['ఇరవయ్యి', 'ముప్పయ్యి', 'నలభయ్యి', 'యాభయ్యి', 'అరవయ్యి', 'డెబ్భయ్యి', 'ఎనభయ్యి', 'తొంభయ్యి', 'iravayyi', 'muppayyi', 'nalabhayyi', 'yabhayyi', 'aravayyi', 'debbhayyi', 'enabhayyi', 'tombhayyi',
  'ఇరువది', 'ముప్పది', 'నలుబది', 'యాబది', 'అరువది', 'డెబ్బది', 'ఎనుబది', 'తొంబది', 'iruvadi', 'muppadi', 'nalubadi', 'yaabadi', 'yabadi', 'aruvadi', 'debbadi', 'enubadi', 'tombadi',
  'నూరు', 'nooru', 'పాతిక', 'paatika', 'pathika', 'అయిదు', 'ayidu', 'నలబై', 'nalabai', 'yabai'];
const SPOKEN_RE = /ొందల|ondal/;
const ENGLISH = ['savings', 'emi', 'interest', 'loan', 'hundred', 'thousand', 'fine', 'meeting', 'balance', 'file', 'passbook', 'start', 'close', 'rupees', 'yes', 'no', 'next', 'present', 'absent', 'months', 'instalment', 'ok',
  'మీటింగ్', 'బ్యాలెన్స్', 'సేవింగ్స్', 'లోన్', 'ఫైల్', 'పాస్‌బుక్', 'పాస్బుక్', 'స్టార్ట్', 'క్లోజ్', 'ఇంట్రెస్ట్', 'ఈఎంఐ', 'హండ్రెడ్', 'ఓకే'];

export const ROWS = {
  'Number words (no digits)': (set: string, it: Item) => NUMBER_SET.has(set) && !/\d/.test(it.say),
  'Money words (podupu, vaayida, vaddi, appu, jarimana, asalu, kisthi)': (_s: string, it: Item) => words(it.say).some((w) => MONEY.some((m) => w.startsWith(m))),
  'Spoken and older forms (-ayyi, -badi, nooru, paatika, -ondalu)': (_s: string, it: Item) => words(it.say).some((w) => SPOKEN.includes(w) || SPOKEN_RE.test(w)),
  'Code-mixed with English words': (_s: string, it: Item) => it.l === 'mix' || words(it.say).some((w) => ENGLISH.includes(w)),
};

export function coverage() {
  const telugu: { set: string; it: Item }[] = [];
  for (const [path, list] of Object.entries(files)) {
    const file = path.replace('./corpus/', '').replace('.json', '');
    for (const it of list) {
      if (file === 'names' || it.set === 'names') continue;
      if (!['te', 'rom', 'mix'].includes(it.l) && !TELUGU.test(it.say)) continue;
      telugu.push({ set: it.set ?? file, it });
    }
  }
  const rows = Object.entries(ROWS).map(([name, f]) => {
    const hit = telugu.filter((x) => f(x.set, x.it));
    const pass = hit.filter((x) => passes(x.set, x.it)).length;
    return { name, count: hit.length, pass };
  });
  const all = { name: 'All Telugu phrases (script, romanised, mixed)', count: telugu.length, pass: telugu.filter((x) => passes(x.set, x.it)).length };
  return [...rows, all];
}

const line = (r: { name: string; count: number; pass: number }) => `| ${r.name} | ${r.count} | ${r.pass} | ${(100 * r.pass / r.count).toFixed(1)}% |`;

describe('Telugu coverage table', () => {
  it('every row has phrases', () => {
    for (const r of coverage()) expect(r.count, r.name).toBeGreaterThan(0);
  });
  it('docs/EVAL.md shows the counts and pass rates the corpus gives today', () => {
    const rows = coverage().map(line);
    for (const r of rows) expect(evalDoc, 'update the Telugu coverage table in docs/EVAL.md:\n' + rows.join('\n')).toContain(r);
  });
});
