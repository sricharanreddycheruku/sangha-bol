import type { Entry, Group } from './src/ledger';
export function checkMeetingEvents(log: readonly Entry[]): { ok: boolean; index: number; reason: string | null };

export const MAX_MONEY: number;
export function isObj(v: unknown): v is Record<string, unknown>;
export function money(v: unknown): boolean;
export function loanTerms(amount: unknown, months: unknown): boolean;
export function validGroup(g: unknown): g is Group;
export function validEntryValues(e: Entry, ids: Set<string>): boolean;

export function validReceiptOrigin(e: Entry): boolean;

export function checkFinancialEvents(group: Group, log: readonly Entry[]): { ok: boolean; index: number; reason: string | null };

export type Reconciliation = { status: 'not_counted' } | { status: 'matched' | 'difference'; actual: number; difference: number; note: string };
export function makeReconciliation(expected: number, amountText: string, direction: 'deposit' | 'withdraw', reason?: string): Reconciliation | null;
export function validReconciliation(value: unknown, expected: number): value is Reconciliation;

export interface LoanVote { rule: 'majority_present'; present: number; support: number; oppose: number; abstain: number }
export function makeLoanVote(present: number, support: number, oppose: number, abstain: number): LoanVote | null;
export function validLoanVote(vote: unknown): vote is LoanVote;
export function voteAllowsLoan(vote: unknown): boolean;

export function voteAttendanceConflict(a: Entry, b: Entry): boolean;
