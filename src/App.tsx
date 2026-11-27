import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Entry, type Group, type Lang, type MeetingView, type Mode, replay } from './ledger';
import { groupDigest, seal, verifyBooks } from './chain';
import { parseSynonymLines, setExtraSynonyms } from './parser';
import { hasCmd } from './parser';
import { speechIn, speak, speechIdle, hasVoice, voiceState, onVoicesChanged, setSimulated, type Listener, type SpeechError } from './speech';
import { say } from './i18n';
import { loadAll, putKV, delKV, appendLog, replaceAll, tamperOne, StorageFullError, type Session, type Settings } from './store';
import { sampleGroup } from './sample';
import { seedDemo, saveBooks, restoreBooks } from './demo';
import { PLAY_SCRIPT } from './app/play';
import { params, SIM, SCREENS, LANGS, type BannerKind, type Ctx, type Screen, type Texts } from './app/ctx';
import { Shell, Empty } from './app/ui';
import { getKV, localDate } from './app/prefs';
import { str } from './screens/strings';
import Setup from './screens/Setup';
import Home from './screens/Home';
import RollCall from './screens/RollCall';
import Turn from './screens/Turn';
import Loan from './screens/Loan';
import Close from './screens/Close';
import Records from './screens/Records';
import Reports from './screens/Reports';
import SpeechTest from './screens/SpeechTest';
import About from './screens/About';
import { type Auto, newAuto, canAutoStart, newMember, tapped, byHand, autoError } from './app/auto';

/** Replay that never takes the app down: if edited data trips it, the screens get an empty book and the chain warning stays. */
function safeReplay(g: Group, log: Entry[]): ReturnType<typeof replay> {
  try { return replay(g, log); } catch { return { members: {}, meetings: [] }; }
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [group, setGroup] = useState<Group | null>(null);
  const [log, setLog] = useState<Entry[]>([]);
  const logRef = useRef<Entry[]>([]);
  const [chainOk, setChainOk] = useState(true);
  const [screen, setScreen] = useState<Screen>('setup');
  const [session, setSessionS] = useState<Session | null>(null);
  const [settings, setSettings] = useState<Settings>({ synonyms: '' });
  const [mode, setMode] = useState<Mode>('voice');
  const [banners, setBanners] = useState<BannerKind[]>([]);
  const [listening, setListening] = useState(false);
  const [simText, setSimText] = useState('');
  const [interim, setInterim] = useState('');
  const [easy, setEasyS] = useState(false);
  const [hands, setHandsS] = useState(true);
  const [pbStart, setPbStart] = useState<Ctx['pbStart']>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [installEv, setInstallEv] = useState<any>(null);
  const talkRef = useRef<(() => void) | null>(null);
  const queue = useRef(Promise.resolve<unknown>(null));
  const wake = useRef<any>(null);
  // set while the sample meeting is on screen: speech output stays silent
  const demoRef = useRef<{ stopped: boolean } | null>(null);
  const [demo, setDemo] = useState<'off' | 'playing' | 'done'>('off');
  const [caption, setCaption] = useState('');
  // voice to use when the phone has none for the group's language (chosen on the banner, kept on the phone)
  const [voiceFb, setVoiceFb] = useState<Lang | null>(null);

  // hands-free: off is set by keypad, typed box or silence; silent counts empty auto listens in a row; live is an auto listen in progress
  const auto = useRef<Auto>(newAuto());
  const autoRef = useRef<() => void>(() => {});
  const setHands = (v: boolean) => { setHandsS(v); putKV('handsfree', v); if (v) tapped(auto.current); else stopLive(); };
  const stopMic = () => { if (speechIn.listening) { speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); } };
  const stopLive = () => { if (auto.current.live) { speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); } };
  const setEasy = (v: boolean) => { setEasyS(v); putKV('easy', v); };
  useEffect(() => { document.documentElement.classList.toggle('easy', easy); }, [easy]);
  useEffect(() => {
    const up = () => { setOnline(true); setBanners((x) => x.filter((b) => b !== 'network')); };
    const down = () => setOnline(false);
    const inst = (e: Event) => { e.preventDefault(); setInstallEv(e); };
    window.addEventListener('online', up); window.addEventListener('offline', down); window.addEventListener('beforeinstallprompt', inst);
    window.addEventListener('appinstalled', () => setInstallEv(null));
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); window.removeEventListener('beforeinstallprompt', inst); };
  }, []);

  const urlLang = LANGS.find((l) => l === params.get('lang'));
  const lang: Lang = urlLang ?? group?.lang ?? 'te';
  const addBanner = (b: BannerKind) => setBanners((x) => (x.includes(b) ? x : [...x, b]));

  useEffect(() => {
    (async () => {
      await restoreBooks(); // a sample meeting that was cut short by a reload
      const wanted = params.get('screen') ?? (params.has('speechtest') ? 'speechtest' : null);
      const scr = SCREENS.find((s) => s === wanted) ?? null;
      if (scr && scr !== 'speechtest') await seedDemo(scr);
      let d = await loadAll();
      // first visit: start with the sample group so the voice flow works at once
      if (!d.group && scr !== 'setup') { await replaceAll(sampleGroup(), []); d = await loadAll(); }
      const fb = (await getKV<Lang>('voiceFb')) ?? null; // before the group, so the no-voice banner is not shown for a saved choice
      setVoiceFb(fb);
      setGroup(d.group ?? null);
      logRef.current = d.log; setLog(d.log);
      setSettings(d.settings);
      setEasyS(!!(await getKV<boolean>('easy')));
      setHandsS((await getKV<boolean>('handsfree')) !== false);
      setExtraSynonyms(parseSynonymLines(d.settings.synonyms));
      setChainOk(d.group ? (await verifyBooks(d.group, d.log)).ok : true);
      const { meetings } = d.group ? safeReplay(d.group, d.log) : { meetings: [] };
      const open = meetings.find((m) => !m.locked);
      if (scr) setScreen(scr);
      else if (!d.group) setScreen('setup');
      else if (open && d.session?.meetingId === open.id) {
        setScreen(d.session.step === 'turns' ? 'turn' : d.session.step === 'loans' ? 'loan' : d.session.step === 'close' ? 'close' : 'rollcall');
      } else setScreen('home');
      setSessionS(d.session && open?.id === d.session.meetingId ? d.session : null);
      if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) && !SIM) { setMode('keypad'); addBanner('unsupported'); }
      const err = params.get('error');
      if (err === 'network') speechIn.forcedError = 'network';
      if (err === 'mic') speechIn.forcedError = 'not-allowed';
      setReady(true);
    })();
    if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);

  const { members, meetings } = useMemo(() => (group ? safeReplay(group, log) : { members: {}, meetings: [] as MeetingView[] }), [group, log]);
  const meeting = meetings.find((m) => !m.locked);

  const speakT = useCallback((x: Texts, onStart?: () => void) => {
    if (demoRef.current) return;
    // the mic never stays open while the phone speaks
    if (speechIn.listening) { speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); }
    // a short pause first, so the end of the phone's own speech is not heard as an answer
    const used = speak(x, lang, hasVoice(lang) ? undefined : voiceFb ?? undefined, onStart, () => { setTimeout(() => autoRef.current(), 400); });
    if (used && used !== lang && !voiceFb) addBanner('novoice');
  }, [lang, voiceFb]);

  const chooseVoice = (l: Lang) => { setVoiceFb(l); putKV('voiceFb', l); setBanners((x) => x.filter((b) => b !== 'novoice')); };

  const append: Ctx['append'] = (b) => {
    const p = queue.current.then(async () => {
      const e = await seal(logRef.current, { ...b, id: crypto.randomUUID(), time: new Date().toISOString() });
      logRef.current = [...logRef.current, e];
      setLog(logRef.current);
      try { await appendLog(e); } catch (err) { if (err instanceof StorageFullError) { addBanner('storage'); speakT(say.exportNow()); } }
      return e;
    });
    queue.current = p.catch(() => null);
    return p;
  };

  const onSpeechError = (e: SpeechError, onFail?: () => void) => {
    if (e === 'network') { setMode('keypad'); addBanner('network'); speakT(say.noSignal()); }
    else if (e === 'not-allowed') { setMode('keypad'); addBanner('mic'); speakT(say.keypad()); }
    else if (e === 'unsupported') { setMode('keypad'); addBanner('unsupported'); }
    else { speakT(say.again()); onFail?.(); }
  };

  const listen: Ctx['listen'] = (onResult, onFail) => {
    const a = auto.current;
    const isAuto = a.next; a.next = false;
    if (!isAuto) tapped(a);
    // browser speech needs the network: go straight to the keypad when there is none
    if (!SIM && !navigator.onLine && !demoRef.current) { onSpeechError('network'); return; }
    setListening(true); setInterim('');
    const t0 = performance.now();
    let done = false;
    const finish = (alts: string[]) => { if (!done) { done = true; a.silent = 0; onResult(alts, performance.now() - t0); } };
    a.live = isAuto;
    const l: Listener = {
      onResult: finish,
      onError: (e) => {
        // nothing said on an auto listen: try once more, then leave the tap button; a refused start goes quiet
        if (isAuto) {
          const act = autoError(a, e);
          if (act === 'retry') setTimeout(() => autoRef.current(), 300);
          if (act !== 'report') return;
        }
        onSpeechError(e, onFail);
      },
      onEnd: () => { a.live = false; setListening(false); setInterim(''); },
      onInterim: (text) => {
        setInterim(text);
        // the pause word stops listening at once, without waiting for the speaker to go quiet
        if (hasCmd(text, 'pause')) { speechIn.stop(); setListening(false); setInterim(''); finish([text]); }
      },
    };
    speechIn.start(lang, l);
  };

  const AUTO_SCREENS: Screen[] = ['rollcall', 'turn'];
  const autoListen = () => {
    const a = auto.current;
    if (!hands || !canAutoStart(a) || SIM || demoRef.current || mode === 'keypad' || !AUTO_SCREENS.includes(screen) || !meeting) return;
    if (banners.some((b) => b === 'network' || b === 'mic' || b === 'unsupported')) return;
    if (speechIn.listening || !speechIdle() || !talkRef.current) return;
    a.next = true;
    talkRef.current();
    a.next = false;
  };
  autoRef.current = autoListen;
  const stopAuto = (manual?: boolean) => { if (manual) byHand(auto.current); else auto.current.off = true; stopLive(); };
  // leaving the meeting screens closes an auto listen
  useEffect(() => { if (!AUTO_SCREENS.includes(screen)) stopLive(); }, [screen]);

  const setSession = (s: Session | null) => { newMember(auto.current); setSessionS(s); s ? putKV('session', s) : delKV('session'); };

  const go = (s: Screen) => {
    setScreen(s); setPbStart(null);
    if (s === 'rollcall' && 'wakeLock' in navigator) (navigator as any).wakeLock.request('screen').then((w: any) => (wake.current = w)).catch(() => {});
    if (s === 'records' || s === 'home') { wake.current?.release?.(); wake.current = null; }
  };

  const openPassbook = (id: string | null) => { setPbStart({ id }); setScreen('records'); };

  // first error state from URL, so the banner shows without a mic
  useEffect(() => {
    if (!ready || !params.get('error')) return;
    const e = params.get('error');
    if (e === 'network' || e === 'mic') onSpeechError(e === 'network' ? 'network' : 'not-allowed');
    if (e === 'storage') addBanner('storage');
    if (e === 'novoice') addBanner('novoice');
    if (e === 'unsupported') onSpeechError('unsupported');
  }, [ready]);

  // the voice list can arrive late: only a list that is loaded and has no voice for the language shows the banner
  useEffect(() => {
    if (!group || voiceFb) return;
    const check = () => { if (voiceState(group.lang) === 'no') addBanner('novoice'); };
    check();
    return onVoicesChanged(check);
  }, [group?.lang, voiceFb]);

  // typed text goes through the same handler as speech
  const runSim = (text: string) => {
    if (!text.trim()) return;
    if (!speechIn.listening) { setSimulated(true); talkRef.current?.(); setSimulated(SIM); }
    if (!demoRef.current) byHand(auto.current); // typing takes over from hands-free
    setTimeout(() => speechIn.simulate(text), 0);
  };

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const loadBooks = async () => {
    const d = await loadAll();
    setGroup(d.group ?? null); logRef.current = d.log; setLog(d.log); setSessionS(d.session ?? null);
    setChainOk(d.group ? (await verifyBooks(d.group, d.log)).ok : true);
  };

  /** Play the scripted sample meeting on the sample group; the real books are put back when it is stopped. */
  const startDemo = async () => {
    if (demoRef.current) return;
    const run = { stopped: false };
    demoRef.current = run;
    window.speechSynthesis?.cancel();
    await saveBooks();
    await replaceAll({ ...sampleGroup(), lang }, []);
    await loadBooks();
    setMode('voice'); setBanners((x) => x.filter((b) => b !== 'network')); setScreen('home'); setDemo('playing');
    await sleep(1200);
    for (const st of PLAY_SCRIPT) {
      if (run.stopped) return;
      setCaption(st.say); runSim(st.say);
      await sleep(st.wait);
    }
    if (!run.stopped) { setCaption(''); setDemo('done'); }
  };
  const stopDemo = async () => {
    if (!demoRef.current) return;
    demoRef.current.stopped = true;
    await queue.current; await sleep(150); await queue.current; // let a half-written entry land before the books are swapped back
    await restoreBooks();
    await loadBooks();
    demoRef.current = null; setDemo('off'); setCaption(''); setScreen('home');
  };
  useEffect(() => { if (ready && params.has('play')) startDemo(); }, [ready]);

  useEffect(() => {
    const s = params.get('say');
    if (!ready || !s) return;
    const parts = s.split('||');
    let i = 0;
    const step = () => { if (i < parts.length) { runSim(parts[i++]); setTimeout(step, 400); } };
    setTimeout(step, 400);
  }, [ready]);

  if (!ready) return <div className="app" />;

  if (!group || screen === 'setup') {
    return <Shell onVoice={chooseVoice} banners={banners} lang={lang} chainOk={chainOk} mode={mode} setMode={setMode} simText={simText} setSimText={setSimText} runSim={runSim} offline={!online}>
      <Setup lang={lang} talkRef={talkRef} listen={(r, f) => listen(r, f)} listening={listening}
        canCancel={!!group} onCancel={() => setScreen('home')}
        onDone={async (g) => {
          await replaceAll(g, []);
          setGroup(g); logRef.current = []; setLog([]); setSessionS(null); setChainOk(true); setScreen('home');
        }} />
    </Shell>;
  }

  // while the sample plays or has just played, the demo bar already says it is sample data
  const onOwn = group.sample && demo === 'off' ? () => setScreen('setup') : undefined;
  const ctx: Ctx = { lang, group, log, mode, meeting, members, setMode, go, append, listen, listening, talkRef, speakT, session, setSession, interim, easy, setEasy, hands, setHands, autoListen, stopAuto, stopMic, openPassbook, pbStart };

  const demoBar = demo !== 'off' && (
    <button className={'demobar' + (demo === 'done' ? ' done' : '')} onClick={stopDemo}>
      {demo === 'playing' ? '▶ ' + str('demoBar', lang) : '✔ ' + str('demoDone', lang)}
      {demo === 'playing' && caption && <small>🎤 {caption}</small>}
    </button>
  );

  return (
    <Shell top={demoBar} onOwn={onOwn} bare={screen === 'speechtest'} onVoice={chooseVoice} banners={banners} lang={lang} chainOk={chainOk} mode={mode} setMode={setMode}
      simText={simText} setSimText={setSimText} runSim={runSim} offline={!online}>
      {screen === 'home' && <Home ctx={ctx} meetings={meetings} chainOk={chainOk} settings={settings}
        onInstall={installEv ? async () => { installEv.prompt(); await installEv.userChoice?.catch(() => {}); setInstallEv(null); } : undefined}
        onTamper={async () => {
          if (!(await tamperOne())) return false;
          const d = await loadAll();
          logRef.current = d.log; setLog(d.log); setChainOk(d.group ? (await verifyBooks(d.group, d.log)).ok : true);
          return true;
        }}
        onReset={async () => {
          const g = { ...sampleGroup(), lang };
          await replaceAll(g, []);
          setGroup(g); logRef.current = []; setLog([]); setSessionS(null); setChainOk(true);
        }}
        onPlay={startDemo}
        onSettings={async (s) => { setSettings(s); await putKV('settings', s); setExtraSynonyms(parseSynonymLines(s.synonyms)); }}
        onLang={async (l) => { const g = { ...group, lang: l }; setGroup(g); await putKV('group', g); }}
        onStart={async () => {
          const id = crypto.randomUUID();
          await append({ meetingId: id, type: 'start', member: null, values: { date: localDate(), groupHash: await groupDigest(group) }, alternatives: [], chosenText: '', mode, corrects: null });
          setSession({ meetingId: id, step: 'rollcall', index: 0 }); go('rollcall');
        }} />}
      {screen === 'rollcall' && meeting && <RollCall ctx={ctx} />}
      {screen === 'turn' && meeting && <Turn ctx={ctx} />}
      {screen === 'loan' && meeting && <Loan ctx={ctx} />}
      {screen === 'close' && meeting && <Close ctx={ctx} />}
      {screen === 'records' && <Records ctx={ctx} meetings={meetings} chainOk={chainOk} verify={async () => { const ok = (await verifyBooks(group, logRef.current)).ok;
        setChainOk(ok); return ok; }} />}
      {screen === 'reports' && <Reports ctx={ctx} meetings={meetings} onBack={() => go('home')} />}
      {screen === 'about' && <About ctx={ctx} onBack={() => go('home')} />}
      {screen === 'speechtest' && <SpeechTest ctx={ctx} meetings={meetings} onBack={() => go('home')} />}
      {['rollcall', 'turn', 'loan', 'close'].includes(screen) && !meeting && <Empty icon="📒" text={str('emptyMeeting', lang)} action={str('goHome', lang)} onAction={() => go('home')} />}
    </Shell>
  );
}
