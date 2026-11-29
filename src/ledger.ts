// Plain ledger rules. Code, not a model, decides money.
import { loanTerms, validReconciliation, type Reconciliation } from '../meeting-rules.mjs';
export type Lang = 'te' | 'hi' | 'en';
export type Mode = 'voice' | 'keypad';

export interface MemberDef {
  id: string; name: string; code: string;
  openingSavings: number; openingLoan: number; instalment: number;
}
export interface Group {
  name: string; lang: Lang; savingsAmount: number; rate: number; absenceFine: number;
  members: MemberDef[];
  /** true only for the built-in sample group */
  sample?: boolean;
}
export interface MemberState {
  savingsTotal: number; loanOutstanding: number; instalment: number;
  /** monthly rate said for her current loan; the group rate when not set (opening loans, older entries) */
  rate?: number;
}

/** Rate on the member's loan: the one said for that loan, else the group rate. */
export const rateOf = (g: Group, m: MemberState) => (typeof m.rate === 'number' && Number.isFinite(m.rate) && m.rate >= 0 ? m.rate : g.rate);

export interface TurnValues { savings: number; principal: number; interest: number; fine: number }
export type EntryType = 'start' | 'attendance' | 'turn' | 'loan' | 'close';

/** Original, verifiable chain position of a receipt before an offline sync rebase. */
export interface ReceiptOrigin { seq: number; prevHash: string; hash: string }

export interface Entry {
  id: string; seq: number; meetingId: string; time: string; type: EntryType;
  member: string | null; values: Record<string, unknown>;
  alternatives: string[]; chosenText: string; mode: Mode;
  corrects: string | null;
  prevHash: string; hash: string;
  receiptOrigin?: ReceiptOrigin;
}

export interface Expected { savings: number; instalment: number; interest: number; fine: number }

export const round10 = (n: number) => Math.round(n / 10) * 10;

/** What the member still owes on her loan; never below zero. */
export const owedOf = (m: MemberState) => Math.max(0, m.loanOutstanding);

export function expectedFor(g: Group, m: MemberState): Expected {
  const owed = owedOf(m);
  return {
    savings: g.savingsAmount,
    interest: Math.round(owed * rateOf(g, m)),
    instalment: Math.max(0, Math.min(m.instalment, owed)),
    fine: 0,
  };
}

/** Principal that reduces the loan. A turn can carry more cash than is owed; the extra is flagged, not applied. */
export const appliedOf = (v: { principal?: unknown; applied?: unknown }) => Number(v.applied ?? v.principal) || 0;

/** A loan needs an amount above zero and at least one month. */
export const loanOk = (amount: number, months: number) => loanTerms(amount, months);

export type Flag = 'savings_short' | 'instalment_short' | 'instalment_missed' | 'interest_off_rate' | 'absent_unpaid' | 'typed' | 'out_of_range' | 'overpaid';

/** owed: the loan balance before this turn. When given, paying more than that is flagged. */
export function flagsFor(exp: Expected, v: TurnValues, owed?: number): Flag[] {
  const f: Flag[] = [];
  if (owed !== undefined && v.principal > owed) f.push('overpaid');
  if (v.savings < exp.savings) f.push('savings_short');
  if (exp.instalment > 0 && v.principal === 0) f.push('instalment_missed');
  else if (v.principal < exp.instalment) f.push('instalment_short');
  if (v.interest !== exp.interest) f.push('interest_off_rate');
  return f;
}

/** Over 10x expected is out of range (red number, confirm). */
export function outOfRange(value: number, expected: number): boolean {
  return expected > 0 && value > expected * 10;
}

export function commitTurn(m: MemberState, v: TurnValues): MemberState {
  const applied = Math.min(appliedOf(v), owedOf(m));
  return { ...m, savingsTotal: m.savingsTotal + v.savings, loanOutstanding: m.loanOutstanding - applied };
}

/** Monthly instalment for a new loan: rounded to 10, never 0 (the last one is capped at what is still owed). */
export const instalmentFor = (amount: number, months: number) => Math.max(10, round10(amount / months));

export function giveLoan(m: MemberState, amount: number, months: number, rate?: number): MemberState {
  if (!loanOk(amount, months)) return m;
  const out: MemberState = { ...m, loanOutstanding: m.loanOutstanding + amount, instalment: instalmentFor(amount, months) };
  if (typeof rate === 'number' && Number.isFinite(rate) && rate >= 0) out.rate = rate; else delete out.rate;
  return out;
}

/** The rate saved on a loan entry, or undefined for an entry from before rates were saved. */
export const loanRate = (v: Record<string, unknown>) => (typeof v.rate === 'number' ? v.rate : undefined);

/** Loan left before and after a turn, shown on the confirm card. */
export const loanLeftTurn = (m: MemberState, v: TurnValues) => ({ from: owedOf(m), to: owedOf(commitTurn(m, v)) });

/** Loan left before and after giving a new loan. */
export const loanLeftGive = (m: MemberState, amount: number, months: number) => ({ from: owedOf(m), to: owedOf(giveLoan(m, amount, months)) });

/** True while the member still owes money on a loan. */
export const hasActiveLoan = (m: MemberState) => owedOf(m) > 0;

/** One active loan per member: a new one is allowed only when nothing is owed. */
export const canGiveLoan = (m: MemberState) => !hasActiveLoan(m);

export interface Totals {
  present: number; savings: number; principal: number; interest: number; fines: number; loansGiven: number; cash: number;
}

export function cashToDeposit(t: Omit<Totals, 'cash' | 'present'>): number {
  return t.savings + t.principal + t.interest + t.fines - t.loansGiven;
}

/** Negative cash to deposit means the group withdraws that much from the bank. */
export const cashView = (n: number) => ({ withdraw: n < 0, amount: Math.abs(n) });

/** All four amounts exactly as due (the leader says only "sare"). */
export const dueValues = (e: Expected): TurnValues => ({ savings: e.savings, principal: e.instalment, interest: e.interest, fine: e.fine });

/** Balance at the opening of this meeting, before payments or loan decisions. */
export function openingState(g: Group, log: Entry[], meetingId: string): Record<string, MemberState> {
  const i = log.findIndex(e => e.type === 'start' && e.meetingId === meetingId);
  return replay(g, i < 0 ? log : log.slice(0, i)).members;
}

/** A new payment cannot retroactively change the basis of an already disbursed loan. */
export function paymentLocked(M: MeetingView, member: string): boolean {
  return M.loans.some(e => e.member === member && e.values.decision === 'given');
}

/** Entries that count: a correction replaces the entry it points to; both stay in the log. */
export function effective(log: Entry[]): Entry[] {
  const replaced = new Set(log.map((e) => e.corrects).filter(Boolean) as string[]);
  return log.filter((e) => !replaced.has(e.id));
}

export interface MeetingView {
  id: string; date: string; locked: boolean;
  attendance: Record<string, 'present' | 'absent'>;
  turns: Record<string, Entry>;
  loans: Entry[];
  totals: Totals;
  reconciliation?: Reconciliation;
}

/** Replay the whole log from opening balances. */
export function replay(g: Group, log: Entry[]) {
  const members: Record<string, MemberState> = Object.create(null);
  for (const m of g.members) members[m.id] = { savingsTotal: m.openingSavings, loanOutstanding: m.openingLoan, instalment: m.instalment };
  const eff = new Set(effective(log).map((e) => e.id));
  const byId = new Map(log.map((e) => [e.id, e]));
  // principal each turn really took off the loan, so a correction gives back exactly that
  const applied = new Map<string, number>();
  const meetings: MeetingView[] = [];
  const byMeeting = new Map<string, MeetingView>();
  const mv = (id: string) => byMeeting.get(id);

  for (const e of log) {
    if (e.type === 'start') {
      const view: MeetingView = { id: e.meetingId, date: String(e.values.date), locked: false, attendance: Object.create(null), turns: Object.create(null), loans: [], totals: zero() };
      meetings.push(view); byMeeting.set(e.meetingId, view);
      continue;
    }
    const M = mv(e.meetingId);
    if (!M) continue;
    // an entry for a member who is not in the group (edited data) is left out
    if (e.member && !members[e.member]) continue;
    // "unmarked" takes back a mark the secretary said no to
    if (e.type === 'attendance' && e.member) {
      if (e.values.status === 'unmarked') delete M.attendance[e.member];
      else M.attendance[e.member] = e.values.status as 'present' | 'absent';
    }
    if (e.type === 'turn' && e.member) {
      let st = members[e.member];
      if (e.corrects) {
        const old = byId.get(e.corrects);
        if (old) st = undoTurn(st, old.values as unknown as TurnValues, applied.get(old.id));
      }
      const tv = e.values as unknown as TurnValues;
      applied.set(e.id, Math.min(appliedOf(tv), owedOf(st)));
      members[e.member] = commitTurn(st, tv);
      if (eff.has(e.id)) M.turns[e.member] = e;
    }
    if (e.type === 'loan' && e.member && e.values.decision === 'given') {
      members[e.member] = giveLoan(members[e.member], Number(e.values.amount), Number(e.values.months), loanRate(e.values));
      M.loans.push(e);
    } else if (e.type === 'loan') M.loans.push(e);
    if (e.type === 'close') {
      M.locked = true;
      const expected = totalsOf(M).cash;
      if (validReconciliation(e.values.reconciliation, expected)) M.reconciliation = e.values.reconciliation;
    }
  }
  for (const M of meetings) M.totals = totalsOf(M);
  return { members, meetings };
}

function undoTurn(m: MemberState, v: TurnValues, applied = appliedOf(v)): MemberState {
  return { ...m, savingsTotal: m.savingsTotal - v.savings, loanOutstanding: m.loanOutstanding + applied };
}

const zero = (): Totals => ({ present: 0, savings: 0, principal: 0, interest: 0, fines: 0, loansGiven: 0, cash: 0 });

export function totalsOf(M: Pick<MeetingView, 'attendance' | 'turns' | 'loans'>): Totals {
  const t = zero();
  t.present = Object.values(M.attendance).filter((s) => s === 'present').length;
  for (const e of Object.values(M.turns)) {
    const v = e.values as unknown as TurnValues;
    t.savings += v.savings; t.principal += v.principal; t.interest += v.interest; t.fines += v.fine;
  }
  for (const e of M.loans) if (e.values.decision === 'given') t.loansGiven += Number(e.values.amount);
  t.cash = cashToDeposit(t);
  return t;
}

/** Incomplete recording is different from an explicitly recorded zero payment. */
export function meetingGaps(g: Group, M: Pick<MeetingView, 'attendance' | 'turns'>) {
  return {
    unmarked: g.members.filter((m) => !M.attendance[m.id]).map((m) => m.id),
    unpaidPresent: g.members.filter((m) => M.attendance[m.id] === 'present' && !M.turns[m.id]).map((m) => m.id),
  };
}

/** Absent members with no payment this meeting. */
export function absentUnpaid(M: MeetingView): string[] {
  return Object.entries(M.attendance).filter(([id, s]) => s === 'absent' && !M.turns[id]).map(([id]) => id);
}

/** A text cell starting with = + - @ would run as a formula in a spreadsheet, so it gets a leading quote. Numbers stay as they are. */
export const csvCell = (s: unknown) => {
  let t = String(s ?? '');
  if (typeof s === 'string' && /^(?:[\t\r\n]|\s*[=+\-@])/.test(t)) t = "'" + t;
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** One CSV row per member for LokOS entry. */
export function toCSV(g: Group, M: MeetingView, chainOk: boolean): string {
  const head = ['group', 'date', 'member', 'member code', 'attendance', 'savings', 'principal', 'interest', 'fine', 'new loan', 'purpose', 'flags'];
  const rows = [head.join(',')];
  const unpaid = new Set(absentUnpaid(M));
  const gaps = meetingGaps(g, M);
  const unmarked = new Set(gaps.unmarked), missing = new Set(gaps.unpaidPresent);
  for (const m of g.members) {
    const t = M.turns[m.id];
    const v = (t?.values ?? {}) as Partial<TurnValues> & { flags?: string[] };
    const given = M.loans.filter((l) => l.member === m.id && l.values.decision === 'given');
    const flags = [...(v.flags ?? [])];
    if (unpaid.has(m.id)) flags.push('absent_unpaid');
    if (unmarked.has(m.id)) flags.push('attendance_unmarked');
    if (missing.has(m.id)) flags.push('payment_unrecorded');
    if (g.sample) flags.push('sample_data_not_real');
    if (!M.locked) flags.push('draft_meeting_not_closed');
    if (!chainOk) flags.push('records_changed');
    rows.push([g.name, M.date, m.name, m.code, M.attendance[m.id] ?? '', v.savings ?? 0, v.principal ?? 0, v.interest ?? 0, v.fine ?? 0,
      given.reduce((n, l) => n + Number(l.values.amount), 0), given.map((l) => l.values.purpose).filter(Boolean).join('; '), flags.join(' ')].map(csvCell).join(','));
  }
  return rows.join('\n') + '\n';
}
