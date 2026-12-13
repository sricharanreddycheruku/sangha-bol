import { expect, test } from 'vitest';
import { expectedFor, type MemberState } from '../src/ledger';
import { optionsFor } from '../src/live/options';
import { sampleGroup } from '../src/sample';

const group = sampleGroup();
const borrower: MemberState = { savingsTotal: 3300, loanOutstanding: 7000, instalment: 1000 };
const saver: MemberState = { savingsTotal: 3000, loanOutstanding: 0, instalment: 0 };
const keys = (m: MemberState, paid = {}, missed = 0) => {
  const can = optionsFor(expectedFor(group, m), m, paid, missed);
  return [...can.parts.map((p) => `${p.key} ${p.left}`), ...(can.loan ? ['loan'] : []), ...(can.fine ? ['fine'] : [])];
};

test('a member with no loan can save and take a new loan', () => {
  expect(keys(saver)).toEqual(['savings 100', 'loan']);
});

test('a borrower sees savings, instalment and interest, never a new loan', () => {
  expect(keys(borrower)).toEqual(['savings 100', 'instalment 1000', 'interest 70']);
});

test('what she has paid today leaves the card, the rest of a part payment stays', () => {
  expect(keys(borrower, { savings: 100, principal: 400 })).toEqual(['instalment 600', 'interest 70']);
  expect(keys(borrower, { savings: 100, principal: 1000, interest: 70 })).toEqual([]);
});

test('a fine shows only after an earlier missed instalment, once', () => {
  expect(keys(borrower, {}, 1)).toContain('fine');
  expect(keys(borrower, { fine: 10 }, 1)).not.toContain('fine');
});
