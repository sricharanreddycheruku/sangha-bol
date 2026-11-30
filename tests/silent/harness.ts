// Silent-error eval. Seeded recognizer errors over the typed corpus: does a wrong amount or name get
// saved without anyone hearing it? Compares no read-back, read-all and read-back gated by a risk score.
// The listener catching a wrong line that is read aloud is an assumption, not measured with real users.
import { chooseAlternative, matchName, type Field, type Parsed } from '../../src/parser';
import turns from '../corpus/turns.json';
import names from '../corpus/names.json';

export type Level = 'low' | 'mid' | 'high';
/** chance that any one word of one recognizer guess is damaged */
export const LEVELS: Record<Level, number> = { low: 0.1, mid: 0.2, high: 0.35 };
export const GUESSES = 5;
export const SEEDS = 4;
/** a money line saved wrong costs as much as this many extra read-backs when tuning */
export const SILENT_COST = 10;
/** share of members who pay less than due on one field (the rest pay exactly what is due) */
export const SHORT_SHARE = 0.3;

/** What she owes: what the corpus line says she paid, except a seeded share who paid half of one field. */
export function dueOf(paid: Partial<Record<Field, number>>, r: () => number): Partial<Record<Field, number>> {
  const due = { ...paid };
  if (r() < SHORT_SHARE) {
    const keys = Object.keys(due) as Field[];
    const f = keys[Math.floor(r() * keys.length)];
    due[f] = due[f]! * 2;
  }
  return due;
}

/** What a risk score sees for one utterance. */
export interface RiskInput {
  kind: 'turn' | 'name';
  alts: string[];
  chosen: string;
  parsed?: Parsed;
  due: Partial<Record<Field, number>>;
  /** for names: the member list and the name picked */
  names?: string[];
  best?: string | null;
}
/** 0 = sure, 1 = likely wrong. Read back when risk >= threshold. */
export type RiskFn = (x: RiskInput) => number;

const fieldsKey = (f: Partial<Record<Field, number>>) => JSON.stringify(Object.entries(f).sort());

/** Baseline risk used until the app has its own: guesses that disagree, amounts off the due, words not understood. */
export const baselineRisk: RiskFn = (x) => {
  if (x.kind === 'name') {
    const agree = x.alts.filter((a) => matchName(a, x.names!).best === x.best).length / x.alts.length;
    const exact = x.best !== null && x.chosen.trim().toLowerCase() === x.best!.toLowerCase();
    return Math.max(1 - agree, exact ? 0 : 0.3);
  }
  const p = x.parsed!;
  const key = fieldsKey(p.fields);
  const agree = x.alts.filter((a) => fieldsKey(chooseAlternative([a], x.due).parsed.fields) === key).length / x.alts.length;
  const offDue = (Object.keys(x.due) as Field[]).some((f) => p.fields[f] !== x.due[f]) || (Object.keys(p.fields) as Field[]).some((f) => x.due[f] === undefined);
  return Math.max(1 - agree, offDue ? 0.5 : 0, p.words.length ? 0.3 : 0);
};

// sound-alike number words a recognizer swaps, both ways
const PAIRS: [string, string][] = [
  ['డెబ్బై', 'తొంభై'], ['యాభై', 'అరవై'], ['ఇరవై', 'ముప్పై'], ['నలభై', 'ఎనభై'], ['ఐదు', 'ఆరు'], ['రెండు', 'మూడు'], ['వంద', 'వెయ్యి'],
  ['debbai', 'tombhai'], ['yabhai', 'aravai'], ['iravai', 'muppai'], ['nalabhai', 'enabhai'], ['aidu', 'aaru'], ['rendu', 'moodu'], ['vanda', 'veyyi'],
  ['सत्तर', 'सत्रह'], ['पचास', 'पच्चीस'], ['साठ', 'सात'], ['सौ', 'हज़ार'], ['sattar', 'satrah'], ['pachas', 'pachchis'], ['sau', 'hazaar'],
  ['seventy', 'seventeen'], ['fifty', 'fifteen'], ['thirty', 'thirteen'], ['forty', 'fourteen'], ['sixty', 'sixteen'], ['hundred', 'thousand'],
];
const SWAP = new Map<string, string>(PAIRS.flatMap(([a, b]) => [[a, b], [b, a]]));

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number said with one zero lost or added, as when "70" is heard as "700". */
const zeroSlip = (d: string, r: () => number) => (d.length > 1 && d.endsWith('0') && r() < 0.5 ? d.slice(0, -1) : d + '0');

/** One damaged guess of a turn: number words swapped for sound-alikes, digits with a zero slip, words dropped. */
export function damageTurn(text: string, p: number, r: () => number): string {
  const out: string[] = [];
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    if (r() >= p) { out.push(raw); continue; }
    const w = raw.replace(/[,.?!]$/, '');
    const tail = raw.slice(w.length);
    const swap = SWAP.get(w.toLowerCase());
    if (swap && r() < 0.7) out.push(swap + tail);
    else if (/^\d+$/.test(w) && r() < 0.7) out.push(zeroSlip(w, r) + tail);
    // else the word is dropped
  }
  return out.join(' ');
}

/** One damaged guess of a name: another member's name, or the end of the name cut off. */
export function damageName(text: string, list: string[], p: number, r: () => number): string {
  if (r() >= p * 2) return text;
  if (r() < 0.6) {
    const others = list.filter((n) => n.toLowerCase() !== text.toLowerCase());
    return others[Math.floor(r() * others.length)];
  }
  return text.slice(0, Math.max(2, text.length - 2));
}

export type Outcome = 'right' | 'wrong' | 'asked';
export interface Trial { item: number; half: 'tune' | 'test'; level: Level; kind: 'turn' | 'name'; outcome: Outcome; input: RiskInput }

type TurnItem = { say: string; fields: Partial<Record<Field, number>>; corrections?: unknown };
type NameItem = { say: string; names: string[]; best: string | null; ambiguous?: string[] };

/** Every trial, seeded, so the same code gives the same numbers. Items alternate between the two halves. */
const made = new Map<number, Trial[]>();
export function trials(guesses = GUESSES): Trial[] {
  if (made.has(guesses)) return made.get(guesses)!;
  const out: Trial[] = [];
  const tItems = (turns as TurnItem[]).filter((t) => !t.corrections && Object.keys(t.fields ?? {}).length);
  const nItems = (names as NameItem[]).filter((n) => n.best && !n.ambiguous);
  let item = 0;
  for (const level of Object.keys(LEVELS) as Level[]) {
    const p = LEVELS[level];
    item = 0;
    for (const t of tItems) {
      const half = item % 2 === 0 ? 'tune' : 'test';
      for (let s = 0; s < SEEDS; s++) {
        const r = rng(item * 1000 + s * 10 + Object.keys(LEVELS).indexOf(level));
        const alts = Array.from({ length: guesses }, () => damageTurn(t.say, p, r));
        const due = dueOf(t.fields, r);
        const c = chooseAlternative(alts, due, undefined, []);
        const input: RiskInput = { kind: 'turn', alts, chosen: c.text, parsed: c.parsed, due };
        const unsure = c.ambiguous || c.parsed.doubt.length || !Object.keys(c.parsed.fields).length || c.parsed.loose.length;
        const outcome: Outcome = unsure ? 'asked' : fieldsKey(c.parsed.fields) === fieldsKey(t.fields) ? 'right' : 'wrong';
        out.push({ item, half, level, kind: 'turn', outcome, input });
      }
      item++;
    }
    for (const n of nItems) {
      const half = item % 2 === 0 ? 'tune' : 'test';
      for (let s = 0; s < SEEDS; s++) {
        const r = rng(item * 1000 + s * 10 + Object.keys(LEVELS).indexOf(level));
        const alts = Array.from({ length: guesses }, () => damageName(n.say, n.names, p, r));
        const m = matchName(alts[0], n.names);
        const input: RiskInput = { kind: 'name', alts, chosen: alts[0], due: {}, names: n.names, best: m.best };
        const outcome: Outcome = !m.best || m.ambiguous ? 'asked' : m.best === n.best ? 'right' : 'wrong';
        out.push({ item, half, level, kind: 'name', outcome, input });
      }
      item++;
    }
  }
  made.set(guesses, out);
  return out;
}

export type Policy = 'none' | 'all' | 'gated';
export interface Score { n: number; asked: number; saved: number; wrong: number; readBacks: number; silent: number }

/** Silent = saved wrong and never read aloud. Asked = the app asked again or asked the secretary to pick. */
const riskCache = new WeakMap<RiskFn, WeakMap<RiskInput, number>>();
const riskOf = (risk: RiskFn, x: RiskInput) => {
  if (!riskCache.has(risk)) riskCache.set(risk, new WeakMap());
  const c = riskCache.get(risk)!;
  if (!c.has(x)) c.set(x, risk(x));
  return c.get(x)!;
};

export function score(list: Trial[], policy: Policy, risk: RiskFn = baselineRisk, threshold = 0.5): Score {
  const s: Score = { n: list.length, asked: 0, saved: 0, wrong: 0, readBacks: 0, silent: 0 };
  for (const t of list) {
    if (t.outcome === 'asked') { s.asked++; continue; }
    s.saved++;
    const wrong = t.outcome === 'wrong';
    if (wrong) s.wrong++;
    const read = policy === 'all' || (policy === 'gated' && riskOf(risk, t.input) >= threshold);
    if (read) s.readBacks++;
    else if (wrong) s.silent++;
  }
  return s;
}

export const GRID = Array.from({ length: 21 }, (_, i) => i / 20);

/** Threshold with the lowest cost (silent errors x SILENT_COST + read-backs) on the tuning half; ties go to the safer, lower one. */
export function tune(list: Trial[], risk: RiskFn = baselineRisk): number {
  let best = 0, bestCost = Infinity;
  for (const th of GRID) {
    const s = score(list, 'gated', risk, th);
    const cost = s.silent * SILENT_COST + s.readBacks;
    if (cost < bestCost) { bestCost = cost; best = th; }
  }
  return best;
}

const per100 = (x: number, n: number) => (n ? (100 * x) / n : 0).toFixed(1);

/** Markdown rows for docs/EVAL.md: one kind, tuned on the tuning half, frozen, scored once on the test half. */
export function report(risk: RiskFn = baselineRisk, guesses = GUESSES, kind: 'turn' | 'name' = 'turn'): { threshold: number; rows: string[]; all: Trial[] } {
  const all = trials(guesses).filter((t) => t.kind === kind);
  const threshold = tune(all.filter((t) => t.half === 'tune'), risk);
  const test = all.filter((t) => t.half === 'test');
  const rows = ['| Noise | Utterances | Asked again | Saved wrong | No read-back: silent | Read all: read-backs | Gated: read-backs | Gated: silent |', '|---|---|---|---|---|---|---|---|'];
  for (const level of [...Object.keys(LEVELS), 'all'] as (Level | 'all')[]) {
    const l = level === 'all' ? test : test.filter((t) => t.level === level);
    const none = score(l, 'none'), every = score(l, 'all'), gated = score(l, 'gated', risk, threshold);
    rows.push(`| ${level} | ${l.length} | ${per100(none.asked, l.length)}% | ${per100(none.wrong, l.length)}% | ${none.silent} (${per100(none.silent, l.length)}%) | ${every.readBacks} | ${gated.readBacks} | ${gated.silent} (${per100(gated.silent, l.length)}%) |`);
  }
  return { threshold, rows, all };
}
