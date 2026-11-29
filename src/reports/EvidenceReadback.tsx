import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../ledger';
import { cancelSpeech } from '../speech';
import { spoken } from '../speechtest/numwords';
import { localReportVoice } from './local-report-voice.mjs';
import { rt } from './strings';

/** Financial read-back intentionally never falls back to an online voice or server TTS. */
export default function EvidenceReadback({ text, lang, label }: { text: string; lang: Lang; label?: string }) {
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<'idle' | 'playing' | 'unavailable' | 'failed'>('idle');
  const clear = () => {
    if (timeout.current !== null) clearTimeout(timeout.current);
    timeout.current = null;
  };
  const stop = () => {
    clear();
    const u = active.current;
    active.current = null;
    if (u) { u.onend = u.onerror = null; cancelSpeech(); }
  };
  useEffect(() => { setStatus('idle'); return () => stop(); }, [text, lang]);
  const play = () => {
    if (active.current) { stop(); setStatus('idle'); return; }
    const synth = window.speechSynthesis;
    const voice = localReportVoice(synth?.getVoices() ?? [], lang);
    if (!synth || !voice || typeof SpeechSynthesisUtterance === 'undefined') { setStatus('unavailable'); return; }
    cancelSpeech();
    const u = new SpeechSynthesisUtterance(spoken(text, lang));
    u.voice = voice; u.lang = voice.lang; u.rate = 0.9;
    const finish = (failed: boolean) => {
      if (active.current !== u) return;
      clear(); active.current = null;
      setStatus(failed ? 'failed' : 'idle');
    };
    u.onend = () => finish(false);
    u.onerror = () => finish(true);
    active.current = u; setStatus('playing');
    timeout.current = setTimeout(() => {
      if (active.current === u) { stop(); setStatus('failed'); }
    }, 60000);
    try { synth.speak(u); } catch { stop(); setStatus('failed'); }
  };
  return <div className="evidence-readback">
    <button type="button" className="secondary" onClick={play}>{status === 'playing' ? '■ ' + rt('evidenceStopVoice', lang) : '🔊 ' + (label ?? rt('evidenceListen', lang))}</button>
    <p className="muted">{rt('evidenceLocalVoice', lang)}</p>
    {status === 'unavailable' && <p role="status">{rt('evidenceVoiceUnavailable', lang)}</p>}
    {status === 'failed' && <p role="status">{rt('evidenceVoiceFailed', lang)}</p>}
  </div>;
}
