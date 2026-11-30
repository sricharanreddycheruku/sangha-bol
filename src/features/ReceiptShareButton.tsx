import { useState } from 'react';
import { fetchTts, getVoiceChoice, sarvamUp, sarvamVoices } from '../sarvam';
import type { Lang } from '../ledger';
import { shareReceipt, type ShareResult } from './voiceReceipt';
import { fs, say } from './strings';

/** Shares one member's receipt: a spoken clip when Sarvam voice and file sharing exist, the text otherwise. */
export function ReceiptShareButton({ text, title, lang }: { text: string; title: string; lang: Lang }) {
  const [done, setDone] = useState<ShareResult | null>(null);
  const voice = sarvamUp('tts') ? (getVoiceChoice(lang) ?? sarvamVoices()[0] ?? null) : null;
  const go = async () => setDone(await shareReceipt({ text, title, tts: voice ? (t) => fetchTts(t, lang, voice) : undefined }));
  return (
    <button className="secondary" onClick={go} aria-live="polite">
      {say(voice ? fs.shareVoice : fs.shareText, lang)}{done === 'copied' ? ' ✓' : ''}
    </button>
  );
}
