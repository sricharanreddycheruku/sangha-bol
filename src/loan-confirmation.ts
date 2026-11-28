/** Immutable terms read aloud before a loan decision is committed. */
export interface LoanTerms {
  member: string; amount: number; months: number; rate: number; purpose: string;
  meetingId: string; head: string | null;
}
export function sameLoanTerms(a: LoanTerms, b: LoanTerms): boolean {
  return a.member === b.member && a.amount === b.amount && a.months === b.months &&
    a.rate === b.rate && a.purpose === b.purpose && a.meetingId === b.meetingId && a.head === b.head;
}
