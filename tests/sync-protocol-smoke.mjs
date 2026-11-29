import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchesSyncSnapshot,parseJoinCode} from '../sync-delta.mjs';
test('acknowledgment matches count head setup and has no hidden data',()=>{
  const head='0'.repeat(64),setup='a'.repeat(64), good={count:0,head,setup};
  assert.equal(matchesSyncSnapshot(good,0,head,setup,true),true);
  assert.equal(matchesSyncSnapshot({count:0,head},0,head,setup),true);
  assert.equal(matchesSyncSnapshot({count:0,head},0,head,setup,true),false);
  for(const bad of [null,[],{...good,count:'0'},{...good,count:1},{...good,head:'b'.repeat(64)},{...good,setup:'b'.repeat(64)},{...good,backup:{}},{...good,delta:null},{...good,probe:false}]) assert.equal(matchesSyncSnapshot(bad,0,head,setup),false);
});
test('exact credential and explicit single join link only',()=>{
  const groupId='abcDEF123_-x',token='tok_0123456789abcdefXY', code=groupId+'.'+token;
  for(const v of [code,' '+code+' ','https://x.example/?join='+code,'https://x.example/#join='+code]) assert.deepEqual(parseJoinCode(v),{groupId,token});
  for(const v of ['prefix '+code,'x'.repeat(65)+'.'+token,'https://x.example/'+code,'ftp://x.example/#join='+code,'https://x.example/?join='+code+'#join='+code,'https://x.example/?join='+code+'&join='+code,'https://user:pass@x.example/#join='+code]) assert.equal(parseJoinCode(v),null);
});
