import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Lang } from '../ledger';
import { getKV } from './prefs';
import { onOtherTab, SYNC_RECOVERY, type SyncRecovery } from '../store';
import { disableSync, enableSync, getSync, joinLink, onSyncStatus, syncNote, syncStatus, type SyncCfg } from '../sync';

export const SYNC_TEXT: Record<string, Record<Lang, string>> = {
  title: { te: 'మరో ఫోన్ / ల్యాప్‌టాప్‌లో వాడండి', hi: 'दूसरे फ़ोन / लैपटॉप पर चलाएँ', en: 'Use on another device' },
  help: { te: 'ఈ లింక్ మరో ఫోన్ లేదా ల్యాప్‌టాప్‌లో తెరవండి. రెండింటిలో ఒకే పుస్తకం ఉంటుంది.', hi: 'यह लिंक दूसरे फ़ोन या लैपटॉप पर खोलें। दोनों पर एक ही खाता रहेगा।', en: 'Open this link on the other phone or laptop. Both keep the same books.' },
  privacy: { te: 'ఆన్ చేస్తే ఈ గ్రూప్ పుస్తకం యాప్ సర్వర్‌కి వెళ్తుంది. లింక్ ఉన్నవారు చూడగలరు.', hi: 'चालू करने पर इस समूह का खाता ऐप के सर्वर पर जाता है। लिंक वाले इसे देख सकते हैं।', en: "Turning this on sends this group's books to the app's server. Anyone with the link can see them." },
  on: { te: 'ఆన్ చేయండి', hi: 'चालू करें', en: 'Turn on' },
  off: { te: 'ఆపండి', hi: 'बंद करें', en: 'Turn off' },
  copy: { te: 'లింక్ కాపీ', hi: 'लिंक कॉपी करें', en: 'Copy link' },
  copied: { te: 'కాపీ అయింది', hi: 'कॉपी हो गया', en: 'Copied' },
  fail: { te: 'సర్వర్ అందలేదు. నెట్ చూసి మళ్ళీ ప్రయత్నించండి.', hi: 'सर्वर से जुड़ नहीं पाया। नेट देखकर फिर कोशिश करें।', en: 'Could not reach the server. Check the internet and try again.' },
  synced: { te: 'సింక్ అయింది', hi: 'सिंक हो गया', en: 'Synced' },
  syncing: { te: 'సింక్ అవుతోంది…', hi: 'सिंक हो रहा है…', en: 'Syncing…' },
  offline: { te: 'నెట్ లేదు, తర్వాత పంపుతుంది', hi: 'नेट नहीं, बाद में भेजेगा', en: 'Offline, will send later' },
  note: { te: 'మరో పరికరం నుండి అప్‌డేట్ అయింది. మీ పాత పుస్తకం రికవరీ కాపీగా ఉంది. సెట్టింగ్స్‌లో చూడండి.', hi: 'दूसरे डिवाइस से अपडेट हुआ। आपका पुराना खाता रिकवरी कॉपी में सुरक्षित है। सेटिंग्स में देखें।', en: 'Updated from the other device. Your previous books are saved in a recovery copy. Review it in Settings.' },
  recovery: { te: 'రికవరీ కాపీలు (మార్పుల ఘర్షణ)', hi: 'रिकवरी कॉपियाँ (टकराव वाले बदलाव)', en: 'Conflict recovery copies' },
  recoveryHelp: { te: 'మరో పరికరంతో మార్పులు ఘర్షణ పడితే పాత పుస్తకం ఇక్కడ ఉంటుంది. రెండు కాపీలను పరిశీలించండి.', hi: 'दूसरे डिवाइस से बदलाव टकराने पर पुराना खाता यहाँ रहता है। दोनों कॉपियाँ जाँचें।', en: 'When device edits conflict, the previous books remain here. Compare both copies before re-entering any amounts.' },
  recoveryDownload: { te: 'కాపీ డౌన్‌లోడ్', hi: 'कॉपी डाउनलोड', en: 'Download recovery copy' },
  joinFail: { te: 'ఈ లింక్ నుండి పుస్తకం తేలేకపోయాం.', hi: 'इस लिंक से खाता नहीं खुल सका।', en: 'Could not open the books from this link.' },
  joinAsk: { te: 'లింక్ పుస్తకం ఈ పరికరంలోని పుస్తకం స్థానంలో వస్తుంది. సరేనా?', hi: 'लिंक वाला खाता इस डिवाइस के खाते की जगह ले लेगा। ठीक है?', en: 'The books from the link will replace the books on this device. OK?' },
};

/** Settings and Records: turn sync on, show the link to open on the other device. */
export function SyncPanel({ lang }: { lang: Lang }) {
  const [cfg, setCfg] = useState<SyncCfg | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [recoveries, setRecoveries] = useState<SyncRecovery[]>([]);
  useEffect(() => {
    const refresh = () => { getKV<SyncRecovery[]>(SYNC_RECOVERY).then((v) => setRecoveries(v ?? [])).catch(() => {}); getSync().then((c) => setCfg(c ?? null)).catch(() => {}); };
    refresh();
    const stopStatus = onSyncStatus(refresh), stopTab = onOtherTab(refresh);
    return () => { stopStatus(); stopTab(); };
  }, []);
  const downloadRecovery = (v: SyncRecovery) => {
    const href = URL.createObjectURL(new Blob([JSON.stringify({ group: v.group, log: v.log }, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = href;
    a.download = 'sangha-recovery-' + v.savedAt.replace(/[:.]/g, '-') + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  const s = (k: string) => SYNC_TEXT[k][lang];
  const turnOn = async () => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setMsg('');
    try { const c = await enableSync(); if (c) setCfg(c); else setMsg(s('fail')); }
    catch { setMsg(s('fail')); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(joinLink(cfg!)); setMsg(s('copied')); } catch { setMsg(''); }
  };
  return (
    <div className="card sync">
      <h3>🔗 {s('title')}</h3>
      {!cfg ? (
        <>
          <div className="muted">{s('privacy')}</div>
          <button className="secondary" disabled={busy} onClick={turnOn}>{s('on')}</button>
        </>
      ) : (
        <>
          <div className="muted">{s('help')}</div>
          <input className="synclink" readOnly aria-label="link" value={joinLink(cfg)} onFocus={(e) => e.target.select()} />
          <div className="row wrap">
            <button className="mini" onClick={copy}>📋 {s('copy')}</button>
            <button className="mini" onClick={async () => { await disableSync(); setCfg(null); setMsg(''); }}>{s('off')}</button>
          </div>
        </>
      )}
      {recoveries.length > 0 && <div className="note">
        <h4>{s('recovery')} ({recoveries.length})</h4>
        <p>{s('recoveryHelp')}</p>
        {recoveries.map((v, i) => <button key={v.savedAt + i} className="secondary" onClick={() => downloadRecovery(v)}>{s('recoveryDownload')} · {new Date(v.savedAt).toLocaleString(lang)} · {v.group.name}</button>)}
      </div>}
      {msg && <div className="note" role="status">{msg}</div>}
    </div>
  );
}

/** Small status line while sync is on; tap it to clear the note. */
export function SyncChip({ lang }: { lang: Lang }) {
  const st = useSyncExternalStore(onSyncStatus, syncStatus);
  const note = useSyncExternalStore(onSyncStatus, syncNote);
  const [hide, setHide] = useState(false);
  useEffect(() => setHide(false), [note]);
  if (st === 'off') return null;
  const icon = st === 'synced' ? '✓' : st === 'syncing' ? '↻' : '⚠';
  return (
    <div className={'syncchip ' + st} role="status" onClick={() => setHide(true)}>
      {icon} <span className="sct">{SYNC_TEXT[st][lang]}</span>
      {note && !hide && <div>{SYNC_TEXT.note[lang]}</div>}
    </div>
  );
}
