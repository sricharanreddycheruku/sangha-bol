// One member's record in figures, and a first reading of how a new loan would sit with it.
import { expectedFor, instalmentFor, owedOf, replay, type Entry, type Group, type TurnValues } from '../ledger';
import { SAVINGS_TIMES } from '../loanRules';
import { loanWalk } from '../reports/loans';
import { sarvamUp } from '../sarvam';

export interface MemberStats {
  id: string; name: string;
  saved: number; taken: number; loans: number; owed: number; repaid: number; interest: number; fines: number;
  present: number; meetings: number; dues: number; lates: number; lateRun: number;
  /** what she brings to a meeting on average, savings and loan together */
  usual: number; nextDue: number;
}

export function memberStats(g: Group, log: Entry[], id: string): MemberStats | null {
  const m = g.members.find((x) => x.id === id);
  if (!m) return null;
  const { members, meetings } = replay(g, log);
  const s = members[id];
  const walk = loanWalk(g, log);
  const row = walk.rows.find((r) => r.memberId === id);
  let present = 0, held = 0, turns = 0, brought = 0, interest = 0, fines = 0;
  let loans = m.openingLoan > 0 ? 1 : 0;
  for (const M of meetings) {
    if (M.attendance[id]) { held++; if (M.attendance[id] === 'present') present++; }
    const t = M.turns[id];
    if (t) {
      const v = t.values as unknown as TurnValues;
      turns++; interest += v.interest || 0; fines += v.fine || 0;
      brought += (v.savings || 0) + (v.principal || 0) + (v.interest || 0);
    }
    loans += M.loans.filter((e) => e.member === id && e.values.decision === 'given').length;
  }
  const exp = expectedFor(g, s);
  return {
    id, name: m.name, saved: s.savingsTotal, taken: row?.principal ?? 0, loans, owed: owedOf(s), repaid: row?.paid ?? 0, interest, fines,
    present, meetings: held, dues: walk.dues[id] ?? 0, lates: walk.lates[id] ?? 0, lateRun: walk.lateRun[id] ?? 0,
    usual: turns ? Math.round(brought / turns) : 0, nextDue: exp.savings + exp.instalment + exp.interest,
  };
}

export type Level = 'low' | 'some' | 'high';
export type Sign = 'late' | 'ontime' | 'uneven' | 'absent' | 'regular' | 'over' | 'within' | 'open' | 'big' | 'few';
export interface LoanCheck { level: Level; why: Sign[]; ai: boolean }
export const LOAN_MONTHS = 10;
export const LOAN_AMOUNTS = [5000, 10000, 20000];

/** What she would have to bring each month with this loan on top: savings, the old instalment and the new one with interest. */
export const newMonthly = (g: Group, s: MemberStats, amount: number) => s.nextDue + instalmentFor(amount, LOAN_MONTHS) + Math.round(amount * g.rate);

/** Every sign here is true in her record; the online check may only pick from these. */
export function loanSigns(g: Group, s: MemberStats, amount: number): Sign[] {
  const out: Sign[] = [];
  if (s.lateRun >= 2) out.push('late');
  if (s.dues && s.lates / s.dues > 0.2) out.push('uneven');
  else if (s.dues) out.push('ontime');
  out.push(s.owed + amount > SAVINGS_TIMES * s.saved ? 'over' : 'within');
  if (s.usual && newMonthly(g, s, amount) > 2 * s.usual) out.push('big');
  if (s.owed > 0) out.push('open');
  if (s.meetings) out.push(s.present / s.meetings < 0.75 ? 'absent' : 'regular');
  if (s.meetings < 3) out.push('few');
  return out;
}

const POINTS: Record<Sign, number> = { late: 3, uneven: 2, over: 1, big: 1, open: 1, absent: 1, few: 1, ontime: 0, within: 0, regular: 0 };
const LEVELS: Level[] = ['low', 'some', 'high'];

/** The reading worked out on the phone: used at once, and alone when there is no network. */
export function phoneCheck(g: Group, s: MemberStats, amount: number): LoanCheck {
  const signs = loanSigns(g, s, amount);
  // well past the savings rule counts once more
  const p = signs.reduce((a, x) => a + POINTS[x], 0) + (s.owed + amount > 1.5 * SAVINGS_TIMES * s.saved ? 1 : 0);
  const level: Level = p >= 4 ? 'high' : p >= 2 ? 'some' : 'low';
  const bad = signs.filter((x) => POINTS[x]).sort((a, b) => POINTS[b] - POINTS[a]), good = signs.filter((x) => !POINTS[x]);
  return { level, why: (level === 'low' ? [...good, ...bad] : [...bad, ...good]).slice(0, 3), ai: false };
}

/** The online answer may move the phone's reading by one step, never from low to high or back. */
export function settle(phone: LoanCheck, v: unknown, signs: Sign[]): LoanCheck | null {
  const x = v as { level?: unknown; why?: unknown } | null;
  const to = LEVELS.indexOf(x?.level as Level);
  const why = Array.isArray(x?.why) ? (x!.why as Sign[]).filter((w) => signs.includes(w)).slice(0, 3) : [];
  if (to < 0 || !why.length) return null;
  const from = LEVELS.indexOf(phone.level);
  return { level: LEVELS[Math.max(from - 1, Math.min(from + 1, to))], why, ai: true };
}

const cache = new Map<string, LoanCheck>();
/** Asks the online model. Only figures are sent, no name and no group. */
export async function askLoanCheck(g: Group, s: MemberStats, amount: number): Promise<LoanCheck | null> {
  if (!sarvamUp('parse')) return null;
  const signs = loanSigns(g, s, amount);
  const body = JSON.stringify({
    amount, months: LOAN_MONTHS, signs,
    facts: {
      meetings: s.meetings, ...(s.meetings ? { attendancePct: Math.round((s.present / s.meetings) * 100) } : {}), saved: s.saved, owed: s.owed, loansTaken: s.loans, repaid: s.repaid,
      instalmentsDue: s.dues, instalmentsLate: s.lates, lateInARow: s.lateRun, usualMonthly: s.usual, newMonthly: newMonthly(g, s, amount),
    },
  });
  const hit = cache.get(body);
  if (hit) return hit;
  try {
    const r = await fetch('/api/loancheck', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(7000) });
    const out = r.ok ? settle(phoneCheck(g, s, amount), await r.json(), signs) : null;
    if (out) cache.set(body, out);
    return out;
  } catch { return null; }
}
