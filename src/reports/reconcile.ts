import { expectedFor, type Group, type Lang, type MeetingView, type MemberState, type TurnValues } from '../ledger';
import { t, inr, type LabelKey } from '../i18n';
import { rt } from './strings';
import { ui } from '../app/uiStrings';

export type CauseKind = 'zero' | 'twice' | 'unsaid';
export type CauseField = 'savings' | 'principal' | 'interest' | 'fine' | 'loan' | 'due';
/** alt: for a slipped zero, the amount that was most likely really paid or given */
export interface Cause { kind: CauseKind; member: string; field: CauseField; amount: number; alt?: number }
export interface CashCheck { expected: number; counted: number; diff: number; status: 'match' | 'short' | 'extra'; causes: Cause[] }

const FIELDS: (keyof TurnValues)[] = ['savings', 'principal', 'interest', 'fine'];
const same = (a: number, b: number) => Math.abs(a - b) < 0.5;

/**
 * Compares the cash counted in the box with what the book says, and when they differ
 * names the entries of this meeting that would explain the gap exactly.
 */
export function reconcile(g: Group, M: MeetingView, members: Record<string, MemberState>, counted: number): CashCheck {
  const expected = M.totals.cash;
  const diff = counted - expected;
  const status = diff === 0 ? 'match' : diff < 0 ? 'short' : 'extra';
  const causes: Cause[] = [];
  if (diff === 0) return { expected, counted, diff, status, causes };

  const amounts: { member: string; field: CauseField; amount: number; out: boolean }[] = [];
  for (const [id, e] of Object.entries(M.turns)) {
    const v = e.values as unknown as TurnValues;
    for (const f of FIELDS) if (v[f] > 0) amounts.push({ member: id, field: f, amount: v[f], out: false });
  }
  for (const e of M.loans) {
    if (e.member && e.values.decision === 'given') amounts.push({ member: e.member, field: 'loan', amount: Number(e.values.amount), out: true });
  }

  for (const a of amounts) {
    // a loan leaves the box, so its effect on the cash has the opposite sign
    const d = a.out ? -diff : diff;
    // a zero dropped when writing (extra by 9x what was written) or added (short by 0.9x)
    if (same(d, 9 * a.amount)) causes.push({ kind: 'zero', member: a.member, field: a.field, amount: a.amount, alt: a.amount * 10 });
    else if (same(-d, 0.9 * a.amount)) causes.push({ kind: 'zero', member: a.member, field: a.field, amount: a.amount, alt: a.amount / 10 });
    else if (same(-d, a.amount)) causes.push({ kind: 'twice', member: a.member, field: a.field, amount: a.amount });
  }

  if (diff > 0) {
    for (const m of g.members) {
      if (M.attendance[m.id] !== 'present' || M.turns[m.id] || !members[m.id]) continue;
      const x = expectedFor(g, members[m.id]);
      const due = x.savings + x.instalment + x.interest + x.fine;
      if (due > 0 && same(diff, due)) causes.push({ kind: 'unsaid', member: m.id, field: 'due', amount: due });
    }
  }
  return { expected, counted, diff, status, causes };
}

const FIELD: Record<Exclude<CauseField, 'due'>, LabelKey> = { savings: 'savings', principal: 'principal', interest: 'interest', fine: 'fines', loan: 'loansGiven' };

/** One likely cause in words: a slipped zero is asked as "was it ₹X?", the others say what may have happened. */
export function causeLine(c: Cause, name: string, lang: Lang) {
  const field = c.field === 'due' ? rt('dueWord', lang) : t(FIELD[c.field], lang);
  if (c.kind === 'zero' && c.alt !== undefined) return ui('causeWasIt', lang, { name, field, amt: inr(c.amount), alt: inr(c.alt) });
  return `${name}, ${field} ₹${inr(c.amount)}: ${rt(c.kind === 'twice' ? 'causeTwice' : 'causeUnsaid', lang)}`;
}

/** The one or two entries to check first, said right after the gap so the secretary checks them, not the whole book. */
export function suspectLine(r: CashCheck, name: (id: string) => string, lang: Lang) {
  return joinLines(r.causes.slice(0, 2).map((c) => causeLine(c, name(c.member), lang)));
}

/** Sentences joined with a full stop, but none after one that already ends in ? ! or a stop. */
export const joinLines = (a: string[]) => a.filter(Boolean).reduce((s, x) => (s ? s + (/[.?!।]$/.test(s) ? ' ' : '. ') + x : x), '');
