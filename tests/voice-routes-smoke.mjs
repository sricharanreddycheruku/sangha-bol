import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveVoiceRoutes, conflictingTargets } from '../src/app/voice-routes.mjs';
const member = (...names) => ({kind:'member', names, ambiguous:names.length>1});
const cmd = kind => ({kind,names:[]});
test('competing member readings cannot silently select a member', () => {
  assert.deepEqual(resolveVoiceRoutes([member('Lakshmi'),member('Padma')]),{kind:'choose',names:['Lakshmi','Padma']});
  assert.deepEqual(resolveVoiceRoutes([member('Lakshmi'),member()]),{kind:'choose',names:['Lakshmi']});
  assert.deepEqual(resolveVoiceRoutes([member('Lakshmi','Padma'),member('Lakshmi')]),{kind:'choose',names:['Lakshmi','Padma']});
  assert.deepEqual(resolveVoiceRoutes([member('Lakshmi'),member('Lakshmi')]),{kind:'member',names:['Lakshmi']});
});
test('a conflicting alternative can never start a meeting or share a file', () => {
  for (const a of ['start','share']) {
    assert.deepEqual(resolveVoiceRoutes([cmd(a),member('Lakshmi')]),{kind:'retry',names:[]});
    assert.deepEqual(resolveVoiceRoutes([cmd(a),cmd('retry')]),{kind:'retry',names:[]});
    assert.deepEqual(resolveVoiceRoutes([cmd(a),cmd(a)]),{kind:a,names:[]});
  }
  assert.deepEqual(resolveVoiceRoutes([]),{kind:'retry',names:[]});
});

test('semantic target comparison keeps attendance and payment subjects separate', () => {
  assert.equal(conflictingTargets([['present','a'],['present','b']]),true);
  assert.equal(conflictingTargets([['absent','a'],['present','a']]),true);
  assert.equal(conflictingTargets([['present','a'],['present','a']]),false);
  assert.equal(conflictingTargets([['no-payment'],['present','a']]),true);
  assert.equal(conflictingTargets([]),false);
});
