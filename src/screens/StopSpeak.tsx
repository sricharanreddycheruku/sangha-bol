import { useEffect, useState } from 'react';
import type { Lang } from '../ledger';
import { str } from './strings';

/** A visible Stop button while the phone is reading something aloud (the mic is closed then, so "aagu" cannot be heard). */
export default function StopSpeak({ lang }: { lang: Lang }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = setInterval(() => { const s = window.speechSynthesis; setOn(!!s && (s.speaking || s.pending)); }, 250);
    return () => clearInterval(id);
  }, []);
  if (!on) return null;
  return <button className="mini" onClick={() => { window.speechSynthesis?.cancel(); setOn(false); }}>⏹ {str('stopSpeak', lang)}</button>;
}
