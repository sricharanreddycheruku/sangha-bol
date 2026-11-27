// Rules only against rules + AI backup, on our own typed sentences (sentences.json).
// Runs the same rule steps each screen runs, and asks the AI backup exactly where the screen would.
//   npx vite-node tests/ai_live/live.ts             rules only
//   API=http://localhost:8080 npx vite-node tests/ai_live/live.ts   rules + AI through that server
// The server holds the Sarvam key; this script never sees it.
import data from './sentences.json';
import { chooseAlternative, correctAtConfirm, hasCmd, parseLoanSentence, setMemberNames } from '../../src/parser';
import { applyUtterance, loneToDue, namedIn, onlyDue } from '../../src/screens/turnLogic';
import { namedRoll, parseBulkRoll } from '../../src/rollcall';
import { aiRescue, correctionMiss, resetSarvam, type AiContext, type AiField } from '../../src/sarvam';
import type { TurnValues } from '../../src/ledger';

interface Case { id: string; group: 'miss' | 'control' | 'asked'; mode: 'turn' | 'rollcall' | 'loan'; lang: 'te' | 'hi' | 'en'; stage?: 'confirm' | 'idle'; member?: string; text: string; expect: Record<string, unknown> }
const set = data as unknown as { members: string[]; due: Record<AiField, number>; cases: Case[] };
const names = set.members;
const roster = names.map((n, i) => ({ id: 'm' + i, name: n }));
const idName = (id: string) => roster.find((m) => m.id === id)!.name;
setMemberNames(names);

const CHIPS = [
  { f: 'savings' as const, pf: 'savings' as const }, { f: 'principal' as const, pf: 'instalment' as const },
  { f: 'interest' as const, pf: 'interest' as const }, { f: 'fine' as const, pf: 'fine' as const },
];
const due: TurnValues = { savings: set.due.savings, principal: set.due.instalment, interest: set.due.interest, fine: set.due.fine };
const asFields = (v: TurnValues) => ({ savings: v.savings, instalment: v.principal, interest: v.interest, fine: v.fine });

type Out = Record<string, unknown> | null; // null: the screen would ask again

// the member named first takes the sentence, as on the Turn screen; two close names are asked, not scored here
function turnRules(text: string, current: string): { out: Out; corrections: number } {
  const best = chooseAlternative([text], {});
  const p = loneToDue(correctAtConfirm(best.parsed, undefined), onlyDue(set.due));
  if (best.ambiguous || p.doubt.length || p.loose.length || p.fields.loan !== undefined) return { out: null, corrections: p.corrections.length };
  if (!p.corrections.length && !Object.keys(p.fields).length) return { out: null, corrections: 0 };
  const r = applyUtterance({ ...due }, p.fields, p.corrections, CHIPS);
  const named = namedIn(p.words.join(' '), names, []);
  const member = named?.kind === 'present' ? named.name : current;
  return { out: r.kind === 'ok' ? { member, ...asFields({ ...due, ...r.h }) } : null, corrections: p.corrections.length };
}
function rollRules(text: string, current: string): Out {
  const b = parseBulkRoll(text, roster, {}) ?? namedRoll(text, roster);
  if (b && !b.ask) return { absent: b.absent.map(idName), present: b.present.map(idName) };
  if (hasCmd(text, 'present')) return { absent: [], present: [current] };
  if (hasCmd(text, 'absent')) return { absent: [current], present: [] };
  return null;
}
function loanRules(text: string): Out {
  const r = parseLoanSentence(text, names);
  if (!r.name) return null;
  return { member: r.name, amount: r.amount ?? null, months: r.months ?? null };
}

const want = (c: Case): Record<string, unknown> => {
  if (c.mode === 'turn') return { member: c.member, ...asFields(due), ...c.expect };
  if (c.mode === 'rollcall') return { absent: [...(c.expect.absent as string[])].sort(), present: [...(c.expect.present as string[])].sort() };
  return c.expect;
};
const norm = (c: Case, o: Out) => (o && c.mode === 'rollcall' ? { absent: [...(o.absent as string[])].sort(), present: [...(o.present as string[])].sort() } : o);
const same = (c: Case, o: Out) => !!o && JSON.stringify(norm(c, o)) === JSON.stringify(want(c));

declare const process: { env: Record<string, string | undefined> };
const api = process.env.API;
if (api) {
  resetSarvam({ sarvam: true, voices: [] });
  const real = globalThis.fetch;
  globalThis.fetch = ((u: string, init?: RequestInit) => real(api + u, init)) as typeof fetch;
}

const tally = { miss: { n: 0, rules: 0, ai: 0 }, control: { n: 0, rules: 0, ai: 0 }, asked: { n: 0, rules: 0, ai: 0 } };
let asked = 0, worse = 0;
const ms: number[] = [];
for (const c of set.cases) {
  let rules: Out, miss: boolean;
  if (c.mode === 'turn') {
    const r = turnRules(c.text, c.member!);
    rules = r.out;
    miss = !r.out || (c.stage === 'confirm' && correctionMiss(c.text, r.corrections));
  } else if (c.mode === 'rollcall') { rules = rollRules(c.text, c.member!); miss = !rules; } else { rules = loanRules(c.text); miss = !rules; }
  let final = rules, s: string | null = null;
  if (api && miss) {
    asked++;
    const ctx: AiContext = c.mode === 'turn'
      ? { mode: 'turn', member: c.member, due: set.due, shown: c.stage === 'confirm' ? set.due : undefined, stage: c.stage === 'confirm' ? 'confirm' : null }
      : { mode: c.mode, member: c.member ?? null };
    const t0 = Date.now();
    s = await aiRescue([c.text], c.lang, names, ctx, 7000);
    ms.push(Date.now() - t0);
    if (s) final = c.mode === 'turn' ? turnRules(s, c.member!).out : c.mode === 'rollcall' ? rollRules(s, c.member!) : loanRules(s);
  }
  const ok1 = same(c, rules), ok2 = same(c, final);
  const g = tally[c.group]; g.n++; g.rules += +ok1; g.ai += +ok2; if (ok1 && !ok2) worse++;
  console.log(`${c.id} ${c.group.padEnd(7)} rules:${ok1 ? 'ok ' : 'MISS'}${api ? ` ai:${ok2 ? 'ok ' : 'MISS'}` : ''} ${JSON.stringify(c.text)}${s !== null || (api && miss) ? ` -> ${JSON.stringify(s)}` : ''}`);
}
for (const k of ['miss', 'control', 'asked'] as const) {
  const g = tally[k];
  console.log(`\n${k}: rules only ${g.rules}/${g.n}` + (api ? `, rules + AI ${g.ai}/${g.n}` : ''));
}
if (api) {
  const sorted = [...ms].sort((a, b) => a - b);
  console.log(`AI asked ${asked} times, made ${worse} right answers wrong; AI time median ${sorted[Math.floor(sorted.length / 2)] ?? 0} ms, max ${sorted[sorted.length - 1] ?? 0} ms`);
}
