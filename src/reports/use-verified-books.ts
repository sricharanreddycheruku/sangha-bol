import { useEffect, useState } from 'react';
import { verifyBooks } from '../chain';
import type { Group, Entry } from '../ledger';

/** Fail closed while this exact ledger snapshot is being verified. */
export function useVerifiedBooks(group: Group, log: Entry[]) {
  const [checked,setChecked]=useState<{group:Group;log:Entry[];ok:boolean}|null>(null);
  const current=checked?.group===group && checked.log===log;
  useEffect(()=>{
    let active=true;
    verifyBooks(group,log).then(r=>{if(active)setChecked({group,log,ok:r.ok});})
      .catch(()=>{if(active)setChecked({group,log,ok:false});});
    return ()=>{active=false;};
  },[group,log]);
  return {current,ok:current && checked?.ok===true};
}
