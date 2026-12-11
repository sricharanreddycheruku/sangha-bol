import { useEffect, useState } from 'react';
import type { Lang } from '../ledger';
import { installLocal, localApi, localState } from '../ondevice';
import { useOfflineEars } from '../offlineEars';
import { downloadPack, hasPack, MODEL_BYTES, packReady, packStorage, removePack } from '../voicepack/store';
import { downloadVoicePack, hasVoicePack, removeVoicePack, voiceMb, voicePackReady } from '../voicepack/sayStore';
import { os } from './offlineStrings';

/** Settings card: get the phone ready to hear speech with no internet, by Chrome's own pack or the voice pack, and to read back with no internet. */
export function OfflineVoice({ lang }: { lang: Lang }) {
  const ears = useOfflineEars(lang);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pct, setPct] = useState<number | null>(null);
  const [vpct, setVpct] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  useEffect(() => { setMsg(''); setPct(null); setVpct(null); }, [lang]);
  const chrome = localState(lang);
  const mb = Math.round(MODEL_BYTES / 1e6);
  const getPack = async () => {
    if (!hasPack(lang)) return;
    setMsg(''); setPct(0);
    try { await downloadPack(lang, (f) => setPct(Math.round(f * 100))); setPct(null); }
    catch { setPct(null); setMsg(os('failed', lang)); }
  };
  const getVoice = async () => {
    setMsg(''); setVpct(0);
    try { await downloadVoicePack(lang, (f) => setVpct(Math.round(f * 100))); setVpct(null); }
    catch { setVpct(null); setMsg(os('failed', lang)); }
  };
  return (
    <div className="card offline-voice" data-ears={ears ?? 'none'}>
      <h3>{os('title', lang)}</h3>
      <p className="muted">{os('intro', lang)}</p>
      {chrome === 'available' && <div className="note" role="status">{os('chromeOk', lang)}</div>}
      {localApi() && (chrome === 'downloadable' || chrome === 'downloading') && (
        <button className="secondary" disabled={!online || chrome === 'downloading'} onClick={async () => { if (!(await installLocal(lang))) setMsg(os('failed', lang)); }}>
          {chrome === 'downloading' ? os('loading', lang, { pct: '…' }).replace(' …%', '…') : os('chromeGet', lang)}
        </button>
      )}
      {hasPack(lang) && packStorage() && (packReady(lang) ? (
        <>
          <div className="note" role="status" data-pack="ready">{os('packOk', lang)}</div>
          <button className="mini" onClick={() => removePack(lang as Exclude<Lang, 'en'>)}>{os('packRemove', lang)}</button>
        </>
      ) : pct !== null ? (
        <div role="status" data-pack="loading">
          <progress max={100} value={pct} /> {os('loading', lang, { pct })}
        </div>
      ) : chrome !== 'available' && (
        <button className="secondary" data-pack="get" disabled={!online} onClick={getPack}>{os('packGet', lang, { mb })}</button>
      ))}
      {hasVoicePack(lang) && packStorage() && (voicePackReady(lang) ? (
        <>
          <div className="note" role="status" data-voice="ready">{os('voiceOk', lang)}</div>
          <button className="mini" data-voice="remove" onClick={() => removeVoicePack(lang)}>{os('voiceRemove', lang)}</button>
        </>
      ) : vpct !== null ? (
        <div role="status" data-voice="loading">
          <progress max={100} value={vpct} /> {os('loading', lang, { pct: vpct })}
        </div>
      ) : (
        <button className="secondary" data-voice="get" disabled={!online} onClick={getVoice}>{os('voiceGet', lang, { mb: voiceMb(lang) })}</button>
      ))}
      {!ears && !hasPack(lang) && chrome !== 'downloadable' && <div className="note">{os('noPack', lang)}</div>}
      {hasPack(lang) && !packStorage() && !ears && <div className="note">{os('noStorage', lang)}</div>}
      {!online && !ears && <div className="note">{os('needNet', lang)}</div>}
      {msg && <div className="note" role="alert">{msg}</div>}
    </div>
  );
}
