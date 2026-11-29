import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byteRange } from '../public/byte-range.mjs';
test('valid closed, open and suffix ranges',()=>{
  assert.deepEqual(byteRange('bytes=0-4',10),{kind:'partial',start:0,end:4});
  assert.deepEqual(byteRange('bytes=8-',10),{kind:'partial',start:8,end:9});
  assert.deepEqual(byteRange('bytes=-3',10),{kind:'partial',start:7,end:9});
  assert.deepEqual(byteRange('bytes=-100',10),{kind:'partial',start:0,end:9});
  assert.deepEqual(byteRange('bytes=5-100',10),{kind:'partial',start:5,end:9});
});
test('invalid, unsupported or unsatisfiable requests',()=>{
  for(const h of ['bytes=10-','bytes=4-3','bytes=-0','bytes=9007199254740992-']) assert.equal(byteRange(h,10).kind,'unsatisfiable');
  for(const h of ['bytes=-','items=0-2','bytes=0-1,3-4','garbage']) assert.equal(byteRange(h,10).kind,'ignore');
  assert.equal(byteRange('bytes=0-',0).kind,'unsatisfiable');
  assert.equal(byteRange(null,10).kind,'full');
});
