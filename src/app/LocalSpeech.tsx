import { useEffect, useState } from 'react';
import type { Lang } from '../ledger';
import { localOnly, setLocalOnly, onLocalOnly, localRecognizer, localAvailability, installLocal } from '../local-speech.mjs';
import { str } from '../screens/strings';

export default function LocalSpeech({lang,onChange}:{lang:Lang;onChange():void}) {
  const [enabled,setEnabled]=useState(localOnly);
  const [state,setState]=useState<'checking'|'available'|'downloadable'|'downloading'|'unavailable'>('checking');
  useEffect(()=>onLocalOnly(setEnabled),[]);
  const [busy,setBusy]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    setState('checking');
    localAvailability(localRecognizer(window),lang).then(s=>{if(active)setState(s);});
    return ()=>{active=false;};
  },[lang,revision]);
  const toggle=(next:boolean)=>{setLocalOnly(next);onChange();setEnabled(next);};
  const download=async()=>{
    setBusy(true);
    try { await installLocal(localRecognizer(window),lang); }
    finally {setBusy(false);setRevision(n=>n+1);}
  };
  const label = state==='available'?'localReady':state==='downloadable'?'localDownloadable':state==='downloading'?'localDownloading':state==='checking'?'localChecking':'localUnavailable';
  return <div className="note">
    <label className="check"><input type="checkbox" checked={enabled} onChange={e=>toggle(e.target.checked)}/> {str('localOnlyVoice',lang)}</label>
    <p>{str('localVoiceExplain',lang)}</p>
    <p role="status">{str(label,lang)}</p>
    {(state==='downloadable'||state==='downloading') && <button className="mini" disabled={busy} onClick={download}>{str(busy?'localDownloading':'localDownload',lang)}</button>}
    <button className="mini" disabled={busy} onClick={()=>setRevision(n=>n+1)}>{str('localRefresh',lang)}</button>
  </div>;
}
