import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requiredBuildFiles, buildReady } from '../build-readiness.mjs';
const html='<script type="module" src="/assets/main-abc.js"></script><link href="/assets/main-abc.css">';
const manifest={main:{file:'assets/main-abc.js',css:['assets/main-abc.css']},reports:{file:'assets/reports-def.js'}};
test('ready requires entry assets and every lazy chunk',async()=>{
  const files=requiredBuildFiles(html,manifest);
  assert.ok(files.includes('assets/reports-def.js'));
  assert.ok(files.includes('sw.js'));
  assert.ok(files.includes('byte-range.mjs'));
  assert.ok(files.includes('icon-512.png'));
  assert.equal(await buildReady(p=>p==='index.html'?html:JSON.stringify(manifest),()=>true),true);
  assert.equal(await buildReady(p=>p==='index.html'?html:JSON.stringify(manifest),p=>p!=='assets/reports-def.js'),false);
});
test('rejects mixed deploys, malformed manifests and traversal',async()=>{
  assert.equal(requiredBuildFiles(html,{main:{file:'assets/old.js'}}),null);
  assert.equal(requiredBuildFiles(html,{...manifest,evil:{file:'assets/../secret'}}),null);
  assert.equal(requiredBuildFiles(html,{...manifest,evil:{file:'assets/test.js',css:'oops'}}),null);
  assert.equal(requiredBuildFiles('',manifest),null);
  assert.equal(await buildReady(()=>'{broken',()=>true),false);
  assert.equal(await buildReady(()=>{throw Error('missing')},()=>true),false);
});
