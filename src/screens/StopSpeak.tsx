import { useEffect, useState } from 'react';
import type { Lang } from '../ledger';
import { speechIdle } from '../speech';
import { str } from './strings';

/** A visible Stop button while the phone is reading something aloud (browser or Sarvam voice; the mic is closed then, so "aagu" cannot be heard). */
export default function StopSpeak({ lang }: { lang: Lang }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const id = setInterval(() => { setOn(!speechIdle()); }, 250);
    return () => clearInterval(id);
  }, []);
  if (!on) return null;
  return <button className="mini" onClick={() => { window.speechSynthesis?.cancel(); setOn(false); }}>⏹ {str('stopSpeak', lang)}</button>;
}
