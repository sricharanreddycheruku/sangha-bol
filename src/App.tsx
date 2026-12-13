import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { absentUnpaid, activeMembers, type Entry, type Group, type Lang, type MeetingView, type Mode, replay, dropDiscarded } from './ledger';
import { groupDigest, seal, verifyBooks } from './chain';
import { hasCmd, isLoanRequest, parseSynonymLines, setExtraSynonyms, setMemberNames, voiceAsk, langAsk, backAsk } from './parser';
import { helpSay } from './app/help';
import { clearHeard, speechIn, speak, speechIdle, hasVoice, voiceState, onVoicesChanged, setSimulated, slowDown, type Listener, type SpeechError, type TakeLevel } from './speech';
import { say, t } from './i18n';
import { isExtra, browserLang } from './lang';
import { loanFor } from './loanIntent';
import { aiRescue, sarvamUp, setKeyterms, AI_TEXT } from './sarvam';
import { answerAsk, askIntent, intentHint, intentSentence, type Intent, type TabName } from './intent';
import { isNav, navAsk, pageOfTab, pageWords, type NavAct } from './app/voiceNav';
import { offlineEars, useOfflineEars } from './offlineEars';

const CORE_WORDS: Record<'te' | 'hi' | 'en', string[]> = {
  te: ['పొదుపు', 'వాయిదా', 'వడ్డీ', 'జరిమానా', 'అప్పు', 'కాదు', 'అవును', 'సరే', 'వంద', 'వందలు', 'వెయ్యి', 'podupu', 'vaayida', 'vaddi'],
  hi: ['बचत', 'किस्त', 'ब्याज', 'जुर्माना', 'कर्ज', 'नहीं', 'हाँ', 'सौ', 'हज़ार', 'bachat', 'kist', 'byaaj'],
  en: ['loan', 'yes', 'no', 'hundred', 'thousand'],
};
/** Words the recogniser should favour: the fixed list for te / hi / en, the field words from the language pack for the others. */
const meetingWords = (l: Lang): string[] => (isExtra(l) ? (['savings', 'instalment', 'interest', 'fine', 'loan', 'no', 'yes'] as const).map((k) => t(k, l)) : CORE_WORDS[l]);
// the meeting words help the recogniser as much as the names do
const meetingKeyterms = (members: { name: string }[], l: Lang) => [...members.map((m) => m.name), ...meetingWords(l), 'savings', 'instalment', 'interest', 'fine'].slice(0, 50);
import { currentSlot, rememberSlot, addSeededSlot } from './groups';
import { loadAll, putKV, delKV, appendLog, appendEntryWithSession, onOtherTab, replaceAll, tamperOne, beginSampleBooks, restoreSampleBooks, BooksChangedError, StorageFullError, type Session, type Settings } from './store';
import { sampleGroup } from './sample';
import { seedDemo } from './demo';
import { playScript, TOUR_STEPS } from './app/play';
import { ui, type UiKey } from './app/uiStrings';
import { params, SIM, SCREENS, LANGS, type BannerKind, type Ctx, type Screen, type Texts } from './app/ctx';
import { Shell, Empty, HttpsNote, FirstLang, TabBar, PageMic } from './app/ui';
import { rt } from './reports/strings';
import { Icon } from './app/icons';
import { backStep, fwdStep, resumeAt } from './app/back';
import { getKV, localDate } from './app/prefs';
import { startSync, joinFromCode, disableSync, syncIssue, type Engine } from './sync';
import { SyncChip, SyncReview, SYNC_TEXT } from './app/SyncPanel';
import { str } from './screens/strings';
import Home from './screens/Home';
import RollCall from './screens/RollCall';
// rarely opened screens load on demand, so the meeting screens start faster
const Reports = lazy(() => import('./screens/Reports'));
const Turn = lazy(() => import('./screens/Turn'));
const SpeechTest = lazy(() => import('./screens/SpeechTest'));
const About = lazy(() => import('./screens/About'));
const Groups = lazy(() => import('./screens/Groups'));
const Setup = lazy(() => import('./screens/Setup'));
const Records = lazy(() => import('./screens/Records'));
const Loan = lazy(() => import('./screens/Loan'));
const Close = lazy(() => import('./screens/Close'));
const Live = lazy(() => import('./screens/Live'));
import { type Auto, newAuto, canAutoStart, newMember, tapped, byHand, autoError } from './app/auto';
import { createEar } from './live/ear';
import { liveMicReturnAction } from './live/return';
import type { Ear, EarState, Heard } from './live/types';
import type { LiveRunner } from './live/run';

const LIVE_LOST: Record<Lang, string> = {
  te: 'వినలేకపోయాను, మళ్లీ చెప్పండి', hi: 'समझ नहीं आया, फिर कहें', en: "Didn't catch that, say it again",
  bn: 'শুনতে পাইনি, আবার বলুন', mr: 'ऐकू आले नाही, पुन्हा सांगा', ta: 'கேட்கவில்லை, மீண்டும் சொல்லுங்கள்',
  kn: 'ಕೇಳಿಸಲಿಲ್ಲ, ಮತ್ತೆ ಹೇಳಿ', od: 'ଶୁଣିପାରିଲି ନାହିଁ, ପୁଣି କୁହନ୍ତୁ', ml: 'കേട്ടില്ല, വീണ്ടും പറയൂ', gu: 'સાંભળ્યું નહીં, ફરી કહો',
};

/** Replay that never takes the app down: if edited data trips it, the screens get an empty book and the chain warning stays. */
function safeReplay(g: Group, log: Entry[]): ReturnType<typeof replay> {
  try { return replay(g, log); } catch { return { members: {}, meetings: [] }; }
}

/** A write that did not reach the phone's storage; the screen has already shown why. */
class SaveError extends Error {}
const MEETING_SCREENS: Screen[] = ['rollcall', 'turn', 'loan', 'close'];
const STEP_LINK = typeof location !== 'undefined' && MEETING_SCREENS.includes(new URLSearchParams(location.search).get('screen') as Screen);
/** pages that keep an ear open, so a page command needs no tap */
const EAR_SCREENS: Screen[] = ['home', 'settings', 'records', 'reports', 'about', 'groups'];
/** a page command the app carries out itself; the loan and close steps belong to the meeting screen */
const pageAct = (a: Intent): a is NavAct => isNav(a) && !(a.action === 'open' && (a.screen === 'loan' || a.screen === 'close'));
const OPEN_MEETING_SCREENS: Screen[] = [...MEETING_SCREENS, 'live'];

export default function App() {
  // crypto.subtle and randomUUID exist only on https or localhost
  const secure = !!(globalThis.crypto?.subtle && globalThis.crypto.randomUUID);
  return secure ? <Main /> : <HttpsNote />;
}

function Main() {
  const [ready, setReady] = useState(false);
  const [group, setGroup] = useState<Group | null>(null);
  // member names are words, never misheard numbers, before any sentence of this group is parsed
  useMemo(() => setMemberNames(group?.members.map((m) => m.name) ?? []), [group]);
  const [log, setLog] = useState<Entry[]>([]);
  const logRef = useRef<Entry[]>([]);
  const [chainOk, setChainOkS] = useState(true);
  // false when the books have start entries without a group fingerprint (older books): opening balances are then not covered
  const [covered, setCovered] = useState(true);
  const setChainOk = setChainOkS;
  const [screen, setScreen] = useState<Screen>('setup');
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const [session, setSessionS] = useState<Session | null>(null);
  // words heard for one member or screen are not left showing on the next
  useEffect(() => clearHeard(), [screen, session?.index]);
  const [settings, setSettings] = useState<Settings>({ synonyms: '' });
  const [mode, setMode] = useState<Mode>('voice');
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
  const liveEar = useRef<Ear | null>(null);
  const liveRunner = useRef<LiveRunner | null>(null);
  const earlyHeard = useRef<Heard[]>([]);
  const [earState, setEarState] = useState<EarState>('off');
  const earLevel = useRef(0);
  const liveLevelSubscribers = useRef(new Set<(value: number) => void>());
  const [liveFixMember, setLiveFixMember] = useState<string | null>(null);
  const [liveNotice, setLiveNotice] = useState<Texts | null>(null);
  const liveNoticeTimer = useRef<number | undefined>(undefined);
  const lastLostAt = useRef(Number.NEGATIVE_INFINITY);
  const lostHandler = useRef<() => void>(() => {});
  const liveReturn = useRef<{ micOpen: boolean; started: boolean } | null>(null);
  const legacyClosePending = useRef(false);
  const returningLive = useRef(false);
  // true while the latest input came from the typed box (or a sample phrase), so new entries are marked via: 'text'
  const viaText = useRef(false);
  // the sentence the AI backup made from the last thing heard; an entry saved from it is marked via: 'ai'
  const aiText = useRef('');
  // what was heard when the AI backup made that sentence, kept on the saved entry
  const aiHeard = useRef('');
  const dueHeard = useRef<string[]>([]);
  // the words already sent to the AI backup for this listen, so its fallback is not sent again
  const aiTried = useRef('');
  // bumped by every listen: an AI answer that comes back after something new was said is dropped
  const listenGen = useRef(0);
  const [thinking, setThinking] = useState(false);
  // an AI answer is on its way: the mic must not open by itself, a new listen would drop that answer
  const aiBusy = useRef(false);
  const navRef = useRef<(act: NavAct) => void>(() => {});
  const subBack = useRef<(() => boolean) | null>(null);
  const [wantTab, setWantTab] = useState<{ tab: TabName; n: number } | null>(null);
  const [navNote, setNavNote] = useState<Texts | null>(null);
  const typing = useRef(false);
  const queue = useRef(Promise.resolve<unknown>(null));
  const starting = useRef(false); // a double tap or a spoken "start" during a tap must not open two meetings
  const wake = useRef<any>(null);
  const getLiveEar = () => {
    if (!liveEar.current) liveEar.current = createEar({
      onHeard: (heard) => {
        if (liveRunner.current) liveRunner.current.enqueue(heard);
        else earlyHeard.current.push(heard);
      },
      onState: (state) => setEarState(state),
      onLevel: (level) => { earLevel.current = level; liveLevelSubscribers.current.forEach((subscriber) => subscriber(level)); },
      onLost: () => lostHandler.current(),
      onBargeIn: () => {
        window.speechSynthesis?.cancel();
        liveEar.current?.speaking(null);
      },
    });
    return liveEar.current;
  };
  const bindLiveRunner = (runner: LiveRunner | null) => {
    liveRunner.current = runner;
    if (runner) for (const heard of earlyHeard.current.splice(0)) runner.enqueue(heard);
  };
  const subscribeLiveLevel = useCallback((subscriber: (value: number) => void) => {
    liveLevelSubscribers.current.add(subscriber);
    subscriber(earLevel.current);
    return () => { liveLevelSubscribers.current.delete(subscriber); };
  }, []);
  // set while the sample meeting is on screen: speech output stays silent
  const demoRef = useRef<{ stopped: boolean; owner: string } | null>(null);
  // the last thing the phone said, so "slower" can say it again at the new speed
  const lastSaid = useRef<Texts | Texts[] | null>(null);
  const syncRef = useRef<Engine | null>(null);
  const [demo, setDemo] = useState<'off' | 'playing' | 'done'>('off');
  // ?play&tour: a coach line on the demo bar says what to watch at each part of the sample meeting
  const tourOn = params.has('tour');
  const [tourAt, setTourAt] = useState<{ key: UiKey | ''; n: number }>({ key: '', n: 0 });
  const [caption, setCaption] = useState('');
  // English under what the phone says, for a helper who does not read Telugu or Hindi; kept on this phone
  const [captions, setCaptionsS] = useState(() => { try { return localStorage.getItem('sb-captions') === '1'; } catch { return false; } });
  const setCaptions = (v: boolean) => { setCaptionsS(v); try { localStorage.setItem('sb-captions', v ? '1' : '0'); } catch { /* private window */ } };
  const [said, setSaid] = useState('');
  // only keep the English line while captions show, so speaking costs no extra render otherwise
  const capOn = useRef(false);
  // voice to use when the phone has none for the group's language (chosen on the banner, kept on the phone)
  const [voiceFb, setVoiceFb] = useState<Lang | null>(null);

  // hands-free: off is set by keypad, typed box or silence; silent counts empty auto listens in a row; live is an auto listen in progress
  const auto = useRef<Auto>(newAuto());
  const autoRef = useRef<() => void>(() => {});
  const setHands = (v: boolean) => { setHandsS(v); putKV('handsfree', v); if (v) tapped(auto.current); else stopLive(); };
  const [paused, setPaused] = useState(false);
  const pauseMic = () => { byHand(auto.current); speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); setSending(false); setPaused(true); };
  const stopMic = () => { if (speechIn.listening) { speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); } };
  const stopLive = () => { if (auto.current.live) { speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); } };
  // the mode shown is the mode used: keypad closes the mic and hands-free, voice opens hands-free again
  const changeMode = (m: Mode) => { setMode(m); if (m === 'keypad') { byHand(auto.current); stopMic(); } else tapped(auto.current); };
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

  // ?lang= sets the language for this visit until a language is picked on the screen
  const [uiLang, setUiLang] = useState<Lang | null>(LANGS.find((l) => l === params.get('lang')) ?? null);
  const lang: Lang = uiLang ?? group?.lang ?? 'te';
  const ears = useOfflineEars(lang);
  // offline with the voice pack: load its model now, so the first answer is not slow
  // the open mic hears names far better when the recogniser knows them before the first sentence
  useEffect(() => { if (group) setKeyterms(meetingKeyterms(group.members, lang)); }, [group, lang]);
  useEffect(() => { if (!online && ears === 'pack') void import('./voicepack/listen').then((m) => m.warmPack(lang)); }, [online, ears, lang]);
  capOn.current = captions && lang !== 'en';
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const [recSel, setRecSel] = useState<string | null>(null);
  const [firstLang, setFirstLang] = useState(false);
  const addBanner = (b: BannerKind) => setBanners((x) => (x.includes(b) ? x : [...x, b]));

  useEffect(() => {
    (async () => {
      // #join=<code> opens the books another device shares. A fragment never reaches the server;
      // old ?join= links still work. Both leave the address bar before any network call.
      const fragment = new URLSearchParams(location.hash.slice(1));
      const jc = fragment.get('join') ?? params.get('join');
      if (jc) {
        params.delete('join');
        fragment.delete('join');
        history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params.toString() : '') + (fragment.toString() ? '#' + fragment.toString() : ''));
        const cur = await loadAll();
        const jl = (['te', 'hi', 'en'].includes(params.get('lang') ?? '') ? params.get('lang') : cur.group?.lang ?? 'te') as Lang;
        if (!cur.group || cur.group.sample || !cur.log.length || confirm(SYNC_TEXT.joinAsk[jl])) {
          const code = prompt(SYNC_TEXT.codeAsk[jl]);
          if (code !== null && !(await joinFromCode(jc, jl, code, cur))) alert(SYNC_TEXT[syncIssue()][jl]);
        }
      }
      await restoreSampleBooks(sampleGroup()); // a sample meeting that was cut short by a reload
      const wanted = params.get('screen') ?? (params.has('speechtest') ? 'speechtest' : null);
      const scr = SCREENS.find((s) => s === wanted) ?? null;
      let d = await loadAll();
      // Screen links may seed an empty sample group. Preserve any entries already on this device.
      if (scr && !['speechtest', 'setup', 'about'].includes(scr) && !d.log.length && (!d.group || d.group.sample)) {
        await seedDemo(scr);
        d = await loadAll();
      }
      // first visit: start with the sample group so the voice flow works at once
      // in the browser's language when it is English or Hindi; otherwise the three names are said and one is picked
      if (!d.group && scr !== 'setup') {
        const bl = browserLang(navigator.languages?.length ? navigator.languages : [navigator.language]);
        await replaceAll({ ...sampleGroup(), lang: bl ?? 'te' }, []); d = await loadAll();
        if (!bl && !params.has('lang') && !params.has('play')) setFirstLang(true);
      }
      const fb = (await getKV<Lang>('voiceFb')) ?? null; // before the group, so the no-voice banner is not shown for a saved choice
      setVoiceFb(fb);
      if (d.group && !d.group.sample) rememberSlot(currentSlot(), d.group.name);
      setGroup(d.group ?? null);
      logRef.current = d.log; setLog(d.log);
      setSettings(d.settings);
      setEasyS(!!(await getKV<boolean>('easy')));
      setHandsS((await getKV<boolean>('handsfree')) !== false);
      setExtraSynonyms(parseSynonymLines(d.settings.synonyms));
      await checkBooks(d.group, d.log);
      const { meetings, members: ms } = d.group ? safeReplay(d.group, d.log) : { meetings: [], members: {} };
      const open = meetings.find((m) => !m.locked);
      // the place in an open meeting comes from the books, so a reload or a reopen lands on the same name
      const at = d.group && open ? resumeAt(d.group, open, d.session, ms) : null;
      // a reload keeps the history entry: a records or reports screen that was open comes back too
      const was = history.state?.sb === 'top' ? SCREENS.find((s) => s === history.state.screen && ['records', 'reports', 'about', 'groups', 'settings'].includes(s)) : undefined;
      if (scr && (open ? true : !OPEN_MEETING_SCREENS.includes(scr))) setScreen(scr);
      else if (!d.group) setScreen('setup');
      else if (open) setScreen('live');
      else if (was) setScreen(was);
      else setScreen('home');
      setSessionS(at?.session ?? null);
      if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) && !SIM) { setMode('keypad'); addBanner('unsupported'); }
      if (params.has('added')) { addBanner('groupAdded'); params.delete('added'); history.replaceState(history.state, '', location.pathname + location.hash); }
      const err = params.get('error');
      if (err === 'network') speechIn.forcedError = 'network';
      if (err === 'mic') speechIn.forcedError = 'not-allowed';
      setReady(true);
    })();
  }, []);
  // the turn screen is a separate file; fetch it once Home is up so the first turn opens at once
  useEffect(() => { if (ready) void import('./screens/Turn').catch(() => {}); }, [ready]);
  useEffect(() => {
    if (!ready || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const register = () => { void navigator.serviceWorker.register('/sw.js').catch(() => {}); };
    if (typeof window.requestIdleCallback === 'function') {
      const task = window.requestIdleCallback(register, { timeout: 1000 });
      return () => window.cancelIdleCallback(task);
    }
    const task = window.setTimeout(register, 0);
    return () => window.clearTimeout(task);
  }, [ready]);

  const shown = useMemo(() => dropDiscarded(log), [log]);
  const { members, meetings } = useMemo(() => (group ? safeReplay(group, shown) : { members: {}, meetings: [] as MeetingView[] }), [group, shown]);
  const meeting = meetings.find((m) => !m.locked);

  const speakT = useCallback((x: Texts | Texts[], onStart?: () => void, onEnd?: () => void) => {
    if (demoRef.current) { onEnd?.(); return; }
    const closeLegacyAfterEnd = legacyClosePending.current;
    if (closeLegacyAfterEnd) legacyClosePending.current = false;
    lastSaid.current = x;
    if (capOn.current) setSaid(Array.isArray(x) ? x.map((t) => t.en).join(' ') : x.en);
    // the mic never stays open while the phone speaks
    const live = screenRef.current === 'live';
    if (!live && speechIn.listening) { speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); }
    const spokenText = Array.isArray(x) ? x.map((line) => line[lang] ?? line.en).join(' ') : x[lang] ?? x.en;
    const start = () => { if (live) liveEar.current?.speaking(spokenText); onStart?.(); };
    // Outside Live a short pause keeps the phone's own line out of the next one-shot take.
    const end = () => {
      if (live) liveEar.current?.speaking(null); else setTimeout(() => autoRef.current(), 300);
      onEnd?.();
      if (closeLegacyAfterEnd) { getLiveEar().stop(); closeLiveAfterLine(); }
    };
    const used = speak(x, lang, hasVoice(lang) ? undefined : voiceFb ?? undefined, start, end);
    if (!used && !voiceFb && voiceState(lang) === 'no') addBanner('novoice');
  }, [lang, voiceFb]);

  const speakLive = (x: Texts, onEnd?: () => void) => speakT(x, undefined, onEnd);
  lostHandler.current = () => {
    const now = performance.now();
    if (now - lastLostAt.current < 8000) return;
    lastLostAt.current = now;
    const line = Object.fromEntries(LANGS.map((l) => [l, LIVE_LOST[l]])) as Texts;
    setLiveNotice(line);
    window.clearTimeout(liveNoticeTimer.current);
    liveNoticeTimer.current = window.setTimeout(() => setLiveNotice(null), 5000);
    speakT(line);
  };
  useEffect(() => () => window.clearTimeout(liveNoticeTimer.current), []);

  const chooseVoice = (l: Lang) => { setVoiceFb(l); putKV('voiceFb', l); setBanners((x) => x.filter((b) => b !== 'novoice')); };

  const sampleOwner = demoRef.current?.owner;
  const finishSample = (owner: string) => {
    if (demoRef.current?.owner !== owner) return;
    demoRef.current.stopped = true; demoRef.current = null;
    setDemo('off'); setCaption(''); setScreen('home');
  };
  const append: Ctx['append'] = (entry, next, still) => {
    const b0 = entry.type === 'turn' && entry.chosenText === 'all as due' && dueHeard.current.length
      ? { ...entry, alternatives: dueHeard.current, chosenText: dueHeard.current[0] } : entry;
    const viaAi = !!aiText.current && b0.mode !== 'keypad' && b0.alternatives[0] === aiText.current;
    const b = viaAi ? { ...b0, values: { ...b0.values, via: 'ai', heard: aiHeard.current } } : viaText.current && b0.mode !== 'keypad' ? { ...b0, values: { ...b0.values, via: 'text' } } : b0;
    const pendingReturn = liveReturn.current;
    if (pendingReturn && pendingReturn.micOpen && !pendingReturn.started && screenRef.current !== 'live') {
      pendingReturn.started = true;
      void getLiveEar().start(lang).then(setEarState).catch(() => setEarState('denied'));
    }
    const p = queue.current.then(async () => {
      const before = logRef.current;
      if (still && !still(before)) throw new SaveError('stale');
      const e = await seal(before, { ...b, id: crypto.randomUUID(), time: new Date().toISOString() });
      logRef.current = [...before, e];
      setLog(logRef.current);
      try {
        const scope = { group: group!, sampleOwner };
        if (next === undefined) await appendLog(e, scope); else await appendEntryWithSession(e, next, scope);
        setBanners((x) => x.filter((k) => k !== 'saveFail' && k !== 'booksChanged'));
        syncRef.current?.nudge();
        // a new meeting carries the group fingerprint, so the opening balances are covered from here on
        if (e.type === 'start' && typeof e.values.groupHash === 'string') setCovered(true);
        if (next !== undefined) { newMember(auto.current); setSessionS(next); }
        if (e.type === 'close' && liveReturn.current && screenRef.current !== 'live') legacyClosePending.current = true;
        if (liveReturn.current && screenRef.current !== 'live') returnToLive();
      } catch (err) {
        if (liveReturn.current?.started) { getLiveEar().stop(); liveReturn.current.started = false; }
        // nothing was saved: take the entry back out, show why, and show what the phone really holds
        logRef.current = before; setLog(before);
        if (err instanceof BooksChangedError && sampleOwner) finishSample(sampleOwner);
        // another tab or a synced phone moved the books on: say that, not a disk failure
        else if (err instanceof BooksChangedError) { addBanner('booksChanged'); if (screenRef.current !== 'live') speakT({ te: ui('booksChanged', 'te'), hi: ui('booksChanged', 'hi'), en: ui('booksChanged', 'en') }); }
        else if (err instanceof StorageFullError) { addBanner('storage'); if (screenRef.current !== 'live') speakT(say.exportNow()); }
        else { addBanner('saveFail'); if (screenRef.current !== 'live') speakT({ te: str('saveFail', 'te'), hi: str('saveFail', 'hi'), en: str('saveFail', 'en') }); }
        await loadBooks().catch(() => {});
        throw new SaveError('not saved');
      }
      return e;
    });
    queue.current = p.catch(() => {
      if (liveReturn.current?.started) { getLiveEar().stop(); liveReturn.current.started = false; }
      return null;
    });
    return p;
  };

  const onSpeechError = (e: SpeechError, onFail?: () => void) => {
    if (e === 'network') { setMode('keypad'); addBanner('network'); speakT(say.noSignal()); }
    else if (e === 'not-allowed') { setMode('keypad'); addBanner('mic'); speakT(say.keypad()); }
    else if (e === 'unsupported') { setMode('keypad'); addBanner('unsupported'); }
    else { setMissed(true); speakT(say.retry(takeRef.current)); onFail?.(); }
  };

  const listen: Ctx['listen'] = (onResult, onFail) => {
    if (screenRef.current === 'live') return;
    const a = auto.current;
    const isAuto = a.next; a.next = false;
    if (!typing.current) viaText.current = false;
    if (!isAuto) tapped(a);
    // with no network the mic works only when the phone can hear on its own; otherwise straight to the keypad
    if (!SIM && !navigator.onLine && !demoRef.current && !typing.current && !offlineEars(lang)) { onSpeechError('network'); return; }
    setInterim(''); setSending(false); setMissed(false); setPaused(false);
    takeRef.current = 'ok'; setTake('ok');
    const t0 = performance.now();
    let done = false;
    const names = group?.members.map((m) => m.name) ?? [];
    if (group) setKeyterms(meetingKeyterms(group.members, lang));
    aiTried.current = ''; listenGen.current++; aiBusy.current = false; setThinking(false);
    const reopen = () => { if (EAR_SCREENS.includes(screenRef.current)) setTimeout(() => autoRef.current(), 400); };
    const finish = (alts: string[]) => {
      if (done) return;
      done = true; a.silent = 0; setSending(false);
      if (alts.includes('all as due')) dueHeard.current = [];
      const on = screenRef.current;
      // a page command is the same on every page: "go to settings", "venakki vellu", "resume meeting"
      const said = demoRef.current || (typeof alts[0] !== 'string') ? null : navAsk(alts[0], on);
      const leave = said?.action === 'back' || (said?.action === 'open' && said.screen === 'home');
      if (on === 'setup') { if (leave && group) { setScreen('home'); return; } }
      // on the single-step meeting screens "back" is the member before, and "start" is not a page
      else if (said && (!MEETING_SCREENS.includes(on) || said.action === 'open')) { navRef.current(said); reopen(); return; }
      // words heard with no tap away from Home may only change the page, so talk in the room never reads a balance out
      if (isAuto && EAR_SCREENS.includes(on) && on !== 'home') {
        if (!pageWords(alts[0] ?? '') || !pageAsk(alts[0])) reopen();
        return;
      }
      // "nemmadiga" / "dheere bolo": slow the voice and say the last line again; "emi cheppali" / "madad": say what works here
      const va = screenRef.current !== 'setup' ? voiceAsk(alts[0] ?? '') : null;
      if (va === 'slower') { slowDown(); speakT(lastSaid.current ?? helpSay(screenRef.current)); return; }
      if (va === 'help') { speakT(helpSay(screenRef.current)); return; }
      // "change language to Hindi" during the meeting: the same switch as the language button, then what works here, in the new language
      const asked = MEETING_SCREENS.includes(screenRef.current) && demoRef.current == null ? langAsk(alts[0] ?? '') as Lang | null : null;
      if (asked && LANGS.includes(asked)) {
        void changeLang(asked).then(() => { if (!demoRef.current) speak(helpSay(screenRef.current), asked, hasVoice(asked) ? undefined : voiceFb ?? undefined, undefined, () => { setTimeout(() => autoRef.current(), 300); }); });
        return;
      }
      // "go back", "venakki", "vapas jao" on the loan or close step: the same as the Back button
      if ((screenRef.current === 'loan' || screenRef.current === 'close') && demoRef.current == null && backAsk(alts[0] ?? '') === 'back') { speakT(helpSay(backRef.current())); return; }
      // a loan asked for someone by name during the turns opens the loan screen for her; the turn waits
      if (screenRef.current === 'turn' && meeting && group) {
        const queue = group.members.filter((m) => meeting.attendance[m.id] === 'present');
        const curM = queue[session?.step === 'turns' ? session.index : 0], cur = curM?.name;
        const asked = alts.find((x) => loanFor(x, queue.map((m) => m.name), cur));
        if (asked) { openLoan(asked); return; }
        // "naaku padi vela appu kavali": no name, so the loan is for the member whose turn is open
        const own = curM && alts.find(isLoanRequest);
        if (own) { openLoan(own, curM.id); return; }
      }
      const loan = screenRef.current === 'turn' && alts.find(isLoanRequest);
      const ms = performance.now() - t0;
      // a sentence that names a page in other words: the AI says which page; anything else goes on to the screen
      if (EAR_SCREENS.includes(on) && !demoRef.current && pageWords(alts[0] ?? '') && pageAsk(alts[0], () => onResult(alts, ms))) return;
      onResult(loan ? [loan] : alts, ms);
      // these pages listen again after every phrase; if the phone is speaking, the mic re-opens when the voice ends
      reopen();
    };
    a.live = isAuto;
    const l: Listener = {
      onResult: finish,
      onError: (e) => {
        setSending(false);
        // nothing said on an auto listen: try once more, then leave the tap button; a refused start goes quiet
        // on home, silence just means nobody spoke yet: keep listening
        if (isAuto && EAR_SCREENS.includes(screenRef.current) && e === 'no-speech') { a.silent = 0; setTimeout(() => autoRef.current(), 300); return; }
        if (isAuto) {
          const act = autoError(a, e);
          if (act === 'retry') setTimeout(() => autoRef.current(), 300);
          if (act !== 'report') return;
        }
        onSpeechError(e, onFail);
      },
      onEnd: () => { a.live = false; setListening(false); setInterim(''); setSending(false); },
      onSending: () => setSending(true),
      // the indicator shows only once audio is really being captured
      onOpen: () => setListening(true),
      onQuiet: (lv) => { takeRef.current = lv; setTake(lv); },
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
    // the pages outside the meeting keep an ear open too, so "start meeting" or "go back" works without a tap
    const homeEar = EAR_SCREENS.includes(screen) && !!group;
    if (aiBusy.current) return;
    if (!hands || !canAutoStart(a) || SIM || demoRef.current || mode === 'keypad' || !(homeEar || (AUTO_SCREENS.includes(screen) && meeting))) return;
    if (banners.some((b) => b === 'network' || b === 'mic' || b === 'unsupported')) return;
    if (speechIn.listening || !speechIdle() || !talkRef.current) return;
    a.next = true;
    talkRef.current();
    a.next = false;
  };
  autoRef.current = autoListen;
  const stopAuto = (manual?: boolean) => { if (manual) byHand(auto.current); else auto.current.off = true; stopLive(); };
  // leaving the meeting screens closes an auto listen
  useEffect(() => { if (EAR_SCREENS.includes(screen)) stopMic(); else if (!AUTO_SCREENS.includes(screen)) stopLive(); }, [screen]);
  useEffect(() => { setWantTab((w) => (w && pageOfTab(w.tab) !== screen ? null : w)); }, [screen]);
  useEffect(() => {
    if (!navNote) return;
    const id = setTimeout(() => setNavNote(null), 4000);
    return () => clearTimeout(id);
  }, [navNote]);
  useEffect(() => {
    if (!EAR_SCREENS.includes(screen)) return;
    const id = setTimeout(() => autoRef.current(), 600);
    return () => clearTimeout(id);
  }, [screen, group?.name]);
  // a failed write belongs to the screen it happened on; the Close screen lists any member still missing
  useEffect(() => { setBanners((x) => x.filter((b) => b !== 'saveFail' && b !== 'booksChanged')); }, [screen]);
  const dismissBanner = (b: BannerKind) => setBanners((x) => x.filter((k) => k !== b));

  const setSession = (s: Session | null) => { newMember(auto.current); setSessionS(s); s ? putKV('session', s) : delKV('session'); };

  function closeLiveAfterLine() {
    setSession(null);
    wake.current?.release?.();
    wake.current = null;
  }

  function returnToLive() {
    const returning = liveReturn.current;
    if (!returning) return;
    liveReturn.current = null;
    returningLive.current = true;
    window.setTimeout(() => { returningLive.current = false; }, 0);
    setLiveFixMember(null);
    setSession(null);
    const ear = getLiveEar();
    const micAction = liveMicReturnAction(returning.micOpen, returning.started);
    if (micAction === 'start') void ear.start(lang).then(setEarState).catch(() => setEarState('denied'));
    else if (micAction === 'stop') ear.stop();
    screenRef.current = 'live';
    setScreen('live'); setPbStart(null); setRecSel(null); setSaid('');
  }

  const [loanFrom, setLoanFrom] = useState<Ctx['loanFrom']>(null);
  const go = (to: Screen) => {
    // one meeting screen for everyone; the single-step screens open only from a ?screen= link
    const s: Screen = MEETING_SCREENS.includes(to) && !STEP_LINK ? 'live' : to;
    if (returningLive.current && s !== 'live') return;
    screenRef.current = s;
    setScreen(s); setPbStart(null); setRecSel(null); setSaid('');
    if (s !== 'turn') setLiveFixMember(null);
    if (s === 'live' && speechIn.listening) { speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); }
    if (s !== 'loan') setLoanFrom(null);
  };
  useEffect(() => {
    if (!ready) return;
    if ((screen === 'rollcall' || screen === 'live') && 'wakeLock' in navigator && !wake.current) {
      (navigator as any).wakeLock.request('screen').then((w: any) => (wake.current = w)).catch(() => {});
    }
    if (screen === 'records' || screen === 'home') { wake.current?.release?.(); wake.current = null; }
  }, [ready, screen]);

  // the phone's Back button moves inside the app: while away from Home one history entry sits above the page,
  // and Back takes it off, does the in-app back step and puts it back; at Home Back leaves as on any site
  const trail = useRef<Screen[]>([]);
  const lastScreen = useRef<Screen | null>(null);
  const backing = useRef(false);
  const backRef = useRef<() => Screen>(() => 'home');
  useEffect(() => {
    if (!ready) return;
    const prev = lastScreen.current;
    if (prev && prev !== screen && !backing.current) trail.current = [...trail.current, prev].slice(-10);
    backing.current = false;
    lastScreen.current = screen;
    const top = history.state?.sb === 'top';
    if (screen === 'home' && !top) return;
    const st = { ...(history.state ?? {}), sb: 'top', screen };
    if (top) history.replaceState(st, ''); else history.pushState(st, '');
  }, [ready, screen]);
  useEffect(() => {
    if (!ready) return;
    const pop = () => {
      if (history.state?.sb === 'top') return;
      const guard = () => history.pushState({ ...(history.state ?? {}), sb: 'top', screen: screenRef.current }, '');
      if (demoRef.current) { guard(); return; }
      if (screenRef.current === 'home') return;
      if (screenRef.current === 'setup') { setScreen('home'); return; }
      if (backRef.current() !== 'home') guard();
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [ready]);

  const openLoan = (text: string, who?: string) => {
    stopAuto(); window.speechSynthesis?.cancel();
    const from = screenRef.current;
    go('loan');
    setLoanFrom({ text, from, back: from === 'turn' ? session : null, who });
  };
  const loanBack = () => {
    const b = loanFrom;
    if (b?.from === 'turn' && b.back) { setSession(b.back); go('turn'); } else go('home');
  };

  const openPassbook = (id: string | null) => { setPbStart({ id }); setScreen('records'); };
  const openRecords = (id: string) => { setRecSel(id); setScreen('records'); };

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
    if (screenRef.current === 'live') { getLiveEar().type(text); return; }
    // typed text needs no mic and no network: it reaches the screen's handler even when speech is blocked or offline
    typing.current = true;
    const forced = speechIn.forcedError; speechIn.forcedError = null;
    if (!speechIn.listening) { setSimulated(true); talkRef.current?.(); setSimulated(SIM); }
    speechIn.forcedError = forced;
    typing.current = false;
    viaText.current = true;
    if (!demoRef.current) byHand(auto.current); // typing takes over from hands-free
    setTimeout(() => speechIn.simulate(text), 0);
  };

  // a sentence a screen could not read goes to the AI backup once, with what is on screen; its answer
  // comes back through the same screen handler, so the read-back and the yes step still decide
  const rescue: Ctx['rescue'] = (alts, c, again) => {
    if (c.mode === 'turn' && c.stage !== 'confirm' && alts.length > 0 && alts.every((a) => hasCmd(a, 'all'))) {
      dueHeard.current = alts;
      again(['all as due']);
      return true;
    }
    const heard = alts[0] ?? '';
    if (demoRef.current || !group || !sarvamUp('parse') || !heard.trim() || heard === aiText.current || heard === aiTried.current) return false;
    aiTried.current = heard;
    const gen = listenGen.current, scr = screen;
    setThinking(true);
    aiRescue(alts, lang, group.members.map((m) => m.name), c).then((s) => {
      if (gen !== listenGen.current || demoRef.current) return;
      setThinking(false);
      if (screenRef.current !== scr) return;
      if (s) { aiText.current = s; aiHeard.current = heard; again([s]); } else again(alts);
    });
    return true;
  };
  // a sentence nothing else could read: the server names one action; the screen still reads it back for a yes
  const pageAsk = (text: string, other?: (a: Intent) => void): boolean => {
    if (demoRef.current || !group || !sarvamUp('parse') || !text.trim()) return false;
    const gen = listenGen.current, scr = screenRef.current;
    setThinking(true); aiBusy.current = true;
    void askIntent(text, { screen: scr, members: group.members.map((m) => m.name), lang }).then((a) => {
      if (gen !== listenGen.current) return;
      aiBusy.current = false; setThinking(false);
      if (screenRef.current !== scr || demoRef.current) return;
      if (pageAct(a)) navRef.current(a); else other?.(a);
      setTimeout(() => autoRef.current(), 400);
    });
    return true;
  };
  // pages with no voice questions of their own: a page command, or a question about the group
  const pageListen = () => listen((alts) => {
    const unclear = (a?: Intent) => speakT(a?.action === 'ask' && group ? answerAsk(a.kind, group, logRef.current, meeting?.id, a.member) : intentHint(a?.action === 'none' ? a.reason : 'unclear'));
    if (!pageAsk(alts[0] ?? '', unclear)) unclear();
  });
  const understand: Ctx['understand'] = (heard, c, done) => {
    if (demoRef.current || !group || !sarvamUp('parse') || !heard.trim() || heard === aiText.current) return false;
    const gen = listenGen.current, scr = screen;
    setThinking(true); aiBusy.current = true;
    askIntent(heard, { ...c, members: group.members.map((m) => m.name), lang }).then((a) => {
      if (gen !== listenGen.current) return;
      aiBusy.current = false; setThinking(false);
      if (demoRef.current || screenRef.current !== scr) return;
      setTimeout(() => autoRef.current(), 400);
      if (pageAct(a)) { navRef.current(a); return; }
      const s = intentSentence(a, c.stage);
      if (s) { aiText.current = s; aiHeard.current = heard; }
      done(a, s);
    });
    return true;
  };
  const fromAi = (alts: string[]) => !!aiText.current && alts[0] === aiText.current;
  const heardOf = (text: string) => text === 'all as due' && dueHeard.current.length ? dueHeard.current[0]
    : aiText.current && text === aiText.current && aiHeard.current ? aiHeard.current : text;

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const checkBooks = async (g: Group | undefined, l: Entry[]) => {
    const r = g ? await verifyBooks(g, l) : null;
    setChainOkS(r ? r.ok : true); setCovered(r ? r.groupCovered : true);
  };
  const loadBooks = async () => {
    const d = await loadAll();
    setGroup(d.group ?? null); logRef.current = d.log; setLog(d.log);
    const books = d.group ? safeReplay(d.group, d.log) : undefined;
    const open = books?.meetings.find((m) => !m.locked);
    setSessionS(d.group && open ? resumeAt(d.group, open, d.session, books!.members).session : null);
    if (!open) setScreen((s) => (MEETING_SCREENS.includes(s) ? 'home' : s));
    await checkBooks(d.group, d.log);
  };
  // another tab saved something: take its books so this tab does not write on old ones
  useEffect(() => {
    if (!ready) return;
    const reload = () => { queue.current.then(async () => {
      const run = demoRef.current;
      if (run && (await getKV<{ owner?: string }>('demoBackup'))?.owner !== run.owner) finishSample(run.owner);
      if (!demoRef.current) await loadBooks();
    }).catch(() => {}); };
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
    const run = { stopped: false, owner: crypto.randomUUID() };
    try {
      if (!(await beginSampleBooks({ ...sampleGroup(), lang }, run.owner))) { alert(str('sampleInUse', lang)); return; }
    } catch (err) { addBanner(err instanceof StorageFullError ? 'storage' : 'saveFail'); return; }
    demoRef.current = run;
    window.speechSynthesis?.cancel();
    await loadBooks();
    setMode('voice'); setBanners((x) => x.filter((b) => b !== 'network')); setScreen('home'); setDemo('playing'); setTourAt({ key: '', n: 0 });
    await sleep(1200);
    for (const st of playScript(lang)) {
      if (run.stopped) return;
      if ((await getKV<{ owner?: string }>('demoBackup'))?.owner !== run.owner) { finishSample(run.owner); await loadBooks(); return; }
      setCaption(st.say);
      if (screenRef.current === 'live') getLiveEar().type(st.say); else runSim(st.say);
      // the tour leaves each coach line up a little longer so it can be read
      if (st.tour && tourOn) setTourAt((x) => ({ key: st.tour!, n: x.n + 1 }));
      await sleep(st.wait + (st.tour && tourOn ? 1500 : 0));
    }
    if (!run.stopped) { setCaption(''); setDemo('done'); if (tourOn) setTourAt((x) => ({ key: 'tourDone', n: x.n })); }
  };
  const stopDemo = async () => {
    if (!demoRef.current) return;
    const run = demoRef.current; run.stopped = true;
    await queue.current; await sleep(150); await queue.current; // let a half-written entry land before the books are swapped back
    await restoreSampleBooks(sampleGroup(), run.owner);
    await loadBooks();
    finishSample(run.owner);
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

  // member= and say= apply to the first screen only; later screens and Next taps must not see them again
  useEffect(() => { if (ready) { params.delete('member'); params.delete('say'); } }, [ready]);

  if (!ready) return <div className="app" />;

  if (!group || screen === 'setup') {
    return <Shell onVoice={chooseVoice} onDismiss={dismissBanner} banners={banners} lang={lang} chainOk={chainOk} mode={mode} setMode={changeMode} simText={simText} setSimText={setSimText} runSim={runSim} offline={!online} screen="setup">
      <Suspense fallback={null}><Setup lang={lang} dock={{ listening, talkRef, interim, mode, stopMic, runSim }} listen={(r, f) => listen(r, f)}
        canCancel={!!group} onCancel={() => setScreen('home')}
        onDone={async (g) => {
          // a real group already here keeps its books: the new one gets its own, and the page reopens on it
          if (group && !group.sample) {
            rememberSlot(currentSlot(), group.name);
            try { await addSeededSlot(g.name, g); } catch { addBanner('saveFail'); return; }
            location.replace(location.pathname + '?added=1');
            return;
          }
          try { await replaceAll(g, []); } catch { addBanner('saveFail'); return; }
          await disableSync(); // a new group is not the one the other device shares
          setGroup(g); logRef.current = []; setLog([]); setSessionS(null); setChainOk(true); setScreen('home');
        }} /></Suspense>
    </Shell>;
  }

  // the group's language, from Home or from a meeting step: screen words, read-back voice and the recogniser all follow it,
  // and the step and the member on screen stay; the group fingerprint leaves the language out, so the books stay sealed
  const changeLang = async (l: Lang) => {
    if (l === lang) return;
    stopMic(); window.speechSynthesis?.cancel();
    if (params.has('lang')) { params.delete('lang'); history.replaceState(history.state, '', location.pathname + (params.toString() ? '?' + params.toString() : '')); }
    const g = { ...group, lang: l };
    setUiLang(null); setGroup(g);
    const p = queue.current.then(() => putKV('group', g));
    queue.current = p.catch(() => null);
    await p.catch(() => addBanner('saveFail'));
  };
  const ctx: Ctx = { nav: (a) => navRef.current(a), micAuto: () => auto.current.live, subBack, wantTab, lang, group, log: shown, mode, meeting, members, setMode, go, append, listen, listening, sending, missed, talkRef, speakT, session, setSession, interim, take: () => takeRef.current, easy, setEasy, hands, setHands, autoListen, stopAuto, stopMic, pauseMic, paused, openPassbook, pbStart, openRecords, recSel, runSim, rescue, understand, fromAi, heardOf, typed: () => viaText.current, back: () => { backRef.current(); }, openLoan, loanFrom, loanBack, caption: captions && lang !== 'en' ? said : '' };

  const demoBar = demo !== 'off' && (
    <button className={'demobar' + (demo === 'done' ? ' done' : '')} onClick={stopDemo}>
      <Icon name={demo === 'playing' ? 'play' : 'check'} size={16} /> {demo === 'playing' ? str('demoBar', lang) : str('demoDone', lang)}
      {demo === 'playing' && caption && <small><Icon name="mic" size={14} /> {caption}</small>}
      {tourOn && tourAt.key && <span className="tourline" role="status"><b>{ui('tourStep', lang, { n: tourAt.n, of: TOUR_STEPS })}</b> {ui(tourAt.key, lang)}</span>}
    </button>
  );

  // back on a meeting step: the previous member or step; saved entries are not touched
  const onBack = liveReturn.current && screen !== 'live' ? () => { returnToLive(); return 'live' as Screen; } : screen === 'loan' && loanFrom ? () => { loanBack(); return loanFrom.from; } : meeting && MEETING_SCREENS.includes(screen) ? () => {
    const b = backStep(screen, session, meeting.id, group.members.filter((m) => meeting.attendance[m.id] === 'present').length);
    if (b.session !== session) setSession(b.session);
    go(b.screen);
    return b.screen;
  } : undefined;
  // phone Back: the meeting step back, else the screen this one was opened from
  backRef.current = () => {
    if (onBack) return onBack();
    const ok = (s: Screen) => s !== screen && s !== 'setup' && (!MEETING_SCREENS.includes(s) || !!meeting);
    let to: Screen = 'home';
    while (trail.current.length) { const s = trail.current.pop()!; if (ok(s)) { to = s; break; } }
    backing.current = true;
    go(to);
    return to;
  };
  // next on a meeting step: the next member, saved or not, or the next step once the roll call is done
  const present = meeting ? group.members.filter((m) => meeting.attendance[m.id] === 'present').length : 0;
  const rollDone = !!meeting && group.members.length > 0 && activeMembers(group, members).every((m) => meeting.attendance[m.id]);
  const fwd = meeting && MEETING_SCREENS.includes(screen) && !loanFrom ? fwdStep(screen, session, meeting.id, present, rollDone) : null;
  const onFwd = fwd ? () => { setSession(fwd.session); go(fwd.screen); } : undefined;
  const STEP_OF: Partial<Record<Screen, Session['step']>> = { rollcall: 'rollcall', turn: 'turns', loan: 'loans', close: 'close' };
  // the loan step tapped in the middle of the turns is a loan for someone now; the turns wait for it
  const onJump = meeting ? (s: Screen) => { if (s === 'loan' && screen === 'turn') { openLoan(''); return; } setSession({ meetingId: meeting.id, step: STEP_OF[s]!, index: 0 }); go(s); } : undefined;

  // close from the home page: the same close entry the meeting screen writes
  const endMeeting = async () => {
    if (!meeting) return;
    await ctx.append({ meetingId: meeting.id, type: 'close', member: null, values: { totals: meeting.totals, absentUnpaid: absentUnpaid(meeting) }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null }, null);
  };
  // close without saving: the books go back to how they were before this meeting
  const discardMeeting = async () => {
    if (!meeting || !group) return;
    // an added entry, not a deletion: sync only accepts books that grow, so a deletion would come back from the server
    await ctx.append({ meetingId: meeting.id, type: 'close', member: null, values: { discarded: true }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null }, null);
    setScreen('home');
  };

  const startMeeting = async (listenNow = false) => {
    if (starting.current) return;
    starting.current = true;
    let startedEar = false;
    try {
      // the sample meeting speaks for itself: the real mic stays shut
      if (listenNow && !demoRef.current) {
        if (speechIn.listening) { speechIn.stop(); auto.current.live = false; setListening(false); setInterim(''); }
        startedEar = true;
        void getLiveEar().start(lang).then(setEarState).catch(() => setEarState('denied'));
      }
      await queue.current.catch(() => {});
      const books = safeReplay(group, logRef.current);
      if (books.meetings.some((m) => !m.locked)) { go('live'); return; }
      const id = crypto.randomUUID();
      // the roll call starts at the first member still in the group
      const first = Math.max(0, group.members.findIndex((m) => !books.members[m.id]?.exited));
      try {
        await append({ meetingId: id, type: 'start', member: null, values: { date: localDate(), groupHash: await groupDigest(group), ...(logRef.current.some((e) => e.type === 'start' && e.values.consent) ? {} : { consent: true }) }, alternatives: [], chosenText: '', mode, corrects: null },
          { meetingId: id, step: 'rollcall', index: first });
      } catch { if (startedEar) getLiveEar().stop(); return; }
      go('live');
    } catch {
      if (startedEar) getLiveEar().stop();
    } finally { starting.current = false; }
  };
  const noMeeting = () => {
    const line = Object.fromEntries(LANGS.map((l) => [l, str('emptyMeeting', l)])) as Texts;
    setNavNote(line); speakT(line);
  };
  const scrollPage = (to: 'up' | 'down') => {
    const by = (to === 'down' ? 0.7 : -0.7) * window.innerHeight;
    const box = [...document.querySelectorAll<HTMLElement>('.app main *')].find((e) => e.scrollHeight > e.clientHeight + 8 && e.clientHeight > 120 && /auto|scroll/.test(getComputedStyle(e).overflowY));
    (box ?? window).scrollBy({ top: by, behavior: 'smooth' });
  };
  // one way in for every page command, whether it was spoken, typed or named by the AI
  navRef.current = (a) => {
    if (demoRef.current) return;
    const on = screenRef.current;
    if (a.action === 'scroll') { scrollPage(a.to); return; }
    if (a.action === 'lang') {
      void changeLang(a.lang).then(() => { if (on === 'live') { getLiveEar().stop(); void getLiveEar().start(a.lang).then(setEarState).catch(() => setEarState('denied')); } });
      return;
    }
    if (a.action === 'tab') { if (pageOfTab(a.tab) !== on) go(pageOfTab(a.tab)); setWantTab({ tab: a.tab, n: Date.now() }); return; }
    if (a.action === 'start') { if (on !== 'live' || !meeting) void startMeeting(true); return; }
    if (a.action === 'back') {
      if (subBack.current?.() || on === 'home') return;
      // the meeting's way back is Home; the books are saved line by line, so it opens again where it was
      if (on === 'live' && !liveReturn.current) { go('home'); return; }
      if (backRef.current() === 'live') void startMeeting(true);
      return;
    }
    if (a.screen === 'meeting' || a.screen === 'loan' || a.screen === 'close') {
      if (on === 'live' && meeting) return;
      if (meeting) void startMeeting(true); else noMeeting();
      return;
    }
    if (a.screen === on) { subBack.current?.(); return; }
    go(a.screen);
  };
  // each page sets these again as it draws; the pages below have no voice questions of their own
  subBack.current = null;
  if (screen === 'settings' || screen === 'reports' || screen === 'about') talkRef.current = pageListen;

  // the Meeting tab goes back to the open meeting's step, or starts one as the Start button does
  const onTab = (k: 'home' | 'meeting' | 'records' | 'reports') => {
    if (k !== 'meeting') { go(k); return; }
    void startMeeting(true);
  };

  const turnCtx: Ctx = liveFixMember && meeting ? {
    ...ctx,
    meeting: { ...meeting, attendance: { ...meeting.attendance, [liveFixMember]: 'present' } },
  } : ctx;

  return (
    <Shell tabs={(screen === 'records' || screen === 'reports') && demo === 'off' && <TabBar lang={lang} screen={screen} reportsLabel={rt('title', lang)} onTab={onTab} />} top={demoBar} screen={screen} onHome={() => go('home')} onBack={onBack} onFwd={onFwd} onJump={onJump} jumpMax={rollDone ? 3 : 0} chip={MEETING_SCREENS.includes(screen) ? <SyncChip lang={lang} /> : undefined} captions={captions} setCaptions={setCaptions} bare={screen === 'speechtest' || screen === 'live' || screen === 'home' || screen === 'settings'} typeable={screen === 'home' || screen === 'settings'} onLang={(MEETING_SCREENS.includes(screen) || screen === 'live') && meeting && demo === 'off' ? changeLang : undefined} onVoice={chooseVoice} onDismiss={dismissBanner} banners={banners} lang={lang} chainOk={chainOk} mode={mode} setMode={changeMode}
      simText={simText} setSimText={setSimText} runSim={runSim} offline={!online}>
      {thinking && screen !== 'live' && <div className="note" role="status" style={{ position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 50, maxWidth: 'calc(100% - 32px)' }}>{AI_TEXT.thinking[lang]}</div>}
      {navNote && <div className="note nav-note" role="status">{navNote[lang] ?? navNote.en}</div>}
      {(screen === 'settings' || screen === 'reports' || screen === 'about') && demo === 'off' && <PageMic ctx={ctx} />}
      {firstLang && <FirstLang onPick={(l) => { setFirstLang(false); void changeLang(l); }} />}
      {screen !== 'live' && screen !== 'home' && screen !== 'settings' && !MEETING_SCREENS.includes(screen) && <SyncChip lang={lang} />}
      {screen !== 'live' && screen !== 'home' && screen !== 'settings' && <SyncReview lang={lang} />}
      {(screen === 'home' || screen === 'settings') && <Home showSet={screen === 'settings'} ctx={ctx} meetings={meetings} chainOk={chainOk} covered={covered} settings={settings}
        onInstall={installEv ? async () => { installEv.prompt(); await installEv.userChoice?.catch(() => {}); setInstallEv(null); } : undefined}
        onTamper={async () => {
          if (!group.sample || !(await tamperOne())) return false; // demo tool: sample data only
          const d = await loadAll();
          logRef.current = d.log; setLog(d.log); await checkBooks(d.group, d.log);
          return true;
        }}
        onReset={async () => {
          if (!group.sample) return;
          const g = { ...sampleGroup(), lang };
          await replaceAll(g, []);
          await disableSync();
          setGroup(g); logRef.current = []; setLog([]); setSessionS(null); setChainOk(true);
        }}
        onPlay={startDemo}
        onSettings={async (s) => { setSettings(s); await putKV('settings', s); setExtraSynonyms(parseSynonymLines(s.synonyms)); }}
        onLang={changeLang}
        onGroup={async (g) => { setGroup(g); await putKV('group', g); }}
        onEnd={endMeeting} onDiscard={discardMeeting}
        onStart={startMeeting} />}
      {screen === 'rollcall' && meeting && <RollCall ctx={ctx} />}
      <Suspense fallback={null}>
      {screen === 'live' && <Live playing={demo === 'playing'} ctx={ctx} getEar={getLiveEar} earState={earState} subscribeLevel={subscribeLiveLevel} notice={liveNotice} offline={!online && !offlineEars(lang)} speak={speakLive} onCloseSpoken={closeLiveAfterLine} onNav={(a) => navRef.current(a)} onPageWords={(words) => { pageAsk(words); }} bindRunner={bindLiveRunner} onRecords={(id) => ctx.openRecords(id)} onDiscard={discardMeeting} />}
      {screen === 'turn' && meeting && <Turn ctx={turnCtx} />}
      {screen === 'loan' && meeting && <Loan ctx={ctx} />}
      {screen === 'close' && meeting && <Close ctx={ctx} chainOk={chainOk} />}
      {screen === 'records' && <Records ctx={ctx} meetings={meetings} chainOk={chainOk} covered={covered} verify={async () => { const r = await verifyBooks(group, logRef.current);
        setChainOk(r.ok); setCovered(r.groupCovered); return r.ok; }} />}
      {screen === 'reports' && <Reports ctx={ctx} meetings={meetings} onBack={() => go('home')} />}
      {screen === 'about' && <About ctx={ctx} onBack={() => go('home')} />}
      {screen === 'groups' && <Groups ctx={ctx} onBack={() => go('home')} />}
      {screen === 'speechtest' && <SpeechTest ctx={ctx} meetings={meetings} onBack={() => go('home')} />}
      </Suspense>
      {['rollcall', 'turn', 'loan', 'close'].includes(screen) && !meeting && <Empty icon="book" text={str('emptyMeeting', lang)} action={str('goHome', lang)} onAction={() => go('home')} />}
    </Shell>
  );
}
