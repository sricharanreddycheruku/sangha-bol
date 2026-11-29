import type { TurnValues } from './ledger';
export interface PaymentSnapshot { head: string | null; member: string; meetingId: string; corrects: string | null; values: TurnValues }
export function appendDigit(value: string, digit: string): string;
export function samePayment(a: PaymentSnapshot | null, b: PaymentSnapshot): boolean;

export function isExplicitApproval(alternatives: readonly string[]): boolean;
export function conflictingLoanReadings(readings: readonly { member?: string | null; amount?: number | null; months?: number | null; rate?: number | null; purpose?: string }[]): boolean;

export function conflictingLoanActions(actions: readonly (readonly string[])[]): boolean;
export interface LoanDraft { amount: number | null; months: number | null; purpose: string; rate: number | null }
export function loanDraftForBorrower(previous: string | null, next: string, draft: LoanDraft, spoken: Partial<LoanDraft>): LoanDraft;
