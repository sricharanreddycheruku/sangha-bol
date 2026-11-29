import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendDigit, samePayment, isExplicitApproval, conflictingLoanReadings, conflictingLoanActions, loanDraftForBorrower } from '../src/confirmation.mjs';
test('explicit zero survives keypad entry and differs from an empty field', () => {
  assert.equal(appendDigit('', '0'), '0');
  assert.equal(appendDigit('0', '0'), '0');
  assert.equal(appendDigit('0', '4'), '4');
  assert.equal(appendDigit('1234567890', '1'), '1234567890');
  assert.equal(appendDigit('12', '-'), '12');
});
test('payment confirmation binds all four amounts and current ledger head', () => {
  const a = { head: 'h', member: 'm', meetingId: 'mt', corrects: null, values: { savings: 0, principal: 0, interest: 0, fine: 0 } };
  assert.equal(samePayment(a, {...a}), true);
  assert.equal(samePayment(null, a), false);
  for (const key of Object.keys(a.values)) assert.equal(samePayment(a, {...a, values: {...a.values, [key]: 100}}), false);
  for (const key of ['head','member','meetingId','corrects']) assert.equal(samePayment(a, {...a, [key]: 'changed'}), false);
});

test('approval requires an exact affirmative in every nonempty recognition alternative', () => {
  for (const yes of ['yes', 'సరే!', 'అవునండి', 'हाँ जी', 'ठीक है', 'sare', 'ji haan']) assert.equal(isExplicitApproval([yes]), true, yes);
  for (const alts of [[], [''], ['yes', 'no'], ['sare', '200'], ['yes but wrong'], ['yes 500'], ['sare kaadu'], ['yes', 'unrelated'], ['as due']]) assert.equal(isExplicitApproval(alts), false, JSON.stringify(alts));
  assert.equal(isExplicitApproval(['sare', 'అవును']), true);
});
test('loan alternatives that disagree on name, principal, term, rate or purpose require selection', () => {
  const reading = { member: 'A', amount: 500, months: 5, rate: .01, purpose: 'goats' };
  assert.equal(conflictingLoanReadings([reading, {...reading}]), false);
  assert.equal(conflictingLoanReadings([reading, { member: null }]), false);
  for (const change of [{member:'B'}, {amount:600}, {months:6}, {rate:.02}, {purpose:'medical'}]) assert.equal(conflictingLoanReadings([reading, {...reading, ...change}]), true);
});

test('loan commands cannot be inferred from competing transcripts', () => {
  for (const action of ['given','refuse','nextmonth','close','next','approve']) {
    assert.equal(conflictingLoanActions([[action], []]), true);
    assert.equal(conflictingLoanActions([[action], [action]]), false);
  }
  assert.equal(conflictingLoanActions([['given','refuse']]), true);
  assert.equal(conflictingLoanActions([['given'],['nextmonth']]), true);
  assert.equal(conflictingLoanActions([[],[]]), false);
});
test('borrower changes never carry over an old loan or rate', () => {
  const draft = {amount:1000, months:5, purpose:'goats', rate:0.02};
  assert.deepEqual(loanDraftForBorrower('a','b',draft,{}), {amount:null, months:null, purpose:'', rate:null});
  assert.deepEqual(loanDraftForBorrower('a','b',draft,{amount:500,purpose:'medical'}), {amount:500,months:null,purpose:'medical',rate:null});
  assert.deepEqual(loanDraftForBorrower('a','b',draft,{amount:500,months:3,rate:0}), {amount:500,months:3,purpose:'',rate:0});
  assert.deepEqual(loanDraftForBorrower(null,'b',draft,{}),draft);
  assert.deepEqual(loanDraftForBorrower('a','a',draft,{}),draft);
});
