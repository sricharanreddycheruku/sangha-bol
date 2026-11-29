import type { Group, MeetingView, MemberState } from '../ledger';
export interface Evidence {
  firstDate: string; lastDate: string; closedMeetings: number; memberCount: number;
  counts: { present: number; absent: number; unmarked: number; paidPresent: number };
  cash: { planned: number; counted: number; matched: number; difference: number; notCounted: number; absoluteDifference: string };
  flow: { savings: number; principal: number; interest: number; fines: number; loansGiven: number };
  loansDisbursedCount: number; missedInstallments: number; membersWithMissed: number; membersAtRisk: number;
  meetingGapDays: { min: number; max: number } | null;
  savingsBalance: number; loanBalance: number; principalDue: number; principalCollectedAgainstDue: number;
}
export function evidenceSummary(group: Group, meetings: MeetingView[], members: Record<string, MemberState>, repayment: { due: number; got: number; rows?: { missed: number }[] }): Evidence | null;
export function percentage(numerator: number, denominator: number): number | null;
