// Plain ledger rules. Code, not a model, decides money.
export type Lang = 'te' | 'hi' | 'en' | 'bn' | 'mr' | 'ta' | 'kn' | 'od' | 'ml' | 'gu';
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
  /** optional WhatsApp numbers by member id, for reminders */
  phones?: Record<string, string>;
  /** optional next bank-loan instalment, read out at close */
  bankDue?: { date: string; amount: number } | null;
  /** optional member ids of the president, secretary and treasurer: a loan to one of them needs two other names */
  leaders?: string[];
  /** optional UPI ID of the group account: reminders then carry a pay link */
  upi?: string;
  /** optional loan quorum, percent of members who must be present; unset means two thirds */
  quorum?: number;
  /** 'flat': interest on the full loan amount every month until repaid. Unset is reducing balance (interest on what is still owed). */
  interest?: 'flat';
}
export interface MemberState {
  savingsTotal: number; loanOutstanding: number; instalment: number;
  /** monthly rate said for her current loan; the group rate when not set (opening loans, older entries) */
  rate?: number;
  /** she left the group and was settled; no more turns, votes or roll call */
  exited?: boolean;
  /** flat-interest groups only: the full amount of her current loan, which interest is charged on */
  loanAmount?: number;
}

/** Rate on the member's loan: the one said for that loan, else the group rate. */
export const rateOf = (g: Group, m: MemberState) => (typeof m.rate === 'number' && Number.isFinite(m.rate) && m.rate >= 0 ? m.rate : g.rate);

export interface TurnValues { savings: number; principal: number; interest: number; fine: number }
export type EntryType = 'start' | 'attendance' | 'turn' | 'loan' | 'close' | 'exit';

export interface Entry {
  id: string; seq: number; meetingId: string; time: string; type: EntryType;
  member: string | null; values: Record<string, unknown>;
  alternatives: string[]; chosenText: string; mode: Mode;
  corrects: string | null;
  prevHash: string; hash: string;
}

export interface Expected { savings: number; instalment: number; interest: number; fine: number }

export const round10 = (n: number) => Math.round(n / 10) * 10;

/** What the member still owes on her loan; never below zero. */
export const owedOf = (m: MemberState) => Math.max(0, m.loanOutstanding);

export const isFlat = (g: Pick<Group, 'interest'>) => g.interest === 'flat';

/** This month's interest: on what is still owed, or for a flat group on the full loan until it is repaid. */
export function interestDue(g: Group, m: MemberState): number {
  const owed = owedOf(m);
  const base = isFlat(g) && owed > 0 ? Math.max(owed, m.loanAmount ?? 0) : owed;
  return Math.round(base * rateOf(g, m));
}

export function expectedFor(g: Group, m: MemberState): Expected {
  const owed = owedOf(m);
  return {
    savings: g.savingsAmount,
    interest: interestDue(g, m),
    instalment: Math.max(0, Math.min(m.instalment, owed)),
    fine: 0,
  };
}

/** Principal that reduces the loan. A turn can carry more cash than is owed; the extra is flagged, not applied. */
export const appliedOf = (v: { principal?: unknown; applied?: unknown }) => Number(v.applied ?? v.principal) || 0;

/** A loan needs an amount above zero and at least one month. */
export const loanOk = (amount: number, months: number) => Number.isFinite(amount) && Number.isFinite(months) && amount > 0 && months >= 1;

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

/** What she pays back in all if every instalment is on time: the amount plus each month's interest (flat: on the full amount). */
export function totalRepayable(amount: number, months: number, rate: number, flat = false): number {
  const inst = instalmentFor(amount, months);
  let owed = amount, total = 0;
  for (let k = 0; owed > 0 && k < 1000; k++) { total += Math.round((flat ? amount : owed) * rate) + Math.min(inst, owed); owed -= Math.min(inst, owed); }
  return total;
}

export function giveLoan(m: MemberState, amount: number, months: number, rate?: number): MemberState {
  if (!loanOk(amount, months)) return m;
  const out: MemberState = { ...m, loanOutstanding: m.loanOutstanding + amount, instalment: instalmentFor(amount, months) };
  if (typeof rate === 'number' && Number.isFinite(rate) && rate >= 0) out.rate = rate; else delete out.rate;
  return out;
}

/** Her balance without loans given to her in this meeting: a new loan is first due next month. */
export function withoutTodayLoans(st: MemberState, loans: Entry[], memberId: string): MemberState {
  const today = loans.filter((l) => l.member === memberId && l.values.decision === 'given').reduce((n, l) => n + (Number(l.values.amount) || 0), 0);
  if (!today) return st;
  const left = Math.max(0, st.loanOutstanding - today);
  const out: MemberState = { ...st, loanOutstanding: left };
  if (left === 0) { out.instalment = 0; delete out.rate; delete out.loanAmount; }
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
  /** paid out to members who left the group (negative when they paid in); only set when someone left */
  exits?: number;
}

export function cashToDeposit(t: Omit<Totals, 'cash' | 'present'>): number {
  return t.savings + t.principal + t.interest + t.fines - t.loansGiven - (t.exits ?? 0);
}

/** Settlement for a member leaving: her savings back, minus what she still owes. A negative payout means she pays the group. */
export function exitSettlement(m: MemberState) {
  const savings = Math.max(0, m.savingsTotal), loan = owedOf(m);
  return { savings, loan, payout: savings - loan };
}

/** Negative cash to deposit means the group withdraws that much from the bank. */
export const cashView = (n: number) => ({ withdraw: n < 0, amount: Math.abs(n) });
/** The box count at close when it differed from the book: what was counted, the gap (negative = short) and the reason. */
export function countGap(M: Pick<MeetingView, 'counted' | 'cashReason' | 'totals'>): { counted: number; diff: number; reason: string } | null {
  if (M.counted === undefined || M.counted === M.totals.cash) return null;
  return { counted: M.counted, diff: M.counted - M.totals.cash, reason: M.cashReason ?? '' };
}

/** All four amounts exactly as due (the leader says only "sare"). */
export const dueValues = (e: Expected): TurnValues => ({ savings: e.savings, principal: e.instalment, interest: e.interest, fine: e.fine });

export type Source = 'voice' | 'typed' | 'keypad' | 'ai' | 'sample';
/** How a saved line came in, for the small badge beside it: the sample group, the AI rescue, the keypad, the typed box, else voice. */
export function sourceOf(e: Pick<Entry, 'mode' | 'values'>, sample = false): Source {
  return sample ? 'sample' : e.values.via === 'ai' ? 'ai' : e.mode === 'keypad' ? 'keypad' : e.values.via === 'text' ? 'typed' : 'voice';
}
export const SOURCE_KEY = { voice: 'srcVoice', typed: 'srcTyped', keypad: 'srcKeypad', ai: 'srcAi', sample: 'srcSample' } as const;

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
  /** cash counted in the box at close, and why it differed from the book; only when the secretary counted */
  counted?: number; cashReason?: string;
  /** the members were told once, at this meeting's roll call, where their voices go */
  consent?: boolean;
  /** any other business, as short minute lines read back and agreed before the lock; never money */
  notes?: string[];
  /** member id -> time she came in after the roll call, or left before the end */
  late?: Record<string, string>; left?: Record<string, string>;
  /** member id -> payout when she left the group at this meeting */
  exits?: Record<string, number>;
  /** members who had left the group before this meeting; only set when someone had */
  gone?: string[];
  /** bank passbook balance the secretary read out at close; a check only, never money */
  bankSaid?: number;
}

/** Replay the whole log from opening balances. */
/** A meeting closed without saving keeps its entries in the chain (so sync can carry it), but the books skip all of them. */
export function dropDiscarded(log: Entry[]): Entry[] {
  const gone = new Set(log.filter((e) => e.type === 'close' && e.values?.discarded === true).map((e) => e.meetingId));
  return gone.size ? log.filter((e) => !gone.has(e.meetingId)) : log;
}

export function replay(g: Group, all: Entry[]) {
  const log = dropDiscarded(all);
  const members: Record<string, MemberState> = {};
  const flat = isFlat(g);
  for (const m of g.members) {
    members[m.id] = { savingsTotal: m.openingSavings, loanOutstanding: m.openingLoan, instalment: m.instalment };
    if (flat && m.openingLoan > 0) members[m.id].loanAmount = m.openingLoan;
  }
  const eff = new Set(effective(log).map((e) => e.id));
  const byId = new Map(log.map((e) => [e.id, e]));
  // principal each turn really took off the loan, so a correction gives back exactly that
  const applied = new Map<string, number>();
  const atExit = new Map<string, Entry>();
  const meetings: MeetingView[] = [];
  const mv = (id: string) => meetings.find((x) => x.id === id)!;

  for (const e of log) {
    if (e.type === 'start') {
      const gone = g.members.filter((m) => members[m.id].exited).map((m) => m.id);
      meetings.push({ id: e.meetingId, date: String(e.values.date), locked: false, attendance: {}, turns: {}, loans: [], totals: zero(), ...(e.values.consent ? { consent: true } : {}), ...(gone.length ? { gone } : {}) });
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
      if (e.values.status !== 'present') { delete M.late?.[e.member]; delete M.left?.[e.member]; }
      if (e.values.event === 'late') (M.late ??= {})[e.member] = e.time;
      if (e.values.event === 'left') (M.left ??= {})[e.member] = e.time;
    }
    // the payout comes from her balance as replayed here, not from the numbers typed into the entry
    if (e.type === 'exit' && e.member && !members[e.member].exited) {
      (M.exits ??= {})[e.member] = exitSettlement(members[e.member]).payout;
      members[e.member] = { savingsTotal: 0, loanOutstanding: 0, instalment: 0, exited: true };
    }
    // she has left the group: her balances stay at zero and a later turn, loan or correction for her is not applied, so the
    // meeting keeps her turn as it was at exit. A correction that would have replaced it puts the original back.
    if (e.member && members[e.member].exited && (e.type === 'turn' || e.type === 'loan')) {
      const old = e.corrects ? byId.get(e.corrects) : undefined;
      // the last turn applied before exit, which may itself be a correction of an earlier one
      const kept = old && applied.has(old.id) ? atExit.get(old.meetingId + e.member) : undefined;
      if (e.type === 'turn' && kept) { const OM = mv(old!.meetingId); if (OM) OM.turns[e.member] = kept; }
      continue;
    }
    if (e.type === 'turn' && e.member) {
      let st = members[e.member];
      if (e.corrects) {
        const old = byId.get(e.corrects);
        if (old) st = undoTurn(st, old.values as unknown as TurnValues, applied.get(old.id));
      }
      const tv = e.values as unknown as TurnValues;
      applied.set(e.id, Math.min(appliedOf(tv), owedOf(st)));
      atExit.set(e.meetingId + e.member, e);
      members[e.member] = commitTurn(st, tv);
      if (eff.has(e.id)) M.turns[e.member] = e;
    }
    if (e.type === 'loan' && e.member && e.values.decision === 'given') {
      members[e.member] = giveLoan(members[e.member], Number(e.values.amount), Number(e.values.months), loanRate(e.values));
      // a flat loan charges interest on the whole amount given (plus anything still owed from before)
      if (flat && loanOk(Number(e.values.amount), Number(e.values.months))) members[e.member].loanAmount = members[e.member].loanOutstanding;
      M.loans.push(e);
    } else if (e.type === 'loan') M.loans.push(e);
    if (e.type === 'close') {
      M.locked = true;
      if (typeof e.values.counted === 'number') M.counted = e.values.counted;
      if (typeof e.values.bank === 'number') M.bankSaid = e.values.bank;
      if (typeof e.values.cashReason === 'string' && e.values.cashReason) M.cashReason = e.values.cashReason;
      if (Array.isArray(e.values.notes)) { const n = e.values.notes.filter((x): x is string => typeof x === 'string' && !!x.trim()); if (n.length) M.notes = n; }
    }
  }
  for (const M of meetings) M.totals = totalsOf(M);
  return { members, meetings };
}

function undoTurn(m: MemberState, v: TurnValues, applied = appliedOf(v)): MemberState {
  return { ...m, savingsTotal: m.savingsTotal - v.savings, loanOutstanding: m.loanOutstanding + applied };
}

const zero = (): Totals => ({ present: 0, savings: 0, principal: 0, interest: 0, fines: 0, loansGiven: 0, cash: 0 });

export function totalsOf(M: Pick<MeetingView, 'attendance' | 'turns' | 'loans' | 'exits'>): Totals {
  const t = zero();
  t.present = Object.values(M.attendance).filter((s) => s === 'present').length;
  for (const e of Object.values(M.turns)) {
    const v = e.values as unknown as TurnValues;
    t.savings += v.savings; t.principal += v.principal; t.interest += v.interest; t.fines += v.fine;
  }
  for (const e of M.loans) if (e.values.decision === 'given') t.loansGiven += Number(e.values.amount);
  const out = Object.values(M.exits ?? {}).reduce((a, n) => a + n, 0);
  if (out) t.exits = out;
  t.cash = cashToDeposit(t);
  return t;
}

/** Absent members with no payment this meeting. */
export function absentUnpaid(M: MeetingView): string[] {
  return Object.entries(M.attendance).filter(([id, s]) => s === 'absent' && !M.turns[id]).map(([id]) => id);
}

export interface MeetingGaps { unpaid: string[]; unmarked: string[] }

/**
 * Who is not done before close: present members with no saved turn, and members never marked in the roll call.
 * A member who left early is not waited for; `gone` lists members who left the group before this meeting.
 */
export function meetingGaps(g: Group, M: Pick<MeetingView, 'attendance' | 'turns' | 'left' | 'exits'>, gone: string[] = []): MeetingGaps {
  const live = g.members.filter((m) => !gone.includes(m.id) && M.exits?.[m.id] === undefined);
  return {
    unpaid: live.filter((m) => M.attendance[m.id] === 'present' && !M.turns[m.id] && !M.left?.[m.id]).map((m) => m.id),
    unmarked: live.filter((m) => !M.attendance[m.id]).map((m) => m.id),
  };
}

/** The members in the group at a meeting: those who had left before it are not counted or listed. */
export const inMeeting = (g: Group, M: Pick<MeetingView, 'gone'>) => g.members.filter((m) => !M.gone?.includes(m.id));

/** Members still in the group: those who left and were settled are out of the roll call, turns and votes. */
export const activeMembers = (g: Group, members: Record<string, MemberState>) => g.members.filter((m) => !members[m.id]?.exited);

/** True when she is at the meeting now: marked present and not gone home early. */
export const isHere = (M: Pick<MeetingView, 'attendance' | 'left'>, id: string) => M.attendance[id] === 'present' && !M.left?.[id];

/**
 * What the bank passbook should show before this meeting's cash goes in: the balance said at the latest earlier close,
 * plus that meeting's cash and every later one's, deposited (or withdrawn) in full. Null until a balance has been said once.
 */
export function bankBook(meetings: MeetingView[], meetingId: string): number | null {
  let n: number | null = null;
  for (const M of meetings) {
    if (M.id === meetingId) break;
    if (M.bankSaid !== undefined) n = M.bankSaid;
    if (n !== null) n += M.totals.cash;
  }
  return n;
}

/** A text cell starting with = + - @ would run as a formula in a spreadsheet, so it gets a leading quote. Numbers stay as they are. */
export const csvCell = (s: unknown) => {
  let t = String(s ?? '');
  if (typeof s === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** One CSV row per member for LokOS entry. */
/** seal: the locked meeting's seal code, added as the last column so the file can be matched to the paper minutes book. */
export function toCSV(g: Group, M: MeetingView, chainOk: boolean, seal = ''): string {
  // a member leaving at this meeting: her payout gets its own column, so the cash adds up from the file
  const exits = M.exits && Object.keys(M.exits).length ? M.exits : null;
  const head = ['group', 'date', 'member', 'member code', 'attendance', 'savings', 'principal', 'interest', 'fine', 'new loan', 'purpose', 'flags', ...(exits ? ['exit payout'] : []), ...(seal ? ['meeting seal'] : [])];
  const rows = [head.join(',')];
  const unpaid = new Set(absentUnpaid(M));
  for (const m of inMeeting(g, M)) {
    const t = M.turns[m.id];
    const v = (t?.values ?? {}) as Partial<TurnValues> & { flags?: string[] };
    const given = M.loans.filter((l) => l.member === m.id && l.values.decision === 'given');
    const flags = [...(v.flags ?? [])];
    if (unpaid.has(m.id)) flags.push('absent_unpaid');
    if (!chainOk) flags.push('records_changed');
    rows.push([g.name, M.date, m.name, m.code, M.attendance[m.id] ?? '', v.savings ?? 0, v.principal ?? 0, v.interest ?? 0, v.fine ?? 0,
      given.reduce((n, l) => n + Number(l.values.amount), 0), given.map((l) => l.values.purpose).filter(Boolean).join('; '), flags.join(' '), ...(exits ? [exits[m.id] ?? ''] : []), ...(seal ? [seal] : [])].map(csvCell).join(','));
  }
  // any other business: one row per agreed line, the text in the purpose column and no amounts
  for (const note of M.notes ?? []) rows.push([g.name, M.date, 'other business', '', '', '', '', '', '', '', note, '', ...(exits ? [''] : []), ...(seal ? [seal] : [])].map(csvCell).join(','));
  return rows.join('\n') + '\n';
}
