import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendDigit, samePayment } from '../src/confirmation.mjs';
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
