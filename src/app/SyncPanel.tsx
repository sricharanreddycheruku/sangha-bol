import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Lang } from '../ledger';
import { Icon, type IconName } from './icons';
import { onOtherTab } from '../store';
import { disableSync, dismissSyncNote, enableSync, getSync, joinLink, onSyncStatus, syncIssue, syncNote, syncStatus, type SyncCfg } from '../sync';

export const SYNC_TEXT: Record<string, Record<Lang, string>> = {
  title: { te: 'మరో ఫోన్ / ల్యాప్‌టాప్‌లో వాడండి', hi: 'दूसरे फ़ोन / लैपटॉप पर चलाएँ', en: 'Use on another device' },
  help: { te: 'ఈ లింక్ మరో ఫోన్‌లో తెరవండి. గ్రూపు కోడ్‌ను విడిగా చెప్పండి లేదా పంపండి. రెండింటిలో ఒకే పుస్తకం ఉంటుంది.', hi: 'यह लिंक दूसरे फ़ोन पर खोलें। समूह का कोड अलग से बताएँ या भेजें। दोनों पर एक ही खाता रहेगा।', en: 'Open this link on the other device. Say or send the group code separately. Both keep the same books.' },
  privacy: { te: 'ఆన్ చేస్తే ఈ సంఘం పుస్తకం యాప్ సర్వర్‌కు వెళ్తుంది. చేరడానికి లింక్‌తో పాటు గ్రూపు కోడ్ కూడా కావాలి.', hi: 'चालू करने पर समूह का खाता ऐप के सर्वर पर जाता है। जुड़ने के लिए लिंक और समूह का कोड दोनों चाहिए।', en: "Turning this on sends this group's books to the app's server. Joining needs both the link and the separate group code." },
  codeLabel: { te: 'గ్రూపు కోడ్', hi: 'समूह का कोड', en: 'Group code' },
  codeAsk: { te: 'గ్రూపు కోడ్ (4 నుంచి 6 అంకెలు) అడిగి ఇక్కడ రాయండి. అంకెలు విడిగా మాటల్లో కూడా రాయవచ్చు.', hi: 'समूह का कोड पूछकर यहाँ लिखें (4 से 6 अंक)। हर अंक अलग शब्द में भी लिख सकते हैं।', en: 'Ask for the group code and enter 4 to 6 digits. Individual digit words also work.' },
  wrongCode: { te: 'గ్రూపు కోడ్ సరిపోలలేదు. కోడ్ అడిగి మళ్ళీ ప్రయత్నించండి.', hi: 'समूह का कोड सही नहीं है। कोड पूछकर फिर कोशिश करें।', en: 'Wrong group code. Ask for the code and try again.' },
  codeLimit: { te: 'చాలాసార్లు తప్పు కోడ్ ఇచ్చారు. ఒక నిమిషం ఆగి మళ్ళీ ప్రయత్నించండి.', hi: 'कई बार गलत कोड दिया गया। एक मिनट बाद फिर कोशिश करें।', en: 'Too many attempts. Wait one minute and try again.' },
  needsServer: { te: 'సింక్‌కు యాప్ సర్వర్ కావాలి. ఈ లింక్‌లో సింక్ లేదు. మీ పుస్తకం ఈ ఫోన్‌లోనే ఉంటుంది.', hi: 'सिंक के लिए ऐप का सर्वर चाहिए। इस लिंक पर सिंक नहीं है। आपका खाता इस फ़ोन पर सुरक्षित है।', en: 'Sync needs the app server. This host does not support sync. Your books stay on this device.' },
  localChanged: { te: 'ఈలోపు ఈ ఫోన్‌లో లెక్కలు లేదా సింక్ వివరాలు మారాయి. పుస్తకాన్ని మార్చలేదు. లెక్కలు చూసి మళ్ళీ ప్రయత్నించండి.', hi: 'इस दौरान इस फ़ोन पर खाता या सिंक की जानकारी बदल गई। खाता नहीं बदला गया। उसे देखकर फिर कोशिश करें।', en: 'The local books or sync settings changed. Your books were kept. Review them and try again.' },
  storage: { te: 'ఫోన్‌లో చోటు లేదు. సింక్ వివరాలు సేవ్ కాలేదు. పుస్తకం బ్యాకప్ తీసుకుని, చోటు ఖాళీ చేసి మళ్ళీ ప్రయత్నించండి.', hi: 'फ़ोन में जगह नहीं है। सिंक की जानकारी सेव नहीं हुई। खाते का बैकअप लें, जगह खाली करके फिर कोशिश करें।', en: 'Device storage is full. Sync was not saved. Back up your books, free some space and try again.' },
  saveFailed: { te: 'ఈ ఫోన్‌లో సింక్ వివరాలు సేవ్ కాలేదు. మళ్ళీ ప్రయత్నించండి.', hi: 'इस फ़ोन पर सिंक की जानकारी सेव नहीं हुई। फिर कोशिश करें।', en: 'Sync settings could not be saved on this device. Please try again.' },
  rejected: { te: 'సర్వర్ ఈ పుస్తకాన్ని సేవ్ చేయలేకపోయింది. ఈ ఫోన్‌లో లెక్కలు ఉన్నాయి. బ్యాకప్ తీసుకుని రికార్డులు సరిచూడండి.', hi: 'सर्वर यह खाता सेव नहीं कर सका। खाता इस फ़ोन पर है। बैकअप लेकर रिकॉर्ड जाँचें।', en: 'The server could not save these books. They remain on this device. Back up and check the records.' },
  checked: { te: 'సరిచూశాం', hi: 'जाँच लिया', en: 'I checked the records' },
  attention: { te: 'సింక్ సరిచూడండి', hi: 'सिंक जाँचें', en: 'Check sync' },
  conflict: { te: 'ఒకే నమోదుకు రెండు ఫోన్లలో వేరే వివరాలు ఉన్నాయి. ఈ ఫోన్ పుస్తకం మార్చలేదు. రెండు పుస్తకాలూ బ్యాకప్ తీసుకుని సరిచూడండి.', hi: 'एक ही एंट्री की जानकारी दोनों फ़ोन पर अलग है। इस फ़ोन का खाता नहीं बदला। दोनों खातों का बैकअप लेकर जाँचें।', en: 'The devices disagree about a saved entry. Your local books were kept. Back up both copies and check the records.' },
  on: { te: 'ఆన్ చేయండి', hi: 'चालू करें', en: 'Turn on' },
  off: { te: 'ఈ ఫోన్‌లో ఆపండి', hi: 'इस फ़ोन पर बंद करें', en: 'Turn off on this device' },
  legacy: { te: 'ఈ పాత లింక్‌కు గ్రూపు కోడ్ లేదు. ఈ ఫోన్‌లో సింక్ ఆపి మళ్ళీ ఆన్ చేయండి. కొత్త కోడ్, లింక్ వస్తాయి.', hi: 'इस पुराने लिंक का समूह कोड नहीं है। इस फ़ोन पर सिंक बंद करके फिर चालू करें। नया कोड और लिंक मिलेगा।', en: 'This older link has no group code. Turn sync off here, then on again to get a new code and link.' },
  copy: { te: 'లింక్ కాపీ', hi: 'लिंक कॉपी करें', en: 'Copy link' },
  copied: { te: 'కాపీ అయింది', hi: 'कॉपी हो गया', en: 'Copied' },
  fail: { te: 'సర్వర్ అందలేదు. నెట్ చూసి మళ్ళీ ప్రయత్నించండి.', hi: 'सर्वर से जुड़ नहीं पाया। नेट देखकर फिर कोशिश करें।', en: 'Could not reach the server. Check the internet and try again.' },
  synced: { te: 'సింక్ అయింది', hi: 'सिंक हो गया', en: 'Synced' },
  syncing: { te: 'సింక్ అవుతోంది…', hi: 'सिंक हो रहा है…', en: 'Syncing…' },
  offline: { te: 'నెట్ లేదు, తర్వాత పంపుతుంది', hi: 'नेट नहीं, बाद में भेजेगा', en: 'Offline, will send later' },
  busy: { te: 'సర్వర్ బిజీగా ఉంది, మళ్ళీ పంపుతుంది', hi: 'सर्वर व्यस्त है, फिर भेजेगा', en: 'Server busy, will retry' },
  paused: { te: 'నమూనా మీటింగ్‌ కోసం సింక్ ఆగింది', hi: 'नमूना मीटिंग में सिंक रुका है', en: 'Sync paused for sample' },
  sampleRunning: { te: 'ముందు నమూనా మీటింగ్‌ను ఆపి, తర్వాత సింక్ ఆన్ చేయండి.', hi: 'पहले नमूना मीटिंग रोकें, फिर सिंक चालू करें।', en: 'Stop the sample first, then turn sync on.' },
  serverBusy: { te: 'సింక్ సర్వర్ బిజీగా ఉంది. కాసేపు ఆగి మళ్ళీ ప్రయత్నించండి.', hi: 'सिंक का सर्वर व्यस्त है। थोड़ी देर बाद फिर कोशिश करें।', en: 'The sync server is busy. Please try again shortly.' },
  note: { te: 'నెట్ లేనప్పుడు రెండు ఫోన్లలో రాసిన లెక్కలు కలిపాం. ఒకే సభ్యురాలికి రెండు లెక్కలు ఉంటే చివరిది సవరణ. రికార్డులు సరిచూడండి. సింక్ తర్వాత రసీదు కోడ్‌లు మళ్ళీ రాసుకోండి.', hi: 'ऑफ़लाइन लिखी दोनों फ़ोन की एंट्री जुड़ गई हैं। एक सदस्य की दो बारी हों तो आखिरी सुधार है। रिकॉर्ड जाँचें और सिंक के बाद रसीद कोड फिर लिख लें।', en: 'Offline entries were merged. Concurrent turns for one member use the last as a correction. Check the records, including entries received after closing, and copy receipt codes again after sync.' },
  joinFail: { te: 'ఈ లింక్ నుండి పుస్తకం తేలేకపోయాం.', hi: 'इस लिंक से खाता नहीं खुल सका।', en: 'Could not open the books from this link.' },
  joinAsk: { te: 'లింక్ పుస్తకం ఈ పరికరంలోని పుస్తకం స్థానంలో వస్తుంది. సరేనా?', hi: 'लिंक वाला खाता इस डिवाइस के खाते की जगह ले लेगा। ठीक है?', en: 'The books from the link will replace the books on this device. OK?' },
};

/** Settings and Records: turn sync on, show the link to open on the other device. */
export function SyncPanel({ lang }: { lang: Lang }) {
  const [cfg, setCfg] = useState<SyncCfg | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const st = useSyncExternalStore(onSyncStatus, syncStatus);
  useEffect(() => {
    let mounted = true;
    const refresh = () => { getSync().then((c) => { if (mounted) setCfg(c ?? null); }).catch(() => { if (mounted) setMsg(SYNC_TEXT.saveFailed[lang]); }); };
    refresh(); const stop = onOtherTab(refresh);
    return () => { mounted = false; stop(); };
  }, [st, lang]);
  const s = (k: string) => SYNC_TEXT[k][lang];
  const turnOn = async () => {
    setBusy(true); setMsg('');
    try {
      const c = await enableSync();
      if (c) setCfg(c); else setMsg(s(syncIssue()));
    } catch { setMsg(s('saveFailed')); }
    finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(joinLink(cfg!)); setMsg(s('copied')); } catch { setMsg(''); }
  };
  const turnOff = async () => {
    setBusy(true);
    try { await disableSync(); setCfg(null); setMsg(''); } catch { setMsg(s('saveFailed')); }
    finally { setBusy(false); }
  };
  return (
    <div className="card sync">
      <h3><Icon name="link" size={18} /> {s('title')}</h3>
      {!cfg ? (
        <>
          <div className="muted">{s('privacy')}</div>
          <button className="secondary" disabled={busy} onClick={turnOn}>{s('on')}</button>
        </>
      ) : (
        <>
          <div className="muted">{s('help')}</div>
          {!cfg.code && <div className="note warn">{s('legacy')}</div>}
          <input className="synclink" readOnly aria-label={s('copy')} value={joinLink(cfg)} onFocus={(e) => e.target.select()} />
          <label>{s('codeLabel')} <input className="groupcode" readOnly inputMode="numeric" value={cfg.code ?? ''} onFocus={(e) => e.target.select()} /></label>
          <div className="row wrap">
            <button className="mini" onClick={copy}><Icon name="copy" /> {s('copy')}</button>
            <button className="mini" disabled={busy} onClick={turnOff}>{s('off')}</button>
          </div>
        </>
      )}
      {msg && <div className="note" role="status">{msg}</div>}
    </div>
  );
}

/** Small status line. Longer review text lives in the page so it never covers navigation. */
export function SyncChip({ lang }: { lang: Lang }) {
  const st = useSyncExternalStore(onSyncStatus, syncStatus);
  const note = useSyncExternalStore(onSyncStatus, syncNote);
  if (st === 'off') return null;
  const problem = !['synced', 'syncing', 'offline', 'busy', 'paused'].includes(st);
  const icon: IconName = note ? 'alert' : st === 'synced' ? 'check' : st === 'syncing' ? 'sync' : st === 'paused' ? 'pause' : 'alert';
  return (
    <div className={'syncchip ' + st + (note || (st !== 'synced' && st !== 'syncing') ? ' offline' : '')} role="status" aria-label={(note ? SYNC_TEXT.attention[lang] + '. ' : '') + SYNC_TEXT[st][lang]} title={SYNC_TEXT[st][lang]}>
      <Icon name={icon} size={14} /> <span className="sct">{SYNC_TEXT[problem ? 'attention' : st][lang]}</span>
      {problem && <div>{SYNC_TEXT[st][lang]}</div>}
    </div>
  );
}

export function SyncReview({ lang }: { lang: Lang }) {
  const note = useSyncExternalStore(onSyncStatus, syncNote);
  const st = useSyncExternalStore(onSyncStatus, syncStatus);
  if (!note || st === 'off') return null;
  return <div className="note warn" role="status"><Icon name="alert" size={16} /> {SYNC_TEXT.note[lang]}
    <button className="mini" onClick={dismissSyncNote}>{SYNC_TEXT.checked[lang]}</button></div>;
}
