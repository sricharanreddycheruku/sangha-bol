import type { TurnValues } from '../ledger';
export type CashField = keyof TurnValues | 'loan';
export interface CashRow {
  key: string; member: string; field: CashField; recorded: number;
  due?: number; sign: 1 | -1; missing?: boolean;
}
export interface CashHypothesis {
  key: string; member: string; field: CashField; recorded: number;
  suggested: number; delta: number;
  kind: 'due' | 'missing' | 'extraZero' | 'missingZero' | 'swapped' | 'notPaid';
}
export function cashReview(rows: readonly CashRow[], difference: number): { matches: CashHypothesis[][]; limited: boolean };
