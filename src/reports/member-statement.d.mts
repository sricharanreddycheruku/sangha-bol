import type { Entry, Group, MemberState } from '../ledger';
export interface MemberStatementRow {
  entry: Entry; date: string; meetingId: string; kind: 'payment' | 'loan' | 'exit';
  savings: number; principalRecorded: number; principalApplied: number;
  interest: number; fine: number; loanGiven: number; months: number;
  instalment: number; rate: number | null; vote: { rule: 'majority_present'; present: number; support: number; oppose: number; abstain: number } | null; purpose: string; corrected: boolean; corrects: string | null; replacedEntry: Entry | null; closed: boolean;
  /** exit rows: savings less loan paid to her (negative: she pays the group) */
  payout?: number;
  savingsBalance: number; loanBalance: number;
}
export interface MemberStatement {
  memberId: string; openingSavings: number; openingLoan: number;
  closingSavings: number; closingLoan: number;
  totals: { savings: number; principalRecorded: number; principalApplied: number; interest: number; fine: number; loansDisbursed: number };
  rows: MemberStatementRow[]; allMeetingsClosed: boolean; closedMeetings: number;
  meetingCount: number; correctionCount: number; sourceHead: string | null; entryCount: number;
}
export function memberStatement(group: Group, log: Entry[], memberId: string, finalState: Pick<MemberState, 'savingsTotal' | 'loanOutstanding'>): MemberStatement | null;
