import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cashReview } from '../src/reports/cash-review.mjs';
const row = (key, recorded, due, extra = {}) => ({ key, member: key, field: 'savings', recorded, due, sign: 1, ...extra });
const exact = (result, difference) => {
  for (const match of result.matches) {
    assert.equal(match.reduce((sum, item) => sum + item.delta, 0), difference);
    assert.equal(new Set(match.map(item => item.key)).size, match.length);
  }
};
test('cash review explains a slipped zero and prioritizes known due amounts', () => {
  const result = cashReview([row('a', 1000, 100), row('b', 1000, 1000)], -900);
  assert.equal(result.matches[0][0].kind, 'due');
  assert.equal(result.matches[0][0].member, 'a');
  assert.ok(result.matches.some(m => m.length === 1 && m[0].kind === 'extraZero'));
  exact(result, -900);
});
test('cash review identifies missing payment and reverses loan direction correctly', () => {
  const rows = [row('a', 0, 100, { missing: true }), row('loan', 1000, undefined, { sign: -1, field: 'loan' })];
  assert.equal(cashReview(rows, 100).matches[0][0].kind, 'missing');
  const result = cashReview(rows, 900);
  assert.ok(result.matches.some(m => m.length === 1 && m[0].suggested === 100 && m[0].field === 'loan'));
  exact(result, 900);
});
test('two complementary discrepancies never reuse the same ledger field', () => {
  const rows = [row('a', 100, 80), row('b', 100, 70)];
  const result = cashReview(rows, -50);
  assert.ok(result.matches.some(m => m.length === 2 && m.every(c => c.kind === 'due')));
  exact(result, -50);
  assert.equal(cashReview([row('a', 100, 80)], -120).matches.length, 0);
});
test('transposed digits are exact hypotheses and input stays unchanged', () => {
  const rows = [row('a', 120, undefined)];
  const before = JSON.stringify(rows);
  assert.ok(cashReview(rows, 90).matches.some(m => m[0].kind === 'swapped' && m[0].suggested === 210));
  assert.equal(JSON.stringify(rows), before);
  assert.deepEqual(cashReview(rows, 0), { matches: [], limited: false });
  assert.deepEqual(cashReview(rows, 0.5), { matches: [], limited: false });
});
test('review is bounded and ignores invalid amounts and duplicate keys', () => {
  const rows = Array.from({ length: 2100 }, (_, i) => row(String(i), 100, 0));
  const result = cashReview(rows, -100);
  assert.equal(result.matches.length, 8);
  assert.equal(result.limited, true);
  exact(result, -100);
  assert.equal(cashReview([row('bad', -5, 0), row('bad2', 1.5, 0)], 5).matches.length, 0);
  assert.equal(cashReview([row('a', 100, 80), row('a', 100, 70)], -50).matches.length, 0);
});
