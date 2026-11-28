import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseCount, countDigits, countPrefix } from '../src/reports/cash-count.mjs';
test('count commands require an explicit settlement direction and accept native digits', () => {
  assert.deepEqual(chooseCount(['cash counted withdraw 4,850'], countDigits), { kind: 'count', count: { direction:'withdraw', amount:4850 } });
  assert.deepEqual(chooseCount(['లెక్కించిన జమ ౧౦౦'], countDigits), { kind:'count', count:{ direction:'deposit', amount:100 } });
  assert.deepEqual(chooseCount(['गिनी निकासी १००'], countDigits), { kind:'count', count:{ direction:'withdraw', amount:100 } });
  assert.deepEqual(chooseCount(['counted deposit 0'], countDigits), { kind:'count', count:{ direction:'deposit', amount:0 } });
  assert.equal(countPrefix('withdraw 100'),null);
  assert.deepEqual(chooseCount(['yes'], countDigits), {kind:'none'});
});
test('ambiguous amount, direction, or approval alternative cannot select a count', () => {
  for (const alternatives of [
    ['counted deposit 100','counted deposit 200'],
    ['counted deposit 100','counted withdraw 100'],
    ['counted deposit 100','yes'],
    ['counted deposit 100','counted deposit unknown']
  ]) assert.equal(chooseCount(alternatives,countDigits).kind,'ambiguous');
  assert.equal(chooseCount(['counted deposit 100','cash counted deposit 100'],countDigits).kind,'count');
});
test('malformed, negative, fractional, unsafe and multiple digit amounts are rejected', () => {
  for (const text of ['', '-100','1.5','1e3','100 200','1,2,3','9007199254740992']) assert.equal(countDigits(text),null);
  assert.equal(countDigits('₹ 1,23,456'),123456);
  assert.equal(countDigits('1,234,567'),1234567);
  assert.equal(chooseCount(['counted deposit'],countDigits).kind,'invalid');
});
