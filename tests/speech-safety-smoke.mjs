import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomProfile, quietTake, joinFinals, speechLevel, playbackLease } from '../src/speech-safety.mjs';
test('loud calibration actually reaches the noisy warning', () => {
  const p = roomProfile([.06,.07,.08,.09]);
  assert.equal(p.floor,.06);
  assert.equal(p.trigger,speechLevel(.02));
  assert.equal(quietTake(p.floor,.2),'noisy');
});
test('immediate speech is not allowed to raise the trigger indefinitely', () => {
  const p = roomProfile([.002,.35,.4,.35]);
  assert.equal(p.floor,.002);
  assert.equal(p.trigger,.015);
  assert.equal(quietTake(p.floor,.4),'ok');
});
test('empty or malformed samples do not poison calibration', () => {
  assert.deepEqual(roomProfile([NaN,Infinity,-1,2]),{floor:0,trigger:.015});
  assert.deepEqual(roomProfile([]),{floor:0,trigger:.015});
});
test('keeps competing segment hypotheses while removing blank duplicates', () => {
  assert.deepEqual(joinFinals([[' savings 100 ','savings 200',''],['fine 0','fine 10','fine 0']]),['savings 100 , fine 0','savings 200 , fine 0','savings 100 , fine 10']);
  assert.deepEqual(joinFinals([['','  '],[]]),[]);
  assert.deepEqual(joinFinals([[' yes ','yes']]),['yes']);
});

test('cancelled playback cannot regain ownership after delayed completion', () => {
  const a = playbackLease(), b = playbackLease();
  assert.equal(a.active(),true);
  assert.equal(a.close(),true);
  assert.equal(a.signal.aborted,true);
  assert.equal(a.active(),false);
  assert.equal(a.close(),false);
  assert.equal(b.active(),true);
  assert.equal(b.signal.aborted,false);
  assert.equal(b.close(),true);
});
