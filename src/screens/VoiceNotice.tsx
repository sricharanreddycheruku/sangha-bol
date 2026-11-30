import { useSyncExternalStore } from 'react';
import type { Lang } from '../ledger';
import { noticeDue, onNotice } from '../speech';
import { str } from './strings';
import { Icon } from '../app/icons';

/** One line before the first recording goes to the speech service; gone for good once a take is sent. */
export default function VoiceNotice({ lang }: { lang: Lang }) {
  const due = useSyncExternalStore(onNotice, noticeDue);
  return due ? <div className="vnotice" role="note"><Icon name="info" size={14} /> {str('voiceNotice', lang)}</div> : null;
}
