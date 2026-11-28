import type { LoanVote } from '../meeting-rules.mjs';

/** Immutable terms read aloud before a loan decision is committed. */
export interface LoanTerms {
  member: string; amount: number; months: number; rate: number; purpose: string;
  meetingId: string; head: string | null;
  vote?: LoanVote;
}
export function sameLoanTerms(a: LoanTerms, b: LoanTerms): boolean {
  return a.member === b.member && a.amount === b.amount && a.months === b.months &&
    a.rate === b.rate && a.purpose === b.purpose && a.meetingId === b.meetingId && a.head === b.head && (
      (!a.vote && !b.vote) || (!!a.vote && !!b.vote && a.vote.rule === b.vote.rule && a.vote.present === b.vote.present && a.vote.support === b.vote.support && a.vote.oppose === b.vote.oppose && a.vote.abstain === b.vote.abstain)
    );
}
