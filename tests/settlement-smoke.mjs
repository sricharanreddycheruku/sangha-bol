import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settlementPreview, parsePool } from '../src/reports/settlement.mjs';
const member = (id, savings, outstanding = 0) => ({ id, savings, outstanding });
const paid = r => r.rows.reduce((n, row) => n + row.payout, 0);
test('allocates the exact provided pool, not ledger savings, including surplus and shortfall', () => {
  const rows = [member('a',100), member('b',200)];
  const surplus = settlementPreview(rows, 360);
  assert.deepEqual(surplus.rows.map(r => r.payout), [120,240]);
  assert.equal(surplus.difference, 60);
  const shortage = settlementPreview(rows, 150);
  assert.deepEqual(shortage.rows.map(r => r.payout), [50,100]);
  assert.equal(shortage.difference, -150);
  assert.equal(paid(surplus), 360);
  assert.equal(paid(shortage), 150);
});
test('largest remainders conserve every rupee and break ties independently of input ordering', () => {
  const rows = [member('c',1),member('a',1),member('b',1)];
  const r = settlementPreview(rows, 2);
  assert.deepEqual(r.rows.map(x => [x.id,x.payout]), [['c',0],['a',1],['b',1]]);
  assert.equal(paid(r), 2);
  assert.deepEqual(settlementPreview(rows.slice().reverse(), 2).rows.map(x => [x.id,x.payout]).sort(), r.rows.map(x => [x.id,x.payout]).sort());
  assert.deepEqual(settlementPreview([member('a',0),member('b',3)],1).rows.map(x => x.payout),[0,1]);
});
test('uses exact arithmetic when products exceed safe Number precision', () => {
  const M = Number.MAX_SAFE_INTEGER;
  const r = settlementPreview([member('a',M-1),member('b',1)],M);
  assert.deepEqual(r.rows.map(x => x.payout), [M-1,1]);
  assert.equal(paid(r), M);
});
test('blocks outstanding loans, invalid or duplicate balances and missing positive savings', () => {
  for (const rows of [[],[member('a',0)],[member('a',1,1)],[member('a',-1)],[member('a',1.5)],[member('a',1),member('a',2)],[member('a',Number.MAX_SAFE_INTEGER),member('b',1)]])
    assert.equal(settlementPreview(rows, 100), null);
  for (const n of [-1,0.1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]) assert.equal(settlementPreview([member('a',1)],n),null);
  assert.equal(paid(settlementPreview([member('a',1)],0)),0);
});
test('explicit zero cash is accepted; empty, fractional, negative and unsafe input is not', () => {
  assert.equal(parsePool('0'),0);
  assert.equal(parsePool('100'),100);
  for (const input of ['', ' 0', '1.5', '-1', '1e3', '9007199254740992']) assert.equal(parsePool(input),null);
});
