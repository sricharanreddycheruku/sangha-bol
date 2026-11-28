import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cashbookRows } from '../src/reports/cashbook.mjs';
const group = { name:'Test group', sample:true, members:[{id:'a'},{id:'b'},{id:'c'}] };
const meeting = (patch={}) => ({
  id:'m1', date:'2026-11-29', locked:true,
  attendance:{a:'present',b:'absent'}, turns:{}, loans:[],
  totals:{present:1,savings:100,principal:50,interest:10,fines:5,loansGiven:20,cash:145},
  ...patch
});
const log = [
  {id:'s',type:'start',meetingId:'m1',hash:'s'.repeat(64),values:{date:'2026-11-29'}},
  {id:'c',type:'close',meetingId:'m1',hash:'c'.repeat(64),values:{}}
];
test('builds a cashbook from closed meeting totals and keeps unmarked attendance separate', () => {
  const result=cashbookRows(group,[meeting()],log);
  assert.equal(result.rows[0].present,1);
  assert.equal(result.rows[0].absent,1);
  assert.equal(result.rows[0].unmarked,1);
  assert.equal(result.rows[0].expectedNetCash,145);
  assert.equal(result.rows[0].countStatus,'not_counted');
  assert.equal(result.rows[0].closeHash,'c'.repeat(64));
  assert.equal(result.sample,true);
});
test('includes counted cash and a signed discrepancy only when the arithmetic matches', () => {
  const matched=cashbookRows(group,[meeting({reconciliation:{status:'matched',actual:145,difference:0,note:''}})],log);
  assert.equal(matched.rows[0].countedNetCash,145);
  assert.equal(matched.rows[0].difference,0);
  const diff=cashbookRows(group,[meeting({reconciliation:{status:'difference',actual:150,difference:5,note:'counted twice'}})],log);
  assert.equal(diff.rows[0].difference,5);
  assert.equal(diff.rows[0].note,'counted twice');
});
test('refuses invalid reconciliation arithmetic and unknown status', () => {
  assert.equal(cashbookRows(group,[meeting({reconciliation:{status:'difference',actual:150,difference:4,note:'wrong'}})],log),null);
  assert.equal(cashbookRows(group,[meeting({reconciliation:{status:'unknown',actual:145,difference:0,note:''}})],log),null);
});
test('requires every meeting to be closed and linked to start and close events', () => {
  assert.equal(cashbookRows(group,[meeting({locked:false})],log),null);
  assert.equal(cashbookRows(group,[meeting()],log.slice(0,1)),null);
  assert.equal(cashbookRows(group,[],log),null);
  assert.equal(cashbookRows(group,[meeting({id:'other'})],log),null);
});
test('rejects totals or attendance that cannot be reconciled to group membership', () => {
  assert.equal(cashbookRows(group,[meeting({totals:{...meeting().totals,cash:1.5}})],log),null);
  assert.equal(cashbookRows(group,[meeting({attendance:{a:'present',b:'present',c:'present'}})],log),null);
});
