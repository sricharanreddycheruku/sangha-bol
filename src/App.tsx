import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type Entry, type Group, type Lang, type MeetingView, type Mode, type TurnValues, type Flag,
  expectedFor, flagsFor, outOfRange, replay, toCSV, round10, absentUnpaid, cashView, dueValues,
} from './ledger';
import { seal, verifyChain } from './chain';
import {
  chooseAlternative, hasCmd, matchName, parseLoanRequest, parseMonths, parseNumber, parseRate,
  parseSynonymLines, setExtraSynonyms, tokenize, PURPOSES, type Field,
} from './parser';
import { speechIn, speak, hasVoice, setSimulated, type SpeechError } from './speech';
import { t, say, inr, cashLine, hint, quoted, shortfalls, type LabelKey } from './i18n';
import { loadAll, putKV, delKV, appendLog, replaceAll, tamperOne, StorageFullError, type Session, type Settings } from './store';
import { sampleGroup } from './sample';
import { seedDemo } from './demo';

type Screen = 'setup' | 'home' | 'rollcall' | 'turn' | 'loan' | 'close' | 'records';
type BannerKind = 'network' | 'mic' | 'unsupported' | 'storage' | 'novoice';
type Texts = Record<Lang, string>;

const params = new URLSearchParams(location.search);
const SIM = params.has('sim') || params.has('screen') || import.meta.env.DEV;
setSimulated(SIM);

export interface Ctx {
  lang: Lang; group: Group; log: Entry[]; mode: Mode; meeting: MeetingView | undefined;
  members: ReturnType<typeof replay>['members'];
  setMode(m: Mode): void; go(s: Screen): void;
  append(b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>): Promise<Entry | null>;
  listen(onResult: (alts: string[]) => void, onFail?: () => void): void;
  listening: boolean; talkRef: React.MutableRefObject<(() => void) | null>;
  speakT(x: Texts): void; session: Session | null; setSession(s: Session | null): void;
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
  const talkRef = useRef<(() => void) | null>(null);
  const queue = useRef(Promise.resolve<unknown>(null));
  const wake = useRef<any>(null);

  const lang: Lang = group?.lang ?? (params.get('lang') as Lang) ?? 'te';
  const addBanner = (b: BannerKind) => setBanners((x) => (x.includes(b) ? x : [...x, b]));

  useEffect(() => {
    (async () => {
      const scr = params.get('screen') as Screen | null;
      if (scr) await seedDemo(scr);
      let d = await loadAll();
      // first visit: start with the sample group so the voice flow works at once
      if (!d.group && scr !== 'setup') { await replaceAll(sampleGroup(), []); d = await loadAll(); }
      setGroup(d.group ?? null);
      logRef.current = d.log; setLog(d.log);
      setSettings(d.settings);
      setExtraSynonyms(parseSynonymLines(d.settings.synonyms));
      setChainOk((await verifyChain(d.log)).ok);
      const { meetings } = d.group ? replay(d.group, d.log) : { meetings: [] };
      const open = meetings.find((m) => !m.locked);
      if (scr) setScreen(scr === 'records' || scr === 'setup' ? scr : scr);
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

  const { members, meetings } = useMemo(() => (group ? replay(group, log) : { members: {}, meetings: [] as MeetingView[] }), [group, log]);
  const meeting = meetings.find((m) => !m.locked);

  const speakT = useCallback((x: Texts) => {
    const used = speak(x, lang);
    if (used && used !== lang) addBanner('novoice');
  }, [lang]);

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
    setListening(true);
    speechIn.start(lang, { onResult, onError: (e) => onSpeechError(e, onFail), onEnd: () => setListening(false) });
  };

  const setSession = (s: Session | null) => { setSessionS(s); s ? putKV('session', s) : delKV('session'); };

  const go = (s: Screen) => {
    setScreen(s);
    if (s === 'rollcall' && 'wakeLock' in navigator) (navigator as any).wakeLock.request('screen').then((w: any) => (wake.current = w)).catch(() => {});
    if (s === 'records' || s === 'home') { wake.current?.release?.(); wake.current = null; }
  };

  // first error state from URL, so the banner shows without a mic
  useEffect(() => {
    if (!ready || !params.get('error')) return;
    const e = params.get('error');
    if (e === 'network' || e === 'mic') onSpeechError(e === 'network' ? 'network' : 'not-allowed');
    if (e === 'storage') addBanner('storage');
    if (e === 'novoice') addBanner('novoice');
    if (e === 'unsupported') onSpeechError('unsupported');
  }, [ready]);

  useEffect(() => { if (group && !hasVoice(group.lang)) addBanner('novoice'); }, [group]);

  // typed text goes through the same handler as speech
  const runSim = (text: string) => {
    if (!text.trim()) return;
    if (!speechIn.listening) { setSimulated(true); talkRef.current?.(); setSimulated(SIM); }
    setTimeout(() => speechIn.simulate(text), 0);
  };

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
    return <Shell banners={banners} lang={lang} chainOk={chainOk} mode={mode} setMode={setMode} simText={simText} setSimText={setSimText} runSim={runSim}>
      <Setup lang={lang} talkRef={talkRef} listen={(r, f) => listen(r, f)} listening={listening}
        canCancel={!!group} onCancel={() => setScreen('home')}
        onDone={async (g) => {
          await replaceAll(g, []);
          setGroup(g); logRef.current = []; setLog([]); setSessionS(null); setChainOk(true); setScreen('home');
        }} />
    </Shell>;
  }

  const ctx: Ctx = { lang, group, log, mode, meeting, members, setMode, go, append, listen, listening, talkRef, speakT, session, setSession };

  return (
    <Shell banners={banners} lang={lang} chainOk={chainOk} mode={mode} setMode={setMode} simText={simText} setSimText={setSimText} runSim={runSim}>
      {screen === 'home' && <Home ctx={ctx} meetings={meetings} chainOk={chainOk} settings={settings}
        onTamper={async () => {
          if (!(await tamperOne())) return false;
          const d = await loadAll();
          logRef.current = d.log; setLog(d.log); setChainOk((await verifyChain(d.log)).ok);
          return true;
        }}
        onReset={async () => {
          const g = { ...sampleGroup(), lang };
          await replaceAll(g, []);
          setGroup(g); logRef.current = []; setLog([]); setSessionS(null); setChainOk(true);
        }}
        onSettings={async (s) => { setSettings(s); await putKV('settings', s); setExtraSynonyms(parseSynonymLines(s.synonyms)); }}
        onLang={async (l) => { const g = { ...group, lang: l }; setGroup(g); await putKV('group', g); }}
        onStart={async () => {
          const id = crypto.randomUUID();
          await append({ meetingId: id, type: 'start', member: null, values: { date: new Date().toISOString().slice(0, 10) }, alternatives: [], chosenText: '', mode, corrects: null });
          setSession({ meetingId: id, step: 'rollcall', index: 0 }); go('rollcall');
        }} />}
      {screen === 'rollcall' && meeting && <RollCall ctx={ctx} />}
      {screen === 'turn' && meeting && <Turn ctx={ctx} />}
      {screen === 'loan' && meeting && <Loan ctx={ctx} />}
      {screen === 'close' && meeting && <Close ctx={ctx} />}
      {screen === 'records' && <Records ctx={ctx} meetings={meetings} verify={async () => { const ok = (await verifyChain(logRef.current)).ok; setChainOk(ok); return ok; }} />}
      {['rollcall', 'turn', 'loan', 'close'].includes(screen) && !meeting && <p className="big">-</p>}
    </Shell>
  );
}

// ---------------- shell, banners, sim box ----------------
function Shell(p: {
  children: React.ReactNode; banners: BannerKind[]; lang: Lang; chainOk: boolean; mode: Mode; setMode(m: Mode): void;
  simText: string; setSimText(s: string): void; runSim(s: string): void;
}) {
  const text: Record<BannerKind, string> = {
    network: '📶 ' + t('banNetwork', p.lang), mic: '🎤 ' + t('banMic', p.lang), unsupported: '🎤 ' + t('banUnsupported', p.lang),
    storage: '💾 ' + t('banStorage', p.lang), novoice: '🔈 ' + t('banNoVoice', p.lang),
  };
  return (
    <div className="app">
      {!p.chainOk && <div className="banner red">⚠ {t('banTampered', p.lang)}{p.lang !== 'en' && <small>Records changed outside a meeting</small>}</div>}
      {p.banners.map((b) => <div key={b} className={'banner ' + (b === 'storage' ? 'red' : 'amber')}>{text[b]}</div>)}
      <main>{p.children}</main>
      <div className="modebar">
        <button className={p.mode === 'voice' ? 'on' : ''} onClick={() => p.setMode('voice')}>🎤 {t('voice', p.lang)}</button>
        <button className={p.mode === 'keypad' ? 'on' : ''} onClick={() => p.setMode('keypad')}>⌨ {t('keypad', p.lang)}</button>
      </div>
      <form className="sim" onSubmit={(e) => { e.preventDefault(); p.runSim(p.simText); p.setSimText(''); }}>
        <input aria-label="simulate speech" placeholder={'⌨ ' + t('typeBox', p.lang)} value={p.simText} onChange={(e) => p.setSimText(e.target.value)} />
        <button>▶</button>
      </form>
    </div>
  );
}

function TalkButton({ ctx, onTalk, label }: { ctx: Pick<Ctx, 'listening' | 'lang' | 'talkRef'>; onTalk(): void; label?: string }) {
  ctx.talkRef.current = onTalk;
  return (
    <button className={'talk' + (ctx.listening ? ' live' : '')} onClick={onTalk}>
      <span className="mic">🎤</span><span>{ctx.listening ? t('listening', ctx.lang) : label ?? t('talk', ctx.lang)}</span>
    </button>
  );
}

function Keypad({ value, onChange, onOk }: { value: string; onChange(v: string): void; onOk(): void }) {
  return (
    <div className="keypad">
      <div className="kpval">₹ {value || '0'}</div>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
        <button key={k} className={k === '✓' ? 'ok' : ''} onClick={() => (k === '⌫' ? onChange(value.slice(0, -1)) : k === '✓' ? onOk() : onChange((value + k).replace(/^0+/, '')))}>{k}</button>
      ))}
    </div>
  );
}

// ---------------- 1. Setup ----------------
function Setup(p: { lang: Lang; talkRef: Ctx['talkRef']; listen: Ctx['listen']; listening: boolean; canCancel: boolean; onCancel(): void; onDone(g: Group): void }) {
  const [lang, setLang] = useState<Lang>(p.lang);
  const [name, setName] = useState('');
  const [members, setMembers] = useState<Group['members']>([]);
  const [heard, setHeard] = useState('');
  const [savings, setSavings] = useState(100);
  const [rate, setRate] = useState(0.01);
  const [fine, setFine] = useState(0);
  const [target, setTarget] = useState<'name' | 'savings' | 'rate'>('name');

  const addMember = (n: string) => {
    if (!n) return;
    setMembers((m) => [...m, { id: 'm' + (m.length + 1), name: n, code: 'M' + String(m.length + 1).padStart(2, '0'), openingSavings: 0, openingLoan: 0, instalment: 0 }]);
    setHeard('');
  };
  const onResult = (alts: string[]) => {
    const a = alts[0] ?? '';
    if (target === 'savings') { const n = parseNumber(a); if (n) setSavings(n); return; }
    if (target === 'rate') { const r = parseRate(a); if (r) setRate(r); return; }
    if (hasCmd(a, 'yes') && heard) { addMember(heard); return; }
    setHeard(a.trim());
    speak({ te: a, hi: a, en: a }, lang);
  };
  const talk = (tg: typeof target) => { setTarget(tg); p.listen(onResult); };
  p.talkRef.current = () => p.listen(onResult);
  const upd = (i: number, k: 'openingSavings' | 'openingLoan' | 'instalment', v: string) =>
    setMembers((m) => m.map((x, j) => (j === i ? { ...x, [k]: Number(v) || 0 } : x)));

  return (
    <section>
      {p.canCancel && <button className="back" onClick={p.onCancel}>← {t('cancel', lang)}</button>}
      <h1>⚙ {t('newGroup', lang)}</h1>
      <label>{t('language', lang)}</label>
      <div className="row">
        {(['te', 'hi', 'en'] as Lang[]).map((l) => <button key={l} className={'pill' + (l === lang ? ' on' : '')} onClick={() => setLang(l)}>{{ te: 'తెలుగు', hi: 'हिंदी', en: 'English' }[l]}</button>)}
      </div>
      <label>{t('groupName', lang)}</label>
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
      <label>👥 {t('members', lang)} ({members.length})</label>
      <div className="row">
        <button className="mini" onClick={() => talk('name')}>🎤 {t('addName', lang)}</button>
      </div>
      {heard && <div className="heardname">"{heard}" <button className="pill on" onClick={() => addMember(heard)}>✓ {t('yes', lang)}</button></div>}
      {members.length > 0 && (
        <table className="mtable">
          <thead><tr><th></th><th>💰</th><th>🏦</th><th>📅</th></tr></thead>
          <tbody>{members.map((m, i) => (
            <tr key={m.id}><td>{m.name}</td>
              <td><input inputMode="numeric" value={m.openingSavings || ''} onChange={(e) => upd(i, 'openingSavings', e.target.value)} /></td>
              <td><input inputMode="numeric" value={m.openingLoan || ''} onChange={(e) => upd(i, 'openingLoan', e.target.value)} /></td>
              <td><input inputMode="numeric" value={m.instalment || ''} onChange={(e) => upd(i, 'instalment', e.target.value)} /></td></tr>
          ))}</tbody>
        </table>
      )}
      <div className="grid2">
        <div className="card"><div className="lbl">💰 {t('savings', lang)}</div><div className="num">₹{inr(savings)}</div><button className="mini" onClick={() => talk('savings')}>🎤 {quoted('savingsAmt', lang)}</button></div>
        <div className="card"><div className="lbl">% {t('rate', lang)}</div><div className="num">{(rate * 100).toFixed(0)}%</div><button className="mini" onClick={() => talk('rate')}>🎤 {quoted('rate', lang)}</button></div>
        <div className="card"><div className="lbl">⚠ {t('absenceFine', lang)}</div><input className="field" inputMode="numeric" value={fine || ''} onChange={(e) => setFine(Number(e.target.value) || 0)} /></div>
      </div>
      <button className="primary" disabled={!name || !members.length} onClick={() => p.onDone({ name, lang, savingsAmount: savings, rate, absenceFine: fine, members })}>✓ {t('done', lang)}</button>
      <button className="secondary" onClick={() => p.onDone({ ...sampleGroup(), lang })}>{t('sample', lang)}</button>
    </section>
  );
}

// ---------------- 2. Home ----------------
function Home({ ctx, meetings, chainOk, settings, onStart, onSettings, onLang, onTamper, onReset }: {
  ctx: Ctx; meetings: MeetingView[]; chainOk: boolean; settings: Settings; onStart(): void; onSettings(s: Settings): void; onLang(l: Lang): void;
  onTamper(): Promise<boolean>; onReset(): Promise<void>;
}) {
  const { lang, group, meeting } = ctx;
  const [showSet, setShowSet] = useState(false);
  const [syn, setSyn] = useState(settings.synonyms);
  const [demoMsg, setDemoMsg] = useState('');
  const onResult = (alts: string[]) => {
    const a = alts.join(' ');
    if (hasCmd(a, 'start')) onStart();
    else if (hasCmd(a, 'passbook')) ctx.go('records');
    else ctx.speakT(say.again());
  };
  return (
    <section>
      <div className="row langsw">{(['te', 'hi', 'en'] as Lang[]).map((x) => <button key={x} className={'pill' + (x === lang ? ' on' : '')} onClick={() => onLang(x)}>{{ te: 'తెలుగు', hi: 'हिंदी', en: 'English' }[x]}</button>)}</div>
      <h1 className="gname">{group.name}</h1>
      <div className={'chain ' + (chainOk ? 'ok' : 'bad')}>{chainOk ? '🔒 ' + t('chainOk', lang) : '⚠ Records changed outside a meeting'} · {ctx.log.length}</div>
      {meeting
        ? <button className="primary huge" onClick={() => ctx.go(ctx.session?.step === 'turns' ? 'turn' : ctx.session?.step === 'loans' ? 'loan' : ctx.session?.step === 'close' ? 'close' : 'rollcall')}>▶ {t('resume', lang)}</button>
        : <button className="primary huge" onClick={onStart}>▶ {t('start', lang)}</button>}
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={quoted('start', lang)} />
      <h2>📒 {t('past', lang)}</h2>
      {meetings.filter((m) => m.locked).length === 0 && <p className="muted">-</p>}
      {meetings.filter((m) => m.locked).reverse().map((m) => (
        <button key={m.id} className="listrow" onClick={() => ctx.go('records')}>
          <span>{m.date}</span><span>👥 {m.totals.present}</span><span className="numsm">{cashLine(m.totals.cash, lang)}</span>
        </button>
      ))}
      <div className="row">
        <button className="secondary" onClick={() => ctx.go('records')}>📒 {t('records', lang)}</button>
        <button className="secondary" onClick={() => setShowSet(!showSet)}>⚙ {t('settings', lang)}</button>
      </div>
      {showSet && (
        <div className="card">
          <button className="secondary" onClick={() => ctx.go('setup')}>➕ {t('newGroup', lang)}</button>
          <label>{t('synonyms', lang)}</label>
          <textarea rows={4} value={syn} onChange={(e) => setSyn(e.target.value)} placeholder={'lacchimi = Lakshmi\npodhupu = savings'} />
          <button className="mini" onClick={() => onSettings({ synonyms: syn })}>{t('save', lang)}</button>
          <label>{t('demoTools', lang)}</label>
          <div className="row">
            <button className="mini" onClick={async () => setDemoMsg((await onTamper()) ? '' : t('tamperNone', lang))}>{t('tamper', lang)}</button>
            <button className="mini" onClick={async () => { await onReset(); setDemoMsg(''); }}>{t('resetSample', lang)}</button>
          </div>
          {demoMsg && <div className="note">{demoMsg}</div>}
        </div>
      )}
    </section>
  );
}

// ---------------- 3. Roll call ----------------
function RollCall({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang } = ctx;
  const idx = ctx.session?.step === 'rollcall' ? ctx.session.index : 0;
  const m = group.members[idx];
  useEffect(() => { if (m) ctx.speakT(say.rollName(m.name)); }, [idx]);
  const mark = async (status: 'present' | 'absent' | null) => {
    if (status) await ctx.append({ meetingId: meeting!.id, type: 'attendance', member: m.id, values: { status }, alternatives: [], chosenText: '', mode: ctx.mode, corrects: null });
    const n = idx + 1;
    if (n >= group.members.length) { ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: 0 }); ctx.go('turn'); }
    else ctx.setSession({ meetingId: meeting!.id, step: 'rollcall', index: n });
  };
  const onResult = (alts: string[]) => {
    const a = alts.join(' ');
    if (hasCmd(a, 'present')) mark('present');
    else if (hasCmd(a, 'absent')) mark('absent');
    else if (hasCmd(a, 'repeat')) ctx.speakT(say.rollName(m.name));
    else if (hasCmd(a, 'next')) mark(null);
    else ctx.speakT(say.again());
  };
  if (!m) return null;
  return (
    <section>
      <div className="step">{t('rollcall', lang)} · {idx + 1}/{group.members.length}</div>
      <div className="bigname">{m.name} {lang === 'te' ? 'గారు?' : lang === 'hi' ? 'जी?' : '?'}</div>
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={quoted('roll', lang)} />
      <div className="row">
        <button className="yes" onClick={() => mark('present')}>✓ {t('present', lang)}</button>
        <button className="no" onClick={() => mark('absent')}>✕ {t('absent', lang)}</button>
      </div>
      <div className="row">
        <button className="secondary" onClick={() => ctx.speakT(say.rollName(m.name))}>🔁 {t('repeat', lang)}</button>
        <button className="secondary" onClick={() => mark(null)}>⏭ {t('next', lang)}</button>
      </div>
      <ul className="dots">{group.members.map((x) => (
        <li key={x.id} className={meeting!.attendance[x.id] ?? ''}>{x.name}<b>{meeting!.attendance[x.id] === 'present' ? '✓' : meeting!.attendance[x.id] === 'absent' ? '✕' : ''}</b></li>
      ))}</ul>
    </section>
  );
}

// ---------------- 4. Member turn ----------------
const CHIPS: { f: keyof TurnValues; pf: Field; label: LabelKey; icon: string; ex: 'savings' | 'instalment' | 'interest' | 'fine' }[] = [
  { f: 'savings', pf: 'savings', label: 'savings', icon: '💰', ex: 'savings' },
  { f: 'principal', pf: 'instalment', label: 'instalment', icon: '📅', ex: 'instalment' },
  { f: 'interest', pf: 'interest', label: 'interest', icon: '%', ex: 'interest' },
  { f: 'fine', pf: 'fine', label: 'fine', icon: '⚠', ex: 'fine' },
];

function Turn({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang, members } = ctx;
  const queue = group.members.filter((m) => meeting!.attendance[m.id] !== 'absent');
  const forced = params.get('member');
  const idx = ctx.session?.step === 'turns' ? ctx.session.index : 0;
  const m = (forced && queue.find((x) => x.name.toLowerCase() === forced.toLowerCase())) || queue[idx];
  const st = members[m?.id];
  const done = m ? meeting!.turns[m.id] : undefined;
  // expected is from the balance before this meeting's entry
  const before = done ? { ...st, savingsTotal: st.savingsTotal - Number(done.values.savings), loanOutstanding: st.loanOutstanding + Number(done.values.principal) } : st;
  const exp = m ? expectedFor(group, before) : null;
  const [heard, setHeard] = useState<Partial<TurnValues>>({});
  const [typed, setTyped] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState<'idle' | 'confirm' | 'saved'>('idle');
  const [readBack, setReadBack] = useState('');
  const [guesses, setGuesses] = useState<string[]>([]);
  const [fails, setFails] = useState(0);
  const [kpField, setKpField] = useState<keyof TurnValues | null>(null);
  const [kpVal, setKpVal] = useState('');
  const [alts, setAlts] = useState<string[]>([]);
  const [chosen, setChosen] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [spokenFlags, setSpokenFlags] = useState('');

  // layout effect: reset before any new event can reach the previous member's handler
  useLayoutEffect(() => { setHeard({}); setStage('idle'); setReadBack(''); setFails(0); setKpField(null); setTyped(new Set()); setGuesses([]); setCorrecting(false); setSpokenFlags(''); }, [m?.id]);
  useEffect(() => { if (m && !done) ctx.speakT(say.rollName(m.name)); }, [m?.id]);
  // after the last member, go straight to loans
  useEffect(() => {
    if (!m) { ctx.setSession({ meetingId: meeting!.id, step: 'loans', index: 0 }); ctx.go('loan'); }
  }, [m]);

  if (!m || !exp) {
    return <section><div className="bigname">✓</div><button className="primary" onClick={() => { ctx.setSession({ meetingId: meeting!.id, step: 'loans', index: 0 }); ctx.go('loan'); }}>🏦 {t('loans', lang)}</button></section>;
  }

  // anything the member did not say is the amount due
  const full = (h: Partial<TurnValues>): TurnValues => ({ ...dueValues(exp), ...h });
  const doReadBack = (h: Partial<TurnValues>) => {
    const tx = say.readBack(m.name, full(h), exp);
    const big = CHIPS.some((c) => outOfRange(full(h)[c.f], exp[c.ex]));
    setReadBack(tx[lang] + (big ? ' ' + t('confirmBig', lang) : ''));
    ctx.speakT(big ? { te: tx.te + ' ' + t('confirmBig', 'te'), hi: tx.hi + ' ' + t('confirmBig', 'hi'), en: tx.en + ' ' + t('confirmBig', 'en') } : tx);
    setStage('confirm');
  };
  const expMap: Partial<Record<Field, number>> = { savings: exp.savings, instalment: exp.instalment, interest: exp.interest, fine: exp.fine };
  const firstEmpty = () => CHIPS.find((c) => heard[c.f] === undefined)?.f ?? 'savings';

  const fail = () => {
    const n = fails + 1;
    setFails(n);
    if (n >= 2) { setKpField(firstEmpty()); ctx.speakT(say.keypad()); }
  };

  const showDone = done && !correcting;
  const onResult = (a: string[]) => {
    const asked = kpField ? CHIPS.find((c) => c.f === kpField)!.pf : undefined;
    const best = chooseAlternative(a, expMap, asked);
    const p = best.parsed;
    setAlts(a); setChosen(best.text); setGuesses([]);
    if (p.cmds.includes('balance')) { const tx = say.balance(m.name, st.savingsTotal, st.loanOutstanding); setReadBack(tx[lang]); ctx.speakT(tx); return; }
    if ((stage === 'saved' || showDone) && (p.cmds.includes('next') || p.cmds.includes('yes')) && !p.corrections.length && !Object.keys(p.fields).length) { next(); return; }
    // a saved turn can still be corrected by voice: the new entry points to the old one
    const base: Partial<TurnValues> = showDone ? { ...(done!.values as unknown as TurnValues) } : full(heard);
    if (p.corrections.length) {
      const h = { ...base };
      if (showDone) setCorrecting(true);
      for (const c of p.corrections) {
        const chip = c.field ? CHIPS.find((x) => x.pf === c.field) : CHIPS.find((x) => h[x.f] === c.from);
        if (chip) h[chip.f] = c.to;
      }
      setHeard(h); doReadBack(h); return;
    }
    const got = Object.entries(p.fields) as [Field, number][];
    if (got.length) {
      const h = { ...base };
      if (showDone) setCorrecting(true);
      for (const [f, v] of got) { const chip = CHIPS.find((x) => x.pf === f); if (chip) h[chip.f] = v; }
      setHeard(h); doReadBack(h); return;
    }
    if (stage === 'confirm' && p.cmds.includes('yes')) { save(heard); return; }
    if (stage === 'idle' && !correcting && p.cmds.includes('yes')) {
      // "sare" alone means everything as due; the read-back still asks to confirm
      const h = full(heard);
      setHeard(h); doReadBack(h); return;
    }
    if (stage === 'confirm' && p.cmds.includes('no')) { setHeard({}); setStage('idle'); setReadBack(''); ctx.speakT(say.again()); return; }
    setGuesses(a.slice(0, 3));
    ctx.speakT(say.again());
    fail();
  };

  const save = async (h: Partial<TurnValues>) => {
    if (stage === 'saved') return;
    const v = full(h);
    const flags: Flag[] = flagsFor(exp, v);
    if (typed.size) flags.push('typed');
    if (CHIPS.some((c) => outOfRange(v[c.f], exp[c.ex]))) flags.push('out_of_range');
    await ctx.append({
      meetingId: meeting!.id, type: 'turn', member: m.id, values: { ...v, flags, expected: exp },
      alternatives: alts, chosenText: chosen, mode: typed.size ? 'keypad' : 'voice', corrects: correcting && done ? done.id : null,
    });
    const ft = shortfalls(exp, v);
    setSpokenFlags(ft[lang]);
    setStage('saved');
  };

  const next = () => {
    const n = queue.indexOf(m) + 1;
    if (n >= queue.length) { ctx.setSession({ meetingId: meeting!.id, step: 'loans', index: 0 }); ctx.go('loan'); }
    else ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: n });
  };

  const vals: Partial<TurnValues> = showDone ? (done.values as unknown as TurnValues) : heard;
  const keypadMode = ctx.mode === 'keypad';
  ctx.talkRef.current = () => ctx.listen(onResult, fail);

  return (
    <section>
      <div className="step">{queue.indexOf(m) + 1}/{queue.length}</div>
      <div className="bigname">{m.name}</div>
      {showDone && <div className="note">✓ {t('done1', lang)} <button className="mini" onClick={() => { setCorrecting(true); setHeard(done.values as unknown as TurnValues); }}>✎ {t('correct', lang)}</button></div>}
      <div className="chips">
        {CHIPS.map((c) => {
          const v = vals[c.f];
          const red = v !== undefined && outOfRange(v, exp[c.ex]);
          const short = v !== undefined && v < exp[c.ex];
          return (
            <button key={c.f} className={'chip' + (red ? ' red' : short ? ' short' : v !== undefined ? ' ok' : '')} onClick={() => { setKpField(c.f); setKpVal(''); }}>
              <span className="ci">{c.icon} {t(c.label, lang)}{typed.has(c.f) ? ' ⌨' : ''}</span>
              <span className="cv">{v === undefined ? '-' : '₹' + inr(v)}</span>
              <span className="ce">{t('expected', lang)} ₹{inr(exp[c.ex])}</span>
            </button>
          );
        })}
      </div>
      {stage === 'idle' && !showDone && !keypadMode && Object.keys(heard).length === 0 && <div className="muted">{t('dueHint', lang)}</div>}
      {readBack && <div className="readback">🔊 {readBack}</div>}
      {spokenFlags && <div className="flags">⚠ {spokenFlags}</div>}
      {guesses.length > 0 && <div className="row">{guesses.map((g) => <button key={g} className="pill" onClick={() => onResult([g])}>{g}</button>)}</div>}
      {(kpField || keypadMode) && !showDone && stage !== 'saved' && (
        <div>
          <div className="lbl">⌨ {t((CHIPS.find((c) => c.f === (kpField ?? firstEmpty()))!.label), lang)}</div>
          <Keypad value={kpVal} onChange={setKpVal} onOk={() => {
            const f = kpField ?? firstEmpty();
            const h = { ...heard, [f]: Number(kpVal) || 0 };
            setHeard(h); setTyped(new Set([...typed, f])); setKpVal('');
            const nxt = CHIPS.find((c) => h[c.f] === undefined);
            setKpField(nxt ? nxt.f : null);
            if (!nxt) doReadBack(h);
          }} />
        </div>
      )}
      {!keypadMode && <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult, fail)} label={stage === 'saved' || showDone ? quoted('next', lang) : quoted('turn', lang)} />}
      {stage === 'confirm' && (
        <div className="row">
          <button className="yes" onClick={() => save(heard)}>✓ {t('yes', lang)}</button>
          <button className="no" onClick={() => { setHeard({}); setStage('idle'); setReadBack(''); ctx.speakT(say.again()); }}>✕ {t('no', lang)}</button>
        </div>
      )}
      <div className="row">
        <button className="secondary" onClick={() => { const tx = say.balance(m.name, st.savingsTotal, st.loanOutstanding); setReadBack(tx[lang]); ctx.speakT(tx); }}>❓ {t('balance', lang)}</button>
        {(stage === 'saved' || showDone) && <button className="primary" onClick={next}>⏭ {t('next', lang)}</button>}
      </div>
    </section>
  );
}

// ---------------- 5. Loan request ----------------
function Loan({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang } = ctx;
  const [who, setWho] = useState<string | null>(params.get('member') ? group.members.find((m) => m.name.toLowerCase() === params.get('member')!.toLowerCase())?.id ?? null : null);
  const [amount, setAmount] = useState<number | null>(null);
  const [purpose, setPurpose] = useState('');
  const [months, setMonths] = useState<number | null>(null);
  const [heardText, setHeardText] = useState('');
  const [close, setClose] = useState<string[]>([]);
  const [kp, setKp] = useState('');
  const present = group.members.filter((m) => meeting!.attendance[m.id] === 'present');
  const stage = !who ? 'who' : amount == null ? 'ask' : months == null ? 'months' : 'decide';

  const onResult = (alts: string[]) => {
    const a = alts[0] ?? '';
    setHeardText(a);
    if (hasCmd(a, 'close')) { ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); return; }
    if (stage === 'who') {
      // "tarvati" finishes the loans, "sare" or "appulu" asks who wants one
      if (hasCmd(a, 'next')) { ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); return; }
      if (hasCmd(a, 'yes') || tokenize(a).some((k) => k.t === 'field' && k.f === 'loan')) { ctx.speakT(say.loanWho()); return; }
      const r = matchName(a, present.map((m) => m.name));
      if (r.best) setWho(present.find((m) => m.name === r.best)!.id);
      else { setClose(r.close); ctx.speakT(say.closest(r.close)); }
    } else if (stage === 'ask') {
      const r = parseLoanRequest(a);
      if (r.amount) { setAmount(r.amount); setPurpose(r.purpose); ctx.speakT(say.askMonths()); } else ctx.speakT(say.again());
    } else if (stage === 'months') {
      const n = parseMonths(a);
      if (n) setMonths(n); else ctx.speakT(say.askMonths());
    } else {
      if (hasCmd(a, 'given')) decide('given');
      else if (hasCmd(a, 'nextmonth')) decide('next_month');
      else if (hasCmd(a, 'refuse')) decide('refused');
      else ctx.speakT(say.again());
    }
  };
  const decide = async (decision: string) => {
    await ctx.append({ meetingId: meeting!.id, type: 'loan', member: who, values: { amount, purpose, months, decision, instalment: round10((amount ?? 0) / (months ?? 1)) }, alternatives: [heardText], chosenText: heardText, mode: ctx.mode, corrects: null });
    setWho(null); setAmount(null); setPurpose(''); setMonths(null); setHeardText('');
  };
  const wm = group.members.find((m) => m.id === who);
  return (
    <section>
      <h1>🏦 {t('loanReq', lang)}</h1>
      {stage === 'who' && (
        <>
          <div className="lbl">{t('who', lang)}</div>
          <div className="muted">{t('loanPrompt', lang)}</div>
          <div className="namegrid">{(close.length ? present.filter((m) => close.includes(m.name)) : present).map((m) => <button key={m.id} className="pill" onClick={() => setWho(m.id)}>{m.name}</button>)}</div>
        </>
      )}
      {wm && <div className="bigname">{wm.name}</div>}
      {who && (
        <div className="grid2">
          <div className="card"><div className="lbl">💵 {t('amount', lang)}</div><div className="num">{amount == null ? '-' : '₹' + inr(amount)}</div></div>
          <div className="card"><div className="lbl">🐐 {t('purpose', lang)}</div><div className="num sm">{purpose || '-'}</div></div>
          <div className="card"><div className="lbl">📅 {t('months', lang)}</div><div className="num">{months ?? '-'}</div></div>
          <div className="card"><div className="lbl">📅 {t('instalment', lang)}</div><div className="num">{amount && months ? '₹' + inr(round10(amount / months)) : '-'}</div></div>
        </div>
      )}
      {stage === 'months' && <div className="readback">🔊 {say.askMonths()[lang]}</div>}
      {heardText && <div className="muted">"{heardText}"</div>}
      {ctx.mode === 'keypad' && (stage === 'ask' || stage === 'months') && (
        <>
          {stage === 'ask' && <div className="row">{[...new Set(Object.values(PURPOSES))].map((x) => <button key={x} className={'pill' + (purpose === x ? ' on' : '')} onClick={() => setPurpose(x)}>{x}</button>)}</div>}
          <Keypad value={kp} onChange={setKp} onOk={() => { const n = Number(kp) || 0; if (stage === 'ask') { setAmount(n); ctx.speakT(say.askMonths()); } else setMonths(n); setKp(''); }} />
        </>
      )}
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={stage === 'ask' ? quoted('loanAsk', lang) : stage === 'months' ? quoted('months', lang) : stage === 'decide' ? quoted('give', lang) : quoted('loanWho', lang)} />
      {stage === 'decide' && (
        <div className="row">
          <button className="yes" onClick={() => decide('given')}>✓ {t('given', lang)}</button>
          <button className="secondary" onClick={() => decide('next_month')}>📅 {t('nextMonth', lang)}</button>
          <button className="no" onClick={() => decide('refused')}>✕ {t('refuse', lang)}</button>
        </div>
      )}
      {meeting!.loans.length > 0 && <ul className="plain">{meeting!.loans.map((l) => <li key={l.id}>{group.members.find((m) => m.id === l.member)?.name}: ₹{inr(Number(l.values.amount))} · {String(l.values.purpose)} · {String(l.values.decision)}</li>)}</ul>}
      <button className="primary" onClick={() => { ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); }}>⏹ {t('close', lang)}</button>
    </section>
  );
}

// ---------------- 6. Close ----------------
function Close({ ctx }: { ctx: Ctx }) {
  const { meeting, lang, group } = ctx;
  const x = meeting!.totals;
  useEffect(() => { ctx.speakT(say.totals(x)); }, []);
  const lock = async () => {
    await ctx.append({ meetingId: meeting!.id, type: 'close', member: null, values: { totals: x, absentUnpaid: absentUnpaid(meeting!) }, alternatives: [], chosenText: '', mode: ctx.mode, corrects: null });
    ctx.setSession(null); ctx.go('records');
  };
  const onResult = (alts: string[]) => { if (hasCmd(alts.join(' '), 'yes')) lock(); else ctx.speakT(say.totals(x)); };
  const rows: [string, LabelKey, number, boolean][] = [
    ['👥', 'presentCount', x.present, false], ['💰', 'savings', x.savings, true], ['📅', 'principal', x.principal, true],
    ['%', 'interest', x.interest, true], ['⚠', 'fines', x.fines, true], ['🏦', 'loansGiven', x.loansGiven, true],
  ];
  const unpaid = absentUnpaid(meeting!).map((id) => group.members.find((m) => m.id === id)?.name);
  return (
    <section>
      <h1>⏹ {t('close', lang)}</h1>
      <div className="totals">{rows.map(([i, k, v, money]) => <div key={k} className="trow"><span>{i} {t(k, lang)}</span><b>{money ? '₹' + inr(v) : `${v}/${group.members.length}`}</b></div>)}</div>
      <div className={'cashbox' + (cashView(x.cash).withdraw ? ' out' : '')}><div className="lbl">🏧 {t(cashView(x.cash).withdraw ? 'withdraw' : 'cash', lang)}</div><div className="num xl">₹{inr(cashView(x.cash).amount)}</div></div>
      {unpaid.length > 0 && <div className="flags">⚠ {t('absent', lang)}: {unpaid.join(', ')}</div>}
      <div className="readback">🔊 {say.totals(x)[lang]}</div>
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={quoted('yes', lang)} />
      <button className="yes wide" onClick={lock}>🔒 {t('lock', lang)}</button>
    </section>
  );
}

// ---------------- 7. Records ----------------
function minutes(g: Group, M: MeetingView, l: 'te' | 'en'): string {
  const x = M.totals;
  const loans = M.loans.filter((e) => e.values.decision === 'given').map((e) => `${g.members.find((m) => m.id === e.member)?.name} ₹${inr(Number(e.values.amount))} (${e.values.purpose})`).join(', ') || '-';
  const absent = Object.entries(M.attendance).filter(([, s]) => s === 'absent').map(([id]) => g.members.find((m) => m.id === id)?.name).join(', ') || '-';
  return l === 'te'
    ? `${M.date} న ${g.name} నెలవారీ మీటింగ్ జరిగింది. హాజరు ${x.present}/${g.members.length}. రాని వారు: ${absent}. పొదుపు ₹${inr(x.savings)}, అసలు ₹${inr(x.principal)}, వడ్డీ ₹${inr(x.interest)}, జరిమానాలు ₹${inr(x.fines)}. ఇచ్చిన అప్పులు: ${loans}. ${cashLine(x.cash, 'te')}.`
    : `${g.name} met on ${M.date}. Present ${x.present} of ${g.members.length}. Absent: ${absent}. Savings ₹${inr(x.savings)}, principal ₹${inr(x.principal)}, interest ₹${inr(x.interest)}, fines ₹${inr(x.fines)}. Loans given: ${loans}. ${cashLine(x.cash, 'en')}.`;
}

function Records({ ctx, meetings, verify }: { ctx: Ctx; meetings: MeetingView[]; verify(): Promise<boolean> }) {
  const { group, lang, members, log } = ctx;
  const forced = params.get('member');
  const [pb, setPb] = useState<string | null>(forced ? group.members.find((m) => m.name.toLowerCase() === forced.toLowerCase())?.id ?? null : null);
  const [sel, setSel] = useState<string | null>(meetings.filter((m) => m.locked).at(-1)?.id ?? null);
  const [msg, setMsg] = useState('');
  const [pending, setPending] = useState(false);
  const M = meetings.find((m) => m.id === sel);

  const readPb = (id: string) => { const m = group.members.find((x) => x.id === id)!; const s = members[id]; ctx.speakT(say.balance(m.name, s.savingsTotal, s.loanOutstanding)); };
  const base = () => `${group.name.replace(/\s+/g, '_')}_${M!.date}`;
  const save = (f: File) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); URL.revokeObjectURL(a.href); };
  // one file per tap, so the browser does not block a second download
  const share = async () => {
    if (!M) return;
    const ok = await verify();
    if (!navigator.onLine) { setPending(true); setMsg(t('pendingExport', lang)); return; }
    const csv = new File([toCSV(group, M, ok)], base() + '.csv', { type: 'text/csv' });
    try {
      if (navigator.canShare?.({ files: [csv] })) { await navigator.share({ files: [csv], title: base() }); setPending(false); return; }
    } catch { /* cancelled */ }
    save(csv);
    setPending(false);
  };
  const backup = async () => {
    if (!M) return;
    const ok = await verify();
    save(new File([JSON.stringify({ group, log, chainOk: ok }, null, 1)], base() + '.json', { type: 'application/json' }));
  };
  useEffect(() => { const on = () => pending && setMsg('📶 ' + t('sendFile', lang)); window.addEventListener('online', on); return () => window.removeEventListener('online', on); }, [pending]);

  const onResult = (alts: string[]) => {
    const a = alts.join(' ');
    if (hasCmd(a, 'sendfile')) { share(); return; }
    const r = matchName(a, group.members.map((m) => m.name));
    if (r.best) { const id = group.members.find((m) => m.name === r.best)!.id; setPb(id); readPb(id); }
    else { setMsg(r.close.join(', ')); ctx.speakT(say.closest(r.close)); }
  };

  if (pb) {
    const m = group.members.find((x) => x.id === pb)!;
    const s = members[pb];
    return (
      <section>
        <button className="back" onClick={() => setPb(null)}>← {t('records', lang)}</button>
        <h1>📗 {t('passbook', lang)}</h1>
        <div className="bigname">{m.name}</div>
        <div className="grid2">
          <div className="card"><div className="lbl">💰 {t('savingsTotal', lang)}</div><div className="num xl">₹{inr(s.savingsTotal)}</div></div>
          <div className="card"><div className="lbl">🏦 {t('loanLeft', lang)}</div><div className="num xl">₹{inr(s.loanOutstanding)}</div></div>
        </div>
        <button className="talk" onClick={() => readPb(pb)}><span className="mic">▶</span><span>{t('play', lang)}</span></button>
        <table className="mtable">
          <thead><tr><th>📅</th><th>💰</th><th>📅</th><th>%</th></tr></thead>
          <tbody>{meetings.flatMap((x) => {
            const row = (e: Entry, old: boolean) => { const v = e.values as unknown as TurnValues; return <tr key={e.id} className={old ? 'struck' : ''}><td>{x.date}</td><td>{inr(v.savings)}</td><td>{inr(v.principal)}</td><td>{inr(v.interest)}</td></tr>; };
            const mine = log.filter((e) => e.type === 'turn' && e.member === pb && e.meetingId === x.id);
            const replaced = new Set(mine.map((e) => e.corrects));
            return [...mine.filter((e) => replaced.has(e.id)).map((e) => row(e, true)), ...(x.turns[pb] ? [row(x.turns[pb], false)] : [])];
          })}</tbody>
        </table>
        {log.some((e) => e.member === pb && e.type === 'turn' && e.corrects) && <div className="muted">✎ {t('corrected', lang)}</div>}
      </section>
    );
  }

  return (
    <section>
      <button className="back" onClick={() => ctx.go('home')}>← {t('home', lang)}</button>
      <h1>📒 {t('records', lang)}</h1>
      <div className="row wrap">{meetings.map((x) => <button key={x.id} className={'pill' + (x.id === sel ? ' on' : '')} onClick={() => setSel(x.id)}>{x.date} {x.locked ? '🔒' : '…'}</button>)}</div>
      {M && (
        <>
          <div className={'cashbox' + (cashView(M.totals.cash).withdraw ? ' out' : '')}><div className="lbl">🏧 {t(cashView(M.totals.cash).withdraw ? 'withdraw' : 'cash', lang)}</div><div className="num">₹{inr(cashView(M.totals.cash).amount)}</div></div>
          <h2>📝 {t('minutes', lang)}</h2>
          <p className="minutes">{minutes(group, M, 'te')}</p>
          <p className="minutes">{minutes(group, M, 'en')}</p>
          <button className="primary" onClick={share}>📤 {t('sendFile', lang)} (CSV)</button>
          <button className="secondary" onClick={backup}>💾 {t('jsonBackup', lang)}</button>
        </>
      )}
      {msg && <div className="note">{msg}</div>}
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={quoted('passbook', lang)} />
      <h2>📗 {t('passbook', lang)}</h2>
      <div className="namegrid">{group.members.map((m) => <button key={m.id} className="pill" onClick={() => setPb(m.id)}>{m.name}</button>)}</div>
    </section>
  );
}

