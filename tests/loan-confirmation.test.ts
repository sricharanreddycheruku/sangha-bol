import { describe, expect, it } from 'vitest';
import { sameLoanTerms, type LoanTerms } from '../src/loan-confirmation';

const terms: LoanTerms = { member: 'm1', amount: 5000, months: 10, rate: 0.01, purpose: 'seeds', meetingId: 'meet', head: 'head' };
describe('loan readback snapshot', () => {
  it('accepts the unchanged terms', () => expect(sameLoanTerms(terms, {...terms})).toBe(true));
  it.each([{member:'m2'}, {amount:6000}, {months:12}, {rate:0.02}, {purpose:'tools'}, {meetingId:'other'}, {head:'new'}])('rejects a changed term: %j', change => {
    expect(sameLoanTerms(terms, {...terms, ...change})).toBe(false);
  });
});

it('a changed vote invalidates the confirmed loan terms', () => {
  const vote = { rule: 'majority_present' as const, present: 5, support: 3, oppose: 1, abstain: 1 };
  const original = { ...terms, vote };
  expect(sameLoanTerms(original, { ...original, vote: { ...vote } })).toBe(true);
  expect(sameLoanTerms(original, terms)).toBe(false);
  expect(sameLoanTerms(original, { ...original, vote: { ...vote, support: 2, oppose: 2 } })).toBe(false);
});
