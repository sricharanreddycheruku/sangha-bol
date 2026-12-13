import { canGiveLoan, type Expected, type MemberState } from '../ledger';

export type Part = 'savings' | 'instalment' | 'interest';
export interface MemberOptions {
  /** What she still owes today: `due` for the whole meeting, `left` after what she has already paid. */
  parts: { key: Part; due: number; left: number }[];
  /** Only a member with no loan can take a new one. */
  loan: boolean;
  /** Only after an instalment was missed or short in an earlier closed meeting, and not yet fined today. */
  fine: boolean;
}

type Paid = { savings?: unknown; principal?: unknown; interest?: unknown; fine?: unknown };

/** What the member on the screen can do now. `books` is her state with today's entries, `missed` her run of missed instalments. */
export function optionsFor(owes: Expected | null, books: MemberState | undefined, paid: Paid | undefined, missed: number): MemberOptions {
  const left = (due: number, got: unknown) => Math.max(0, due - (Number(got) || 0));
  const parts = owes ? [
    { key: 'savings' as const, due: owes.savings, left: left(owes.savings, paid?.savings) },
    { key: 'instalment' as const, due: owes.instalment, left: left(owes.instalment, paid?.principal) },
    { key: 'interest' as const, due: owes.interest, left: left(owes.interest, paid?.interest) },
  ].filter((part) => part.left > 0) : [];
  return { parts, loan: !!books && canGiveLoan(books), fine: missed > 0 && !(Number(paid?.fine) > 0) };
}
