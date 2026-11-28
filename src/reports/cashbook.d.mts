import type { Entry, Group, MeetingView } from '../ledger';
export interface CashbookRow {
  id: string; date: string; present: number; absent: number; unmarked: number;
  savings: number; principal: number; interest: number; fines: number; loansGiven: number;
  expectedNetCash: number; countStatus: 'not_counted' | 'matched' | 'difference';
  countedNetCash: number | ''; difference: number | ''; note: string;
  entryCount: number; startHash: string; closeHash: string;
}
export interface Cashbook { rows: CashbookRow[]; sample: boolean; groupName: string; sourceHead: string | null; entryCount: number }
export function cashbookRows(group: Group, meetings: MeetingView[], log: Entry[]): Cashbook | null;
