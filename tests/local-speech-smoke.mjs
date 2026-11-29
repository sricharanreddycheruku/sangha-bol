import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localRecognizer,localAvailability,installLocal,requireLocal,localOutput,createLocalPreference,LOCAL_KEY} from '../src/local-speech.mjs';
test('local recognition never silently selects a legacy recognizer',async()=>{
  class Old {}
  class New {static async available(o){return o.processLocally&&o.langs[0]==='te-IN'?'available':'unavailable';} processLocally=false}
  assert.equal(localRecognizer({webkitSpeechRecognition:Old}),undefined);
  assert.equal(localRecognizer({SpeechRecognition:New,webkitSpeechRecognition:Old}),New);
  assert.equal(await localAvailability(New,'te'),'available');
  assert.equal(await localAvailability(New,'hi'),'unavailable');
  assert.equal(await localAvailability(undefined,'en'),'unavailable');
  const r=new New();assert.equal(requireLocal(r),true);assert.equal(r.processLocally,true);
  assert.equal(requireLocal(new Old()),false);
  assert.equal(requireLocal(Object.freeze({processLocally:false})),false);
});
test('download must actually become available',async()=>{
  let ready=false;
  const C={available:async()=>ready?'available':'downloadable',install:async o=>{ready=o.processLocally;return true;}};
  assert.equal(await installLocal(C,'hi'),true);
  assert.equal(await installLocal({install:async()=>true,available:async()=> 'downloadable'},'hi'),false);
  assert.equal(await installLocal({install:async()=>{throw Error('denied')}},'hi'),false);
});
test('output only chooses an explicit local voice in requested language',()=>{
  const hi={lang:'hi-IN',localService:true},cloud={lang:'te-IN',localService:false},te={lang:'te_IN',localService:true};
  assert.equal(localOutput([hi,cloud],'te'),undefined);
  assert.equal(localOutput([hi,cloud,te],'te'),te);
});

test('preference changes invalidate audio owners and failed writes preserve session choice',()=>{
  let value='no', fail=false, handler;
  const store={getItem:()=>value,setItem:(_,v)=>{if(fail)throw Error('quota');value=v;}};
  const p=createLocalPreference(()=>store,{addEventListener:(_,h)=>handler=h});
  const seen=[];const off=p.subscribe(v=>seen.push(v));
  assert.equal(p.get(),false);
  p.set(true);assert.equal(p.get(),true);assert.equal(value,'yes');
  value='no';handler({key:LOCAL_KEY});assert.equal(p.get(),false);
  fail=true;p.set(true);assert.equal(p.get(),true);
  handler({key:LOCAL_KEY});assert.equal(p.get(),true);
  assert.deepEqual(seen,[true,false,true]);off();
  p.set(false);assert.deepEqual(seen,[true,false,true]);
});
