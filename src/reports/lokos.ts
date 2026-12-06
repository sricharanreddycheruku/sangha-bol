import { csvCell, inMeeting, type Group, type MeetingView, type TurnValues } from '../ledger';

/**
 * Columns of the LokOS entry sheet. Public LokOS material does not publish the screen order, so this follows the
 * NRLM SHG meeting book: attendance, savings, loan repaid, interest, penalty, new loan. Check it against your own screen.
 */
export const LOKOS_COLUMNS = ['member', 'member code', 'attendance', 'savings', 'loan repaid', 'interest', 'penalty', 'new loan', 'purpose'] as const;

export interface LokosRow { name: string; code: string; attendance: string; savings: number; repaid: number; interest: number; penalty: number; newLoan: number; purpose: string; exitPayout?: number }

/** One row per member for the meeting, read from the replayed meeting only. */
export function lokosRows(g: Group, M: MeetingView): LokosRow[] {
  return inMeeting(g, M).map((m) => {
    const v = (M.turns[m.id]?.values ?? {}) as Partial<TurnValues>;
    const given = M.loans.filter((l) => l.member === m.id && l.values.decision === 'given');
    return {
      name: m.name, code: m.code, attendance: M.attendance[m.id] ?? '', savings: v.savings ?? 0, repaid: v.principal ?? 0, interest: v.interest ?? 0,
      penalty: v.fine ?? 0, newLoan: given.reduce((n, l) => n + Number(l.values.amount), 0), purpose: given.map((l) => l.values.purpose).filter(Boolean).join('; '),
      ...(M.exits?.[m.id] !== undefined ? { exitPayout: M.exits[m.id] } : {}),
    };
  });
}

/** The one-row-per-member CSV in LokOS column order: same figures as toCSV, LokOS column order, meeting number and check code on every row. */
export function lokosCSV(g: Group, M: MeetingView, meetingNo: number, chainOk: boolean, seal = ''): string {
  const rs = lokosRows(g, M);
  // a member leaving at this meeting: her payout column, so the cash adds up from the file
  const exits = rs.some((r) => r.exitPayout !== undefined);
  const head = ['group', 'meeting date', 'meeting no', ...LOKOS_COLUMNS, ...(exits ? ['exit payout'] : []), 'check code', ...(chainOk ? [] : ['records_changed'])];
  const rows = rs.map((r) => [g.name, M.date, meetingNo, r.name, r.code, r.attendance, r.savings, r.repaid, r.interest, r.penalty, r.newLoan, r.purpose, ...(exits ? [r.exitPayout ?? ''] : []), seal,
    ...(chainOk ? [] : ['yes'])].map(csvCell).join(','));
  return [head.join(','), ...rows].join('\n') + '\n';
}
