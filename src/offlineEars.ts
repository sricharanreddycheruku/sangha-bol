// Which way the phone can hear with no internet, if any: Chrome's own on-phone pack, or the downloaded voice pack.
import { useEffect, useState } from 'react';
import type { Lang } from './ledger';
import { checkLocal, localReady, onLocalChange } from './ondevice';
import { onPackChange, packReady, scanPacks } from './voicepack/store';
import { onVoicePackChange } from './voicepack/sayStore';

export type Ears = 'chrome' | 'pack' | null;
export const offlineEars = (lang: Lang): Ears => (localReady(lang) ? 'chrome' : packReady(lang) ? 'pack' : null);

let scanned = false;
/** The offline way of hearing for this language, kept current as packs arrive or go. */
export function useOfflineEars(lang: Lang): Ears {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    // the read-back voice arriving or going changes the Settings card too
    const a = onLocalChange(f), b = onPackChange(f), c = onVoicePackChange(f);
    if (!scanned) { scanned = true; void scanPacks(); }
    void checkLocal(lang);
    return () => { a(); b(); c(); };
  }, [lang]);
  return offlineEars(lang);
}
