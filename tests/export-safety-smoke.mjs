import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameExportSnapshot, exactWaText } from '../src/reports/export-safety.mjs';
test('approval expires if any export identity changes',()=>{
  const group={},log=[],a={group,log,meeting:'one'};
  assert.equal(sameExportSnapshot(a,{...a}),true);
  assert.equal(sameExportSnapshot(a,{...a,group:{}}),false);
  assert.equal(sameExportSnapshot(a,{...a,log:[]}),false);
  assert.equal(sameExportSnapshot(a,{...a,meeting:'two'}),false);
  assert.equal(sameExportSnapshot(a,null),false);
  assert.equal(sameExportSnapshot(null,a),false);
});
test('whole receipt only, never a shortened code',()=>{
  const text='రసీదు ABC-DEF';
  assert.equal(exactWaText(text),encodeURIComponent(text));
  assert.equal(exactWaText(text,encodeURIComponent(text).length),encodeURIComponent(text));
  assert.equal(exactWaText(text,encodeURIComponent(text).length-1),null);
  assert.equal(exactWaText(''),null);
  assert.equal(exactWaText('x',-1),null);
  assert.equal(exactWaText('\ud800'),null);
});
