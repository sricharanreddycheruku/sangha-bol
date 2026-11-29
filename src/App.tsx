import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Entry, type Group, type Lang, type MeetingView, type Mode, replay, canGiveLoan, openingState, paymentLocked } from './ledger';
import { checkMeetingEvents, checkFinancialEvents } from '../meeting-rules.mjs';
import { goodValues } from './validate';
import { GENESIS, groupDigest, seal, verifyBooks } from './chain';
import { parseSynonymLines, setExtraSynonyms, setMemberNames } from './parser';
import { hasCmd } from './parser';
import { speechIn, speak, cancelSpeech, speechIdle, hasVoice, voiceState, onVoicesChanged, setSimulated, type Listener, type SpeechError, type TakeLevel } from './speech';
import { say } from './i18n';
import { cloudAllowed, onCloudConsent } from './cloud-consent.mjs';
import { localOnly, onLocalOnly } from './local-speech.mjs';
import { aiRescue, sarvamUp, setKeyterms, AI_TEXT, loadCaps, capsKnown, onCaps } from './sarvam';

const MEETING_WORDS: Record<Lang, string[]> = {
  te: ['పొదుపు', 'వాయిదా', 'వడ్డీ', 'జరిమానా', 'అప్పు', 'కాదు', 'అవును', 'సరే', 'వంద', 'వందలు', 'వెయ్యి', 'podupu', 'vaayida', 'vaddi'],
  hi: ['बचत', 'किस्त', 'ब्याज', 'जुर्माना', 'कर्ज', 'नहीं', 'हाँ', 'सौ', 'हज़ार', 'bachat', 'kist', 'byaaj'],
  en: ['loan', 'yes', 'no', 'hundred', 'thousand'],
};
import { loadAll, putKV, delKV, beginDemo, installBooks, updateGroupLanguage, saveSession, appendLog, appendEntryWithSession, appendEntries, onOtherTab, replaceAll, tamperOne, StorageFullError, type Session, type Settings } from './store';
import { sampleGroup } from './sample';
import { seedDemo, restoreBooks } from './demo';
import { PLAY_SCRIPT } from './app/play';
import { params, SIM, restrictDemoQuery, SCREENS, LANGS, type BannerKind, type Ctx, type Screen, type Texts } from './app/ctx';
import { Shell, Empty, HttpsNote } from './app/ui';
import { backStep, fwdStep } from './app/back';
import { getKV, localDate } from './app/prefs';
import { startSync, joinFromCode, refreshSyncStatus, type Engine } from './sync';
import { SyncChip, SYNC_TEXT } from './app/SyncPanel';
import { str } from './screens/strings';
import Setup from './screens/Setup';
import Home from './screens/Home';
import RollCall from './screens/RollCall';
import Turn from './screens/Turn';
import Loan from './screens/Loan';
import Close from './screens/Close';
import Records from './screens/Records';
// rarely opened screens load on demand, so the meeting screens start faster
const Reports = lazy(() => import('./screens/Reports'));
const SpeechTest = lazy(() => import('./screens/SpeechTest'));
const About = lazy(() => import('./screens/About'));
import { type Auto, newAuto, canAutoStart, newMember, tapped, byHand, autoError } from './app/auto';

/** Replay that never takes the app down: if edited data trips it, the screens get an empty book and the chain warning stays. */
function safeReplay(g: Group, log: Entry[]): ReturnType<typeof replay> {
  try { return replay(g, log); } catch { return { members: {}, meetings: [] }; }
}

/** A write that did not reach the phone's storage; the screen has already shown why. */
class SaveError extends Error {}
const MEETING_SCREENS: Screen[] = ['rollcall', 'turn', 'loan', 'close'];

export default function App() {
  // crypto.subtle and randomUUID exist only on https or localhost
  const secure = !!(globalThis.crypto?.subtle && globalThis.crypto.randomUUID);
  return secure ? <Main /> : <HttpsNote />;
}

function Main() {
  const [ready, setReady] = useState(false);
  const [bootFailed, setBootFailed] = useState(false);
  const urlDemoAllowed = useRef(false);
  const [group, setGroup] = useState<Group | null>(null);
  // member names are words, never misheard numbers, before any sentence of this group is parsed
  useMemo(() => setMemberNames(group?.members.map((m) => m.name) ?? []), [group]);
  const [log, setLog] = useState<Entry[]>([]);
  const logRef = useRef<Entry[]>([]);
  const [chainOk, setChainOkS] = useState(true);
  // false when the books have start entries without a group fingerprint (older books): opening balances are then not covered
  const [covered, setCovered] = useState(true);
  const chainOkRef = useRef(true);
  const setChainOk = (ok: boolean) => { chainOkRef.current = ok; setChainOkS(ok); };
  const [screen, setScreen] = useState<Screen>('setup');
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const [session, setSessionS] = useState<Session | null>(null);
  const [settings, setSettings] = useState<Settings>({ synonyms: '' });
  const [mode, setMode] = useState<Mode>('voice');
  const automaticKeypad = useRef(false);
  const manualMode = useRef(false);
  const [banners, setBanners] = useState<BannerKind[]>([]);
  const [listening, setListening] = useState(false);
  const [simText, setSimText] = useState('');
  const [interim, setInterim] = useState('');
  const [sending, setSending] = useState(false);
  const [missed, setMissed] = useState(false);
  // how the last recording sounded (recorder path only); kept in a ref so a result handler reads it at once
  const takeRef = useRef<TakeLevel>('ok');
  const [, setTake] = useState<TakeLevel>('ok');
  const [easy, setEasyS] = useState(false);
  const [hands, setHandsS] = useState(true);
  const [pbStart, setPbStart] = useState<Ctx['pbStart']>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [installEv, setInstallEv] = useState<any>(null);
  const talkRef = useRef<(() => void) | null>(null);
  // true while the latest input came from the typed box (or a sample phrase), so new entries are marked via: 'text'
  const viaText = useRef(false);
  // the sentence the AI backup made from the last thing heard; an entry saved from it is marked via: 'ai'
  const aiText = useRef('');
  // what was heard when the AI backup made that sentence, kept on the saved entry
  const aiHeard = useRef('');
  // the words already sent to the AI backup for this listen, so its fallback is not sent again
  const aiTried = useRef('');
  // bumped by every listen: an AI answer that comes back after something new was said is dropped
  const listenGen = useRef(0);
  const [thinking, setThinking] = useState(false);
  const typing = useRef(false);
  const queue = useRef(Promise.resolve<unknown>(null));
  const starting = useRef(false);
  const wake = useRef<any>(null);
  // set while the sample meeting is on screen: speech output stays silent
  const demoRef = useRef<{ stopped: boolean } | null>(null);
  const syncRef = useRef<Engine | null>(null);
  const [demo, setDemo] = useState<'off' | 'playing' | 'done' | 'failed'>('off');
  const [caption, setCaption] = useState('');
  // voice to use when the phone has none for the group's language (chosen on the banner, kept on the phone)
  const [voiceFb, setVoiceFb] = useState<Lang | null>(null);

  // hands-free: off is set by keypad, typed box or silence; silent counts empty auto listens in a row; live is an auto listen in progress
  const auto = useRef<Auto>(newAuto());
  const autoRef = useRef<() => void>(() => {});
  const setHands = (v: boolean) => { setHandsS(v); putKV('handsfree', v); if (v) tapped(auto.current); else stopLive(); };
  const stopMic = () => {
    listenGen.current++;
    speechIn.stop(); auto.current.live = false;
    setListening(false); setInterim(''); setSending(false); setThinking(false);
  };
  useEffect(() => { const stop = onCloudConsent(() => { stopMic(); cancelSpeech(); if (!cloudAllowed()) byHand(auto.current); }); return () => { stop(); }; }, []);
  const stopLive = () => { if (auto.current.live) stopMic(); };
  // the mode shown is the mode used: keypad closes the mic and hands-free, voice opens hands-free again
  useEffect(() => onLocalOnly(enabled => {
    stopMic(); cancelSpeech(); byHand(auto.current);
    if (enabled) setBanners(x => x.filter(b => b !== 'network' && b !== 'unsupported' && b !== 'novoice'));
  }), []);
  const changeMode = (m: Mode) => { manualMode.current = true; automaticKeypad.current = false; setMode(m); if (m === 'keypad') { byHand(auto.current); stopMic(); } else tapped(auto.current); };
  const setEasy = (v: boolean) => { setEasyS(v); putKV('easy', v); };
  useEffect(() => { document.documentElement.classList.toggle('easy', easy); }, [easy]);
  useEffect(() => {
    const up = () => { setOnline(true); setBanners((x) => x.filter((b) => b !== 'network')); void loadCaps(true); };
    const down = () => setOnline(false);
    const inst = (e: Event) => { e.preventDefault(); setInstallEv(e); };
    window.addEventListener('online', up); window.addEventListener('offline', down); window.addEventListener('beforeinstallprompt', inst);
    window.addEventListener('appinstalled', () => setInstallEv(null));
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); window.removeEventListener('beforeinstallprompt', inst); };
  }, []);

  // ?lang= sets the language for this visit until a language is picked on the screen
  const [uiLang, setUiLang] = useState<Lang | null>(LANGS.find((l) => l === params.get('lang')) ?? null);
  const lang: Lang = uiLang ?? group?.lang ?? 'te';
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const [recSel, setRecSel] = useState<string | null>(null);
  const addBanner = (b: BannerKind) => setBanners((x) => (x.includes(b) ? x : [...x, b]));
  useEffect(() => {
    if (!ready || SIM) return;
    const refresh = () => {
      if (speechIn.supported && automaticKeypad.current) {
        automaticKeypad.current = false;
        setBanners((x) => x.filter((b) => b !== 'unsupported'));
        if (!manualMode.current) setMode('voice');
      } else if (!speechIn.supported && capsKnown() && !manualMode.current) {
        automaticKeypad.current = true; setMode('keypad'); addBanner('unsupported');
      }
    };
    const stop = onCaps(refresh);
    void loadCaps(); refresh();
    const timer = window.setInterval(() => { if (navigator.onLine) { void loadCaps(); refresh(); } }, 30000);
    return () => { stop(); clearInterval(timer); };
  }, [ready]);

  useEffect(() => {
    (async () => {
      // New invite links use a fragment so the secret never reaches the web server in a URL.
      // Accept old query links too, and remove both forms before doing any network work.
      const fragment = new URLSearchParams(location.hash.slice(1));
      const jc = fragment.get('join') ?? params.get('join');
      if (jc) {
        params.delete('join');
        fragment.delete('join');
        history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params.toString() : '') + (fragment.toString() ? '#' + fragment.toString() : ''));
      }
      await restoreBooks(); // recover real books before asking about an invite
      if (jc) {
        const cur = await loadAll();
        const jl = cur.group?.lang ?? 'te';
        if (!cur.group || (cur.group.sample && !cur.log.length) || confirm(SYNC_TEXT.joinAsk[jl])) {
          if (!(await joinFromCode(jc))) alert(SYNC_TEXT.joinFail[jl]);
        }
      }
      const wanted = params.get('screen') ?? (params.has('speechtest') ? 'speechtest' : null);
      const scr = SCREENS.find((s) => s === wanted) ?? null;
      let d = await loadAll();
      urlDemoAllowed.current = !jc && !d.sync && (!d.group || (d.group.sample === true && d.log.length === 0));
      if (!urlDemoAllowed.current) restrictDemoQuery();
      // A link can open a screen, but sample fixtures and simulated actions are limited to unused sample books.
      if (scr && !['speechtest', 'setup', 'about'].includes(scr) && urlDemoAllowed.current) { await seedDemo(scr); d = await loadAll(); }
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
      await checkBooks(d.group, d.log);
      const { meetings } = d.group ? safeReplay(d.group, d.log) : { meetings: [] };
      const open = meetings.find((m) => !m.locked);
      if (scr && (!MEETING_SCREENS.includes(scr) || open)) setScreen(scr);
      else if (!d.group) setScreen('setup');
      else if (open && d.session?.meetingId === open.id) {
        setScreen(d.session.step === 'turns' ? 'turn' : d.session.step === 'loans' ? 'loan' : d.session.step === 'close' ? 'close' : 'rollcall');
      } else setScreen('home');
      setSessionS(d.session && open?.id === d.session.meetingId ? d.session : null);
      const err = params.get('error');
      if (err === 'network') speechIn.forcedError = 'network';
      if (err === 'mic') speechIn.forcedError = 'not-allowed';
      setReady(true);
    })().catch(() => setBootFailed(true));
    if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js', { type: 'module' }).catch(() => {});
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

  const append: Ctx['append'] = (b0, next, expectedHead) => {
    const viaAi = !!aiText.current && b0.mode !== 'keypad' && b0.alternatives[0] === aiText.current;
    const b = viaAi ? { ...b0, values: { ...b0.values, via: 'ai', heard: aiHeard.current } } : viaText.current && b0.mode !== 'keypad' ? { ...b0, values: { ...b0.values, via: 'text' } } : b0;
    const context = group ? { group, demo: !!demoRef.current } : null;
    const p = queue.current.then(async () => {
      const before = logRef.current;
      try {
        const e = await seal(before, { ...b, id: crypto.randomUUID(), time: new Date().toISOString() });
        if (!context || !chainOkRef.current || !goodValues(e, new Set(context.group.members.map((m) => m.id))) || !checkMeetingEvents([...before, e]).ok || !checkFinancialEvents(context.group, [...before, e]).ok) throw new Error('Invalid meeting event');
        if (expectedHead !== undefined && (before.at(-1)?.hash ?? null) !== expectedHead) throw new Error('Confirmation expired');
        if (e.type === 'turn' || (e.type === 'loan' && e.values.decision === 'given')) {
          const state = replay(context.group, before);
          const member = e.member && state.members[e.member];
          const meeting = state.meetings.find(m => m.id === e.meetingId);
          if (!member || !meeting || !e.member || meeting.attendance[e.member] !== 'present') throw new Error('Member no longer eligible');
          if (e.type === 'loan' && (!canGiveLoan(member) || !meeting.turns[e.member])) throw new Error('Loan no longer eligible');
          if (e.type === 'turn') {
            const initial = openingState(context.group, before, e.meetingId)[e.member];
            if (!initial || paymentLocked(meeting, e.member) || Number(e.values.principal) > initial.loanOutstanding || Number(e.values.applied ?? e.values.principal) !== Number(e.values.principal)) throw new Error('Payment no longer eligible');
          }
        }
        if (next === undefined) await appendLog(e, context); else await appendEntryWithSession(e, next, context);
        logRef.current = [...before, e];
        setLog(logRef.current);
        setBanners((x) => x.filter((k) => k !== 'saveFail'));
        syncRef.current?.nudge();
        // a new meeting carries the group fingerprint, so the opening balances are covered from here on
        if (e.type === 'start' && typeof e.values.groupHash === 'string') setCovered(true);
        if (next !== undefined) { newMember(auto.current); setSessionS(next); }
        return e;
      } catch (err) {
        // nothing was saved: take the entry back out, show why, and show what the phone really holds
        logRef.current = before; setLog(before);
        if (err instanceof StorageFullError) { addBanner('storage'); speakT(say.exportNow()); }
        else { addBanner('saveFail'); speakT({ te: str('saveFail', 'te'), hi: str('saveFail', 'hi'), en: str('saveFail', 'en') }); }
        await loadBooks().catch(() => {});
        throw new SaveError('not saved');
      }
    });
    queue.current = p.catch(() => null);
    return p;
  };

  const appendAttendance: Ctx['appendAttendance'] = (batch, next) => {
    const context = group ? { group, demo: !!demoRef.current } : null;
    const provenance = batch.mode !== 'keypad' && aiText.current && batch.alternatives[0] === aiText.current
      ? { via: 'ai', heard: aiHeard.current } : batch.mode !== 'keypad' && viaText.current ? { via: 'text' } : {};
    const p = queue.current.then(async () => {
      try {
        const before = logRef.current;
        if (!context || !chainOkRef.current || batch.head !== (before.at(-1)?.hash ?? null)) throw new Error('Attendance snapshot changed');
        const state = replay(context.group, before);
        if (!state.meetings.some(m => m.id === batch.meetingId && !m.locked)) throw new Error('Meeting changed');
        const ids = new Set(context.group.members.map(m => m.id));
        if (new Set(batch.changes.map(c => c.member)).size !== batch.changes.length) throw new Error('Duplicate attendance change');
        const log = before.slice(), entries: Entry[] = [];
        for (const change of batch.changes) {
          const e = await seal(log, { id: crypto.randomUUID(), time: new Date().toISOString(), meetingId: batch.meetingId,
            type: 'attendance', member: change.member, values: { status: change.status, ...provenance },
            alternatives: [...batch.alternatives], chosenText: batch.text, mode: batch.mode, corrects: null });
          if (!goodValues(e, ids)) throw new Error('Invalid attendance');
          log.push(e); entries.push(e);
        }
        if (!checkMeetingEvents(log).ok || !checkFinancialEvents(context.group, log).ok) throw new Error('Invalid meeting history');
        if (entries.length) {
          await appendEntries(entries, next, context);
          logRef.current = log; setLog(log); syncRef.current?.nudge();
        } else if (next !== undefined && !(await saveSession(next, context, before.at(-1)?.hash ?? GENESIS))) throw new Error('Meeting cursor changed');
        if (next !== undefined) { newMember(auto.current); setSessionS(next); }
        setBanners(x => x.filter(k => k !== 'saveFail'));
      } catch (err) {
        if (err instanceof StorageFullError) { addBanner('storage'); speakT(say.exportNow()); }
        else { addBanner('saveFail'); speakT({ te: str('saveFail', 'te'), hi: str('saveFail', 'hi'), en: str('saveFail', 'en') }); }
        await loadBooks().catch(() => {});
        throw new SaveError('attendance not saved');
      }
    });
    queue.current = p.catch(() => null);
    return p;
  };

  const onSpeechError = (e: SpeechError, onFail?: () => void) => {
    if (e === 'network') { setMode('keypad'); addBanner('network'); speakT(say.noSignal()); }
    else if (e === 'not-allowed') { setMode('keypad'); addBanner('mic'); speakT(say.keypad()); }
    else if (e === 'unsupported') { if (!speechIn.browserSupported && !manualMode.current) automaticKeypad.current = true; setMode('keypad'); addBanner('unsupported'); }
    else { setMissed(true); speakT(say.retry(takeRef.current)); onFail?.(); }
  };

  const listen: Ctx['listen'] = (onResult, onFail, language = lang) => {
    const a = auto.current;
    const isAuto = a.next; a.next = false;
    if (!typing.current) viaText.current = false;
    if (!isAuto) tapped(a);
    // browser speech needs the network: go straight to the keypad when there is none
    if (!SIM && !navigator.onLine && !localOnly() && !demoRef.current && !typing.current) { onSpeechError('network'); return; }
    setListening(true); setInterim(''); setSending(false); setMissed(false);
    takeRef.current = 'ok'; setTake('ok');
    const t0 = performance.now();
    let done = false;
    const names = group?.members.map((m) => m.name) ?? [];
    // the meeting words help the recogniser as much as the names do
    setKeyterms([...names, ...MEETING_WORDS[language], 'savings', 'instalment', 'interest', 'fine'].slice(0, 50));
    aiTried.current = ''; const generation = ++listenGen.current; setThinking(false);
    const origin = screenRef.current, head = logRef.current.at(-1)?.hash;
    const current = () => generation === listenGen.current && origin === screenRef.current && head === logRef.current.at(-1)?.hash;
    const finish = (alts: string[]) => {
      if (done || !current()) return;
      done = true; a.silent = 0; setSending(false);
      onResult(alts, performance.now() - t0);
    };
    a.live = isAuto;
    const l: Listener = {
      onResult: finish,
      onError: (e) => {
        if (!current()) return;
        setSending(false);
        // nothing said on an auto listen: try once more, then leave the tap button; a refused start goes quiet
        if (isAuto) {
          const act = autoError(a, e);
          if (act === 'retry') setTimeout(() => { if (current()) autoRef.current(); }, 300);
          if (act !== 'report') return;
        }
        onSpeechError(e, onFail);
      },
      onEnd: () => { if (generation !== listenGen.current) return; a.live = false; setListening(false); setInterim(''); setSending(false); },
      onSending: () => { if (current()) setSending(true); },
      onQuiet: (lv) => { if (current()) { takeRef.current = lv; setTake(lv); } },
      onInterim: (text) => {
        if (!current()) return;
        setInterim(text);
        // the pause word stops listening at once, without waiting for the speaker to go quiet
        if (hasCmd(text, 'pause')) { speechIn.stop(); setListening(false); setInterim(''); finish([text]); }
      },
    };
    speechIn.start(language, l);
  };

  const AUTO_SCREENS: Screen[] = ['rollcall', 'turn'];
  const autoListen = () => {
    const a = auto.current;
    if (!hands || !canAutoStart(a) || SIM || demoRef.current || mode === 'keypad' || !AUTO_SCREENS.includes(screen) || !meeting) return;
    if (banners.some((b) => (b === 'network' && !localOnly()) || b === 'mic' || b === 'unsupported')) return;
    if (speechIn.listening || !speechIdle() || !talkRef.current) return;
    a.next = true;
    talkRef.current();
    a.next = false;
  };
  autoRef.current = autoListen;
  const stopAuto = (manual?: boolean) => { if (manual) byHand(auto.current); else auto.current.off = true; stopLive(); };
  // leaving the meeting screens closes an auto listen
  useEffect(() => { if (!AUTO_SCREENS.includes(screen)) stopLive(); }, [screen]);

  const setSession = (s: Session | null) => {
    stopMic(); newMember(auto.current); setSessionS(s);
    if (!group) return;
    const context = { group, demo: !!demoRef.current }, head = logRef.current.at(-1)?.hash ?? GENESIS;
    const p = queue.current.then(async () => { if (!(await saveSession(s, context, head))) await loadBooks(); });
    queue.current = p.catch(() => { addBanner('saveFail'); });
  };

  const go = (s: Screen) => {
    if (s !== screenRef.current) { stopMic(); screenRef.current = s; }
    setScreen(s); setPbStart(null); setRecSel(null);
    if (s === 'rollcall' && 'wakeLock' in navigator) (navigator as any).wakeLock.request('screen').then((w: any) => (wake.current = w)).catch(() => {});
    if (s === 'records' || s === 'home') { wake.current?.release?.(); wake.current = null; }
  };

  const openPassbook = (id: string | null) => { go('records'); setPbStart({ id }); };
  const openRecords = (id: string) => { go('records'); setRecSel(id); };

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
    // typed text needs no mic and no network: it reaches the screen's handler even when speech is blocked or offline
    typing.current = true;
    const forced = speechIn.forcedError; speechIn.forcedError = null;
    if (!speechIn.listening) { setSimulated(true); talkRef.current?.(); setSimulated(SIM); }
    speechIn.forcedError = forced;
    typing.current = false;
    viaText.current = true;
    if (!demoRef.current) byHand(auto.current); // typing takes over from hands-free
    const generation = listenGen.current;
    setTimeout(() => { if (generation === listenGen.current) speechIn.simulate(text); }, 0);
  };

  // a sentence a screen could not read goes to the AI backup once, with what is on screen; its answer
  // comes back through the same screen handler, so the read-back and the yes step still decide
  const rescue: Ctx['rescue'] = (alts, c, again) => {
    const heard = alts[0] ?? '';
    if (demoRef.current || localOnly() || !group || !sarvamUp('parse') || !heard.trim() || heard === aiText.current || heard === aiTried.current) return false;
    aiTried.current = heard;
    const gen = listenGen.current, scr = screen, head = logRef.current.at(-1)?.hash;
    setThinking(true);
    aiRescue(alts, lang, group.members.map((m) => m.name), c).then((s) => {
      if (gen !== listenGen.current || demoRef.current) return;
      setThinking(false);
      if (screenRef.current !== scr || head !== logRef.current.at(-1)?.hash) return;
      if (s) { aiText.current = s; aiHeard.current = heard; again([s]); } else again(alts);
    });
    return true;
  };
  const fromAi = (alts: string[]) => !!aiText.current && alts[0] === aiText.current;

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const checkBooks = async (g: Group | undefined, l: Entry[]) => {
    chainOkRef.current = false;
    const r = g ? await verifyBooks(g, l).catch(() => ({ ok: false, groupCovered: false })) : null;
    setChainOk(r ? r.ok : true); setCovered(r ? r.groupCovered : true);
  };
  const loadBooks = async () => {
    const d = await loadAll();
    if (JSON.stringify(logRef.current) !== JSON.stringify(d.log)) stopMic();
    setGroup(d.group ?? null); logRef.current = d.log; setLog(d.log);
    const open = d.group ? safeReplay(d.group, d.log).meetings.find((m) => !m.locked) : undefined;
    const next = d.session && open?.id === d.session.meetingId ? d.session : null;
    setSessionS(next);
    setScreen((s) => {
      if (!MEETING_SCREENS.includes(s)) return s;
      if (!open) return 'home';
      if (!next) return 'rollcall';
      return next.step === 'turns' ? 'turn' : next.step === 'loans' ? 'loan' : next.step === 'close' ? 'close' : 'rollcall';
    });
    await checkBooks(d.group, d.log);
  };
  // another tab saved something: take its books so this tab does not write on old ones
  useEffect(() => {
    if (!ready) return;
    const reload = () => { if (!demoRef.current) queue.current = queue.current.then(loadBooks).catch(() => null); };
    const stop = onOtherTab(reload);
    const vis = () => { if (document.visibilityState === 'visible' && typeof BroadcastChannel === 'undefined') reload(); };
    document.addEventListener('visibilitychange', vis);
    const quiet = (e: PromiseRejectionEvent) => { if (e.reason instanceof SaveError) e.preventDefault(); };
    window.addEventListener('unhandledrejection', quiet);
    return () => { stop(); document.removeEventListener('visibilitychange', vis); window.removeEventListener('unhandledrejection', quiet); };
  }, [ready]);

  // live sync with other devices (only when turned on); changes from them go through the same save queue
  useEffect(() => {
    if (!ready) return;
    const run = (fn: () => Promise<void>) => { const p = queue.current.then(fn); queue.current = p.catch(() => null); return p; };
    const e = startSync({ run, reload: loadBooks, paused: () => !!demoRef.current });
    syncRef.current = e;
    return () => { e.stop(); syncRef.current = null; };
  }, [ready]);

  /** Play the scripted sample meeting on the sample group; the real books are put back when it is stopped. */
  const startDemo = async () => {
    if (demoRef.current) return;
    const run = { stopped: false };
    demoRef.current = run;
    stopMic();
    cancelSpeech();
    try {
      await queue.current;
      if (!(await beginDemo({ ...sampleGroup(), lang }))) { demoRef.current = null; addBanner('saveFail'); return; }
      await loadBooks();
    } catch { demoRef.current = null; addBanner('saveFail'); return; }
    setMode('voice'); setBanners((x) => x.filter((b) => b !== 'network')); setScreen('home'); setDemo('playing');
    await sleep(1200);
    for (const st of PLAY_SCRIPT) {
      if (run.stopped) return;
      setCaption(st.say); runSim(st.say);
      await sleep(st.wait);
    }
    if (!run.stopped) {
      await queue.current;
      let complete = false;
      try {
        const d = await loadAll();
        complete = !!d.demoActive && !!d.group?.sample && d.log.filter(e => e.type === 'start').length === 1 &&
          d.log.at(-1)?.type === 'close' && (await verifyBooks(d.group, d.log)).ok;
      } catch { /* a failed or unreadable sample is never labelled complete */ }
      if (!run.stopped) { setCaption(''); setDemo(complete ? 'done' : 'failed'); }
    }
  };
  const stopDemo = async () => {
    if (!demoRef.current) return;
    demoRef.current.stopped = true;
    stopMic();
    await queue.current; await sleep(150); await queue.current; // let a half-written entry land before the books are swapped back
    try { await restoreBooks(); await loadBooks(); }
    catch { addBanner('saveFail'); return; }
    demoRef.current = null; setDemo('off'); setCaption(''); setScreen('home');
  };
  useEffect(() => { if (ready && urlDemoAllowed.current && params.has('play')) startDemo(); }, [ready]);

  useEffect(() => {
    const s = params.get('say');
    if (!ready || !s || !urlDemoAllowed.current || params.has('play')) return;
    const parts = s.split('||');
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    const step = () => { if (i < parts.length) { runSim(parts[i++]); timer = setTimeout(step, 400); } };
    timer = setTimeout(step, 400);
    return () => clearTimeout(timer);
  }, [ready]);

  // member= and say= apply to the first screen only; later screens and Next taps must not see them again
  useEffect(() => { if (ready) { params.delete('member'); params.delete('say'); } }, [ready]);

  if (!ready) return <main className="app"><section className="screen"><h1>Sangha Bol</h1>
    {bootFailed ? <div role="alert" className="note bad"><p>{{ te: 'పుస్తకాలు తెరవలేకపోయాం. మీ డేటాను తొలగించవద్దు.', hi: 'खाते नहीं खुल सके। अपना डेटा न मिटाएँ।', en: 'Could not open your books. Do not clear your data.' }[lang]}</p><button className="secondary" onClick={() => location.reload()}>{{ te: 'మళ్లీ ప్రయత్నించండి', hi: 'फिर कोशिश करें', en: 'Retry' }[lang]}</button></div> : <div role="status">{{ te: 'పుస్తకాలు తెరుస్తున్నాం…', hi: 'खाते खोल रहे हैं…', en: 'Opening your books…' }[lang]}</div>}
  </section></main>;

  if (!group || screen === 'setup') {
    return <Shell onVoice={chooseVoice} banners={banners} lang={lang} chainOk={chainOk} mode={mode} setMode={changeMode} simText={simText} setSimText={setSimText} runSim={runSim} offline={!online} screen="setup">
      <Setup lang={lang} dock={{ listening, talkRef, interim, mode, stopMic, runSim }} listen={listen}
        canCancel={!!group} onCancel={() => go('home')} replacing={!!group && (!group.sample || log.length > 0)}
        onDone={async (g) => {
          if (demoRef.current) { addBanner('saveFail'); return; }
          try {
            const expected = await loadAll();
            if (expected.log.length !== logRef.current.length || expected.log.at(-1)?.hash !== logRef.current.at(-1)?.hash || JSON.stringify(expected.group ?? null) !== JSON.stringify(group)) throw new Error('Books changed');
            if (!(await installBooks(g, [], null, expected))) throw new Error('Books changed');
            await refreshSyncStatus();
            setGroup(g); logRef.current = []; setLog([]); setSessionS(null); setChainOk(true); setCovered(false); go('home');
          } catch { addBanner('saveFail'); await loadBooks().catch(() => {}); }
        }} />
    </Shell>;
  }

  // while the sample plays or has just played, the demo bar already says it is sample data
  const onOwn = group.sample && demo === 'off' ? () => setScreen('setup') : undefined;
  const ctx: Ctx = { lang, group, log, mode, meeting, members, setMode, go, append, appendAttendance, listen, listening, sending, missed, talkRef, speakT, session, setSession, interim, take: () => takeRef.current, easy, setEasy, hands, setHands, autoListen, stopAuto, stopMic, openPassbook, pbStart, openRecords, recSel, runSim, rescue, fromAi };

  const demoBar = demo !== 'off' && (
    <button className={'demobar' + (demo === 'done' ? ' done' : demo === 'failed' ? ' failed' : '')} onClick={stopDemo}>
      {demo === 'playing' ? '▶ ' + str('demoBar', lang) : demo === 'failed' ? '⚠ ' + str('demoFailed', lang) : '✔ ' + str('demoDone', lang)}
      {demo === 'playing' && caption && <small>🎤 {caption}</small>}
    </button>
  );

  // back on a meeting step: the previous member or step; saved entries are not touched
  const onBack = meeting && MEETING_SCREENS.includes(screen) ? () => {
    const b = backStep(screen, session, meeting.id, group.members.filter((m) => meeting.attendance[m.id] === 'present').length);
    if (b.session !== session) setSession(b.session);
    go(b.screen);
  } : undefined;
  // next on a meeting step: the next member, saved or not, or the next step once the roll call is done
  const present = meeting ? group.members.filter((m) => meeting.attendance[m.id] === 'present').length : 0;
  const rollDone = !!meeting && group.members.length > 0 && group.members.every((m) => meeting.attendance[m.id]);
  const fwd = meeting && MEETING_SCREENS.includes(screen) ? fwdStep(screen, session, meeting.id, present, rollDone) : null;
  const onFwd = fwd ? () => { setSession(fwd.session); go(fwd.screen); } : undefined;
  const STEP_OF: Partial<Record<Screen, Session['step']>> = { rollcall: 'rollcall', turn: 'turns', loan: 'loans', close: 'close' };
  const onJump = meeting ? (s: Screen) => { setSession({ meetingId: meeting.id, step: STEP_OF[s]!, index: 0 }); go(s); } : undefined;

  return (
    <Shell top={demoBar} onOwn={screen === 'home' ? onOwn : undefined} screen={screen} onHome={() => go('home')} onBack={onBack} onFwd={onFwd} onJump={onJump} jumpMax={rollDone ? 3 : 0} chip={MEETING_SCREENS.includes(screen) ? <SyncChip lang={lang} /> : undefined} bare={screen === 'speechtest'} onVoice={chooseVoice} banners={banners} lang={lang} chainOk={chainOk} mode={mode} setMode={changeMode}
      simText={simText} setSimText={setSimText} runSim={runSim} offline={!online}>
      {thinking && <div className="note" role="status" style={{ position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 50, maxWidth: 'calc(100% - 32px)' }}>⏳ {AI_TEXT.thinking[lang]}</div>}
      {!MEETING_SCREENS.includes(screen) && <SyncChip lang={lang} />}
      {screen === 'home' && <Home ctx={ctx} meetings={meetings} chainOk={chainOk} covered={covered} settings={settings}
        onInstall={installEv ? async () => { installEv.prompt(); await installEv.userChoice?.catch(() => {}); setInstallEv(null); } : undefined}
        onTamper={async () => {
          if (!group.sample || !(await tamperOne())) return false; // demo tool: sample data only
          const d = await loadAll();
          logRef.current = d.log; setLog(d.log); await checkBooks(d.group, d.log);
          return true;
        }}
        onReset={async () => {
          if (!group.sample || demoRef.current) return;
          const g = { ...sampleGroup(), lang };
          try {
            const expected = await loadAll();
            if (expected.demoActive || JSON.stringify(expected.group) !== JSON.stringify(group) || expected.log.length !== logRef.current.length || expected.log.at(-1)?.hash !== logRef.current.at(-1)?.hash) throw new Error('Books changed');
            if (!(await installBooks(g, [], null, expected))) throw new Error('Books changed');
            await refreshSyncStatus();
            setGroup(g); logRef.current = []; setLog([]); setSessionS(null); setChainOk(true); setCovered(false);
          } catch { addBanner('saveFail'); await loadBooks().catch(() => {}); }
        }}
        onPlay={startDemo}
        onSettings={async (s) => { setSettings(s); await putKV('settings', s); setExtraSynonyms(parseSynonymLines(s.synonyms)); }}
        onLang={async (l) => {
          stopMic();
          try { if (await updateGroupLanguage({ group, demo: !!demoRef.current }, l)) { setUiLang(null); setGroup({ ...group, lang: l }); } else await loadBooks(); }
          catch { addBanner('saveFail'); }
        }}
        onStart={async () => {
          if (starting.current || !chainOk) return;
          starting.current = true;
          try {
            await queue.current;
            const existing = safeReplay(group, logRef.current).meetings.find((m) => !m.locked);
            if (existing) { go(session?.step === 'turns' ? 'turn' : session?.step === 'loans' ? 'loan' : session?.step === 'close' ? 'close' : 'rollcall'); return; }
            const id = crypto.randomUUID();
          try {
            await append({ meetingId: id, type: 'start', member: null, values: { date: localDate(), financialRules: 2, groupHash: await groupDigest(group) }, alternatives: [], chosenText: '', mode, corrects: null },
              { meetingId: id, step: 'rollcall', index: 0 });
          } catch { return; } // the failure note is already on screen
            go('rollcall');
          } finally { starting.current = false; }
        }} />}
      {screen === 'rollcall' && meeting && <RollCall ctx={ctx} />}
      {screen === 'turn' && meeting && <Turn ctx={ctx} />}
      {screen === 'loan' && meeting && <Loan ctx={ctx} />}
      {screen === 'close' && meeting && <Close ctx={ctx} chainOk={chainOk} />}
      {screen === 'records' && <Records ctx={ctx} meetings={meetings} chainOk={chainOk} covered={covered} verify={async () => { const r = await verifyBooks(group, logRef.current);
        setChainOk(r.ok); setCovered(r.groupCovered); return r.ok; }} />}
      <Suspense fallback={null}>
      {screen === 'reports' && <Reports ctx={ctx} meetings={meetings} onBack={() => go('home')} />}
      {screen === 'about' && <About ctx={ctx} onBack={() => go('home')} />}
      {screen === 'speechtest' && <SpeechTest ctx={ctx} meetings={meetings} onBack={() => go('home')} />}
      </Suspense>
      {['rollcall', 'turn', 'loan', 'close'].includes(screen) && !meeting && <Empty icon="📒" text={str('emptyMeeting', lang)} action={str('goHome', lang)} onAction={() => go('home')} />}
    </Shell>
  );
}
