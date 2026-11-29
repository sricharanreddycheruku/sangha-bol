import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localReportVoice } from '../src/reports/local-report-voice.mjs';
import { evidenceSummary, percentage } from '../src/reports/evidence.mjs';
const group = { members: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
const members = { a: { savingsTotal: 100, loanOutstanding: 0 }, b: { savingsTotal: 200, loanOutstanding: 20 }, c: { savingsTotal: 300, loanOutstanding: 30 } };
const meeting = (date, patch = {}) => ({ date, locked: true, attendance: { a: 'present', b: 'absent' }, turns: { a: { values: { savings: 0 } } }, totals: { savings: 0, principal: 10, interest: 5, fines: 0, loansGiven: 20, cash: -5 }, ...patch });
const repayment = { due: 20, got: 10 };
test('closed meeting evidence excludes open meetings and keeps unknown attendance separate', () => {
  const a = meeting('2026-11-01'), b = meeting('2026-12-01', { locked: false });
  const result = evidenceSummary(group, [a,b], members, repayment);
  assert.equal(result.closedMeetings, 1);
  assert.equal(result.lastDate, a.date);
  assert.deepEqual(result.counts, { present: 1, absent: 1, unmarked: 1, paidPresent: 1 });
  assert.equal(result.flow.principal, 10);
  assert.equal(result.savingsBalance, 600);
  assert.equal(result.loanBalance, 50);
  assert.equal(result.principalDue, 20);
  assert.equal(result.principalCollectedAgainstDue, 10);
  assert.equal(result.cash.planned, -5);
});
test('unrecorded payments are not counted as explicit zero and no count is not a match', () => {
  const a = meeting('2026-11-01', { attendance: { a: 'present', b: 'present' }, reconciliation: { status: 'not_counted' } });
  const result = evidenceSummary(group, [a], members, repayment);
  assert.equal(result.counts.paidPresent, 1);
  assert.equal(result.counts.present, 2);
  assert.equal(result.cash.notCounted, 1);
  assert.equal(result.cash.counted, 0);
  assert.equal(result.cash.matched, 0);
});
test('absolute differences cannot cancel between meetings and no data means no evidence', () => {
  const data = [meeting('a', { reconciliation: { status: 'difference', difference: -10 } }), meeting('b', { reconciliation: { status: 'difference', difference: 10 } }), meeting('c', { reconciliation: { status: 'matched', difference: 0 } }), meeting('d')];
  const result = evidenceSummary(group, data, members, repayment);
  assert.deepEqual(result.cash, { planned: -20, counted: 3, matched: 1, difference: 2, notCounted: 1, absoluteDifference: '20' });
  assert.equal(evidenceSummary(group, [], members, repayment), null);
  assert.equal(evidenceSummary(group, [meeting('x', { locked: false })], members, repayment), null);
});
test('percentages retain denominators and never invent zero for missing evidence', () => {
  assert.equal(percentage(1, 3), 33.3);
  assert.equal(percentage(2, 3), 66.7);
  assert.equal(percentage(0, 3), 0);
  assert.equal(percentage(0, 0), null);
  assert.equal(percentage(4, 3), null);
  assert.equal(percentage(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), 100);
});

test('cash discrepancy totals remain exact beyond Number.MAX_SAFE_INTEGER', () => {
  const large = Number.MAX_SAFE_INTEGER;
  const result = evidenceSummary(group, [meeting('a', { reconciliation: { status: 'difference', difference: large } }), meeting('b', { reconciliation: { status: 'difference', difference: 2 } })], members, repayment);
  assert.equal(result.cash.absoluteDifference, '9007199254740993');
});

test('summarizes SHG practice evidence without grading the group-selected meeting frequency', () => {
  const a = meeting('2026-11-01', { loans: [{ values: { decision: 'given' } }] });
  const b = meeting('2026-11-08', { loans: [{ values: { decision: 'given' } }] });
  const result = evidenceSummary(group, [a,b], members, { due: 20, got: 10, rows: [{ missed: 2 }, { missed: 1 }, { missed: 0 }] });
  assert.equal(result.loansDisbursedCount, 2);
  assert.equal(result.missedInstallments, 3);
  assert.equal(result.membersWithMissed, 2);
  assert.equal(result.membersAtRisk, 1);
  assert.deepEqual(result.meetingGapDays, { min: 7, max: 7 });
});

test('only closed, given loans contribute to practice counts and irregular gaps remain descriptive', () => {
  const given = { values: { decision: 'given' } };
  const a = meeting('2026-11-01', { loans: [given, { values: { decision: 'denied' } }] });
  const b = meeting('2026-11-01');
  const c = meeting('2026-11-21', { loans: [given] });
  const open = meeting('2026-12-01', { locked: false, loans: [given, given] });
  const result = evidenceSummary(group, [a,b,c,open], members, { due: 0, got: 0 });
  assert.equal(result.loansDisbursedCount, 2);
  assert.deepEqual(result.meetingGapDays, { min: 0, max: 20 });
  assert.equal(result.missedInstallments, 0);
  assert.equal(result.membersWithMissed, 0);
  assert.equal(result.membersAtRisk, 0);
  assert.equal(percentage(result.principalCollectedAgainstDue, result.principalDue), null);
  assert.equal(evidenceSummary(group, [a,open], members, repayment).meetingGapDays, null);
});

test('percentage rejects unsafe and malformed inputs and rounds exact half-up boundaries', () => {
  for (const [n, d] of [[-1, 2], [1, -2], [1.1, 2], [1, Infinity], [NaN, 2], [1, Number.MAX_SAFE_INTEGER + 1]]) {
    assert.equal(percentage(n, d), null);
  }
  assert.equal(percentage(1, 16), 6.3);
  assert.equal(percentage(15, 16), 93.8);
});

test('financial read-back never selects remote, unknown or wrong-language voices', () => {
  const remote = { lang: 'te-IN', localService: false };
  const unknown = { lang: 'te-IN' };
  const other = { lang: 'hi-IN', localService: true };
  const regional = { lang: 'te-US', localService: true };
  const preferred = { lang: 'TE_IN', localService: true };
  assert.equal(localReportVoice([remote, unknown, other], 'te'), undefined);
  assert.equal(localReportVoice([remote, regional, preferred], 'te'), preferred);
  assert.equal(localReportVoice([remote, regional], 'te'), regional);
  assert.equal(localReportVoice([other], 'hi'), other);
  assert.equal(localReportVoice([], 'en'), undefined);
});
