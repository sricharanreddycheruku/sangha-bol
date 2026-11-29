import {test} from 'node:test';
import assert from 'node:assert/strict';
import {speechEvidence} from '../src/speechtest/evidence.mjs';
test('first attempt and manual correction are separate; no transcript or identity leaks',()=>{
 const rows=[{no:1,auto:true,tries:1,manual:null,listenMs:1200,engine:'local',heard:'PRIVATE NAME'},{no:2,auto:false,tries:1,manual:true,listenMs:2000,engine:'browser'},{no:3,auto:true,tries:2,manual:null,listenMs:500,engine:'sarvam'},{no:4,auto:false,tries:1,error:'no-speech',engine:'local'}];
 const e=speechEvidence(rows,9,false);
 assert.equal(e.tried,4);assert.equal(e.complete,false);assert.equal(e.firstAttemptCorrect,1);assert.equal(e.finalCorrect,3);
 assert.equal(e.retries,1);assert.equal(e.overrides,1);assert.equal(e.recognitionErrors,1);
 assert.equal(e.latencySamples,2);assert.equal(e.medianMs,1200);assert.equal(e.p90Ms,2000);
 assert.equal(e.engines.local,2);assert.equal(e.realVoiceTried,4);
 assert.equal(JSON.stringify(e).includes('PRIVATE NAME'),false);
});
test('typed simulations never count as voice, duplicate or invalid rows never inflate counts',()=>{
 const e=speechEvidence([{no:1,auto:true,tries:1,listenMs:2,engine:'local'},{no:1,auto:true,tries:1},{no:999,auto:true,tries:1}],1,true);
 assert.equal(e.tried,1);assert.equal(e.complete,true);assert.equal(e.firstAttemptCorrect,1);
 assert.equal(e.realVoiceTried,0);assert.equal(e.realVoiceFirstAttemptCorrect,0);assert.equal(e.latencySamples,0);
 assert.equal(e.medianMs,null);assert.equal(e.engines.typed,1);
});
