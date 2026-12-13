import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { onCaps } from '../sarvam';
import { wisprUp } from '../wispr';
import type { Lang, Mode } from '../ledger';
import { t } from '../i18n';
import { useDev, type BannerKind, type Ctx, type Screen } from './ctx';
import { str, type StrKey } from '../screens/strings';
import { speechIn, voicePath, onMicLevel, levelBars, speak, lastHeard, onHeard } from '../speech';
import { vs2 } from '../features/voiceStrings2';
import { textOf } from '../screens/turnLogic';
import VoiceNotice from '../screens/VoiceNotice';
import { Icon, type IconName } from './icons';
import { ui, type UiKey } from './uiStrings';
import { Bi } from './Bi';
import { useOfflineEars } from '../offlineEars';
import { hasPack } from '../voicepack/store';
import { os } from '../features/offlineStrings';
import { gs } from '../features/groupStrings';
export { Bi };
import { LANGS, LANG_NAMES, type Texts } from '../lang';

// the typed box is closed until "Type" is tapped (always open with the demo tools on)
const TypeBox = createContext<{ open: boolean; toggle(): void; dictate(): void }>({ open: false, toggle() {}, dictate() {} });
const STEPS: [Screen, StrKey][] = [['rollcall', 'stRoll'], ['turn', 'stTurns'], ['loan', 'stLoans'], ['close', 'stClose']];
const NOW: StrKey[] = ['nowRoll', 'nowTurn', 'nowLoan', 'nowClose'];

export function Shell(p: {
  children: React.ReactNode; banners: BannerKind[]; lang: Lang; chainOk: boolean; mode: Mode; setMode(m: Mode): void;
  simText: string; setSimText(s: string): void; runSim(s: string): void; offline?: boolean; top?: React.ReactNode;
  /** no mode switch and typed box (the speech test has its own) */
  bare?: boolean;
  /** pick the voice to use when the phone has none for the group's language */
  onVoice?(l: Lang): void;
  onDismiss?(b: BannerKind): void;
  /** meeting screens get the step bar, a home button and the voice / keypad switch */
  screen?: Screen; onHome?(): void;
  /** meeting steps: back to the previous member or step, nothing saved is lost */
  onBack?(): void;
  /** meeting steps: the next member or step; the step bar jumps to any step up to jumpMax */
  onFwd?(): void; onJump?(s: Screen): void; jumpMax?: number;
  /** a status chip shown in the step bar (sync) */
  chip?: React.ReactNode;
  /** meeting steps: switch the language without leaving the step */
  onLang?(l: Lang): void;
  /** English captions under what the phone says (Telugu and Hindi only) */
  captions?: boolean; setCaptions?(v: boolean): void;
  /** the phone tab bar, kept outside main */
  tabs?: React.ReactNode;
  /** a page without the top bar where Alt+M still opens the typed box */
  typeable?: boolean;
}) {
  // the no-voice note can be closed for this visit
  const [hideVoice, setHideVoice] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, [p.screen]);
  const dev = useDev();
  const sim = p.bare ? !!p.typeable && typeOpen : dev || typeOpen;
  // a dictation tool (Wispr Flow, a keyboard mic) drops a whole phrase in at once; such a burst is sent after a short pause.
  // Typing one letter at a time never starts it, and the read-back still waits for a yes before anything is saved.
  const burst = useRef<{ timer?: number; text: string }>({ text: '' });
  const send = (x: string) => { clearTimeout(burst.current.timer); burst.current.timer = undefined; if (x.trim()) p.runSim(x); p.setSimText(''); };
  const typed = (v: string) => {
    const grew = v.length - p.simText.length;
    p.setSimText(v);
    burst.current.text = v;
    if (grew < 4 && !burst.current.timer) return;
    clearTimeout(burst.current.timer);
    burst.current.timer = window.setTimeout(() => send(burst.current.text), 1200);
  };
  useEffect(() => () => clearTimeout(burst.current.timer), []);
  // Alt+M on any screen: the typed box opens with the cursor in it, ready for Wispr Flow (or any dictation) to fill
  const dictate = () => { setTypeOpen(true); window.setTimeout(() => simRef.current?.querySelector('input')?.focus(), 50); };
  useEffect(() => {
    if (p.bare && !p.typeable) return;
    const key = (e: KeyboardEvent) => { if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyM') { e.preventDefault(); dictate(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [p.bare, p.typeable]);
  // the dock sits on top of the typed box, so it needs the box's real height (the hint lines wrap differently per language)
  const simRef = useRef<HTMLFormElement>(null);
  const [simH, setSimH] = useState(0);
  useEffect(() => {
    const el = simRef.current;
    if (!sim || !el || typeof ResizeObserver === 'undefined') { setSimH(0); return; }
    const ro = new ResizeObserver(() => setSimH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [sim]);
  const step = STEPS.findIndex((x) => x[0] === p.screen);
  const mainRef = useRef<HTMLElement>(null);
  const prevScreen = useRef(p.screen);
  useEffect(() => {
    if (p.screen === prevScreen.current) return;
    prevScreen.current = p.screen;
    window.scrollTo(0, 0);
    requestAnimationFrame(() => {
      const target = mainRef.current?.querySelector<HTMLElement>('h1, .bigname');
      if (target) {
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      } else {
        mainRef.current?.focus({ preventScroll: true });
      }
    });
  }, [p.screen]);
  // the sticky top bar's height, so a turn's member name can stick just under it
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = topRef.current;
    const root = document.documentElement.style;
    if (!el || typeof ResizeObserver === 'undefined') { root.removeProperty('--toph'); return; }
    const ro = new ResizeObserver(() => root.setProperty('--toph', (getComputedStyle(el).position === 'sticky' ? el.offsetHeight : 0) + 'px'));
    ro.observe(el);
    return () => { ro.disconnect(); root.removeProperty('--toph'); };
  }, [p.screen, !!p.top]);
  // recorded prompts or the Sarvam voice still speak, so the no-voice note is one quiet line
  const quiet = voicePath(p.lang) !== 'browser';
  const text: Record<BannerKind, string> = {
    network: t('banNetwork', p.lang), mic: t('banMic', p.lang), unsupported: t('banUnsupported', p.lang),
    storage: t('banStorage', p.lang), novoice: t('banNoVoice', p.lang), saveFail: str('saveFail', p.lang),
    booksChanged: ui('booksChanged', p.lang), groupAdded: gs('added', p.lang),
  };
  return (
    <TypeBox.Provider value={{ open: sim, toggle: () => setTypeOpen((x) => !x), dictate }}>
    <div className={'app' + (sim ? ' withsim' : '') + (sim && !dev ? ' typehint' : '') + (p.screen === 'live' ? ' live-shell' : '')} style={simH ? { ['--simh' as string]: simH + 'px' } : undefined}>
      {(p.top || step >= 0) && (
        <div className="topstick" ref={topRef}>
          {p.top}
          {step >= 0 && (
            <header className="bar">
              {p.onHome && <button className="hbtn" onClick={p.onHome} aria-label={t('home', p.lang)}><Icon name="home" size={22} /></button>}
              <ol className="stepper">{STEPS.map(([s, k], i) => (
                <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
                  <button disabled={!p.onJump || i === step || i > (p.jumpMax ?? 0)} onClick={() => p.onJump?.(s)}>
                    <span className="si" aria-hidden="true">{i < step ? <Icon name="check" size={14} /> : i + 1}</span><span className="sw">{str(k, p.lang)}</span>
                  </button>
                </li>
              ))}</ol>
              {p.chip}
              {p.setCaptions && p.lang !== 'en' && <button className={'hbtn cc' + (p.captions ? ' on' : '')} aria-pressed={!!p.captions} aria-label={t('captions', p.lang)} title={t('captions', p.lang)}
                onClick={() => p.setCaptions!(!p.captions)}><span className="ccmark" aria-hidden="true">CC</span>{ui('ccLbl', p.lang)}</button>}
              {!p.bare && <button className={'hbtn mode' + (p.mode === 'keypad' ? ' on' : '')} aria-label={t(p.mode === 'voice' ? 'keypad' : 'voice', p.lang)} onClick={() => p.setMode(p.mode === 'voice' ? 'keypad' : 'voice')}>
                <Icon name={p.mode === 'voice' ? 'keyboard' : 'mic'} size={22} /><span className="mlbl">{t(p.mode === 'voice' ? 'keypad' : 'voice', p.lang)}</span>
              </button>}
            </header>
          )}
        </div>
      )}
      {step >= 0 && (
        <nav className="navrow" aria-label={t('meeting', p.lang)}>
          {(p.onBack || p.onFwd) && <button className="secondary" disabled={!p.onBack} aria-label={str('back', p.lang)} onClick={p.onBack}><Icon name="back" size={18} /> {str('back', p.lang)}</button>}
          <b className="navstep">{str('stepOf', p.lang, { n: step + 1 })}</b>
          {p.onLang && <select className="langsel" value={p.lang} aria-label={t('language', p.lang)} onChange={(e) => p.onLang!(e.target.value as Lang)}>
            {LANGS.map((l) => <option key={l} value={l} lang={l === 'od' ? 'or' : l}>{LANG_NAMES[l]}</option>)}
          </select>}
          {(p.onBack || p.onFwd) && <button className="secondary" disabled={!p.onFwd} aria-label={str('fwd', p.lang)} onClick={p.onFwd}>{str('fwd', p.lang)} <Icon name="fwd" size={18} /></button>}
        </nav>
      )}
      {step >= 0 && <div className="now">{str(NOW[step], p.lang)}</div>}
      {p.screen !== 'live' && !p.chainOk && <div className="banner red" role="alert"><Icon name="alert" /> {t('banTampered', p.lang)}</div>}
      {p.screen !== 'live' && p.offline && <OfflineBanner lang={p.lang} />}
      {p.screen !== 'live' && p.banners.filter((b) => b !== 'novoice' || (!hideVoice && (!p.screen || p.screen === 'home' || p.screen === 'setup'))).map((b) => (
        <div key={b} role={b === 'novoice' ? 'status' : 'alert'} className={'banner ' + (b === 'storage' || b === 'saveFail' || b === 'booksChanged' ? 'red' : b === 'novoice' && quiet ? 'quiet' : 'amber') + (b === 'novoice' ? ' compact' : '')}>
          {b === 'novoice' ? <span>{quiet ? str('noVoiceQuiet', p.lang) : text[b]}</span> : <><Icon name="alert" /> <span>{text[b]}</span></>}
          {b === 'novoice' && p.onVoice && (
            <div className="row">{(['hi', 'en'] as Lang[]).filter((l) => l !== p.lang).map((l) => <button key={l} className="mini" onClick={() => p.onVoice!(l)}>{t(l === 'hi'
              ? 'voiceHi' : 'voiceEn', p.lang)}</button>)}</div>
          )}
          {b === 'novoice' && <button className="mini x" aria-label={t('dismiss', p.lang)} onClick={() => setHideVoice(true)}><Icon name="x" size={18} /></button>}
          {(b === 'saveFail' || b === 'booksChanged') && p.onDismiss && <button className="mini x" aria-label={t('dismiss', p.lang)} onClick={() => p.onDismiss!(b)}><Icon name="x" size={18} /></button>}
        </div>
      ))}
      <main ref={mainRef} tabIndex={-1}>{p.children}</main>
      {p.tabs}
      {sim && <form ref={simRef} className="sim" onSubmit={(e) => { e.preventDefault(); send(p.simText); }}>
        {!dev && <div className="simhint">{str('typeHint', p.lang)}<button type="button" className="mini x" aria-label={t('dismiss', p.lang)} onClick={() => setTypeOpen(false)}><Icon name="x" size={18} /></button></div>}
        <div className="simhint dictate">{ui('dictateLbl', p.lang)}</div>
        <input aria-label={t('typeBox', p.lang)} placeholder={t('typeBox', p.lang)} value={p.simText} onChange={(e) => typed(e.target.value)} autoFocus={!dev} />
        <button aria-label={t('typeBox', p.lang)}><Icon name="fwd" size={22} /></button>
      </form>}
    </div>
    </TypeBox.Provider>
  );
}

const EAR: Lang[] = ['te', 'hi', 'en'];
/**
 * The one language control: Telugu, Hindi and English with a speaker each (a tap says a line in that language and switches to it,
 * for a secretary who chooses by ear), then a list with the other seven.
 */
export function LangByEar({ lang, onPick }: { lang: Lang; onPick(l: Lang): void }) {
  const other = !EAR.includes(lang);
  return (
    <div className="row ear" role="group" aria-label={ui('earLbl', lang)}>{EAR.map((l) => (
      <button key={l} type="button" lang={l} className={'pill' + (l === lang ? ' on' : '')} aria-pressed={l === lang} data-ear={l}
        onClick={() => { speak(Object.fromEntries(LANGS.map((x) => [x, ui('earSay', l)])) as Texts, l, l); onPick(l); }}>
        <Icon name="speaker" size={16} /><span>{LANG_NAMES[l]}</span></button>
    ))}
      <select className={'langpick' + (other ? ' on' : '')} aria-label={ui('langMore', lang)} title={ui('langMore', lang)} value={other ? lang : ''} onChange={(e) => { if (e.target.value) onPick(e.target.value as Lang); }}>
        {!other && <option value="">+{LANGS.length - EAR.length}</option>}
        {LANGS.filter((l) => !EAR.includes(l)).map((l) => <option key={l} value={l} lang={l === 'od' ? 'or' : l}>{LANG_NAMES[l]}</option>)}
      </select>
    </div>
  );
}

/** First visit in a browser that is neither English nor Hindi: the three names are said aloud and one tap picks. */
export function FirstLang({ onPick }: { onPick(l: Lang): void }) {
  const ls: Lang[] = ['te', 'hi', 'en'];
  useEffect(() => {
    // each name in its own voice, one after another; a language the phone cannot speak is skipped
    const say = (i: number) => { if (i < ls.length) speak(Object.fromEntries(LANGS.map((x) => [x, ui('earLbl', ls[i])])) as Texts, ls[i], ls[i], undefined, () => say(i + 1)); };
    say(0);
  }, []);
  return (
    <div className="firstlang" role="dialog" aria-modal="true" aria-label={ls.map((l) => ui('earLbl', l)).join(' / ')}>
      <div className="card">{ls.map((l) => (
        <button key={l} type="button" lang={l} className="pill big" data-firstlang={l}
          onClick={() => { speak(Object.fromEntries(LANGS.map((x) => [x, ui('earSay', l)])) as Texts, l, l); onPick(l); }}>
          <Icon name="speaker" size={18} /> {LANG_NAMES[l]}</button>
      ))}</div>
    </div>
  );
}

/** Five bars that follow the mic level while it listens, so the secretary can see the phone hears her. */
export function MicLevel() {
  const [n, setN] = useState(0);
  useEffect(() => onMicLevel((v) => setN(levelBars(v))), []);
  return <i className="lvl" data-level={n} aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <b key={i} className={i <= n ? 'on' : ''} />)}</i>;
}

/** The words the phone took from the last answer, on one line above the mic, so a mishearing is seen before the yes. */
function Heard({ lang }: { lang: Lang }) {
  const [text, setText] = useState(lastHeard);
  useEffect(() => onHeard(() => setText(lastHeard())), []);
  if (!text) return null;
  return (
    <div className="heard" data-testid="heard" role="status" lang={lang}
      title={vs2('heardNo', lang)}
      style={{ display: 'block', minHeight: 0, width: 'auto', margin: '0 0 4px', padding: '1px 10px', borderRadius: 10, background: '#fff8e1', border: '1px solid #e0a800', color: '#222', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 17, lineHeight: 1.25 }}>
      <small style={{ fontSize: 13, fontWeight: 600, opacity: 0.8 }}>{vs2('heardLbl', lang)}: </small>
      <b style={{ fontWeight: 750 }}>“{text}”</b>
    </div>
  );
}

/**
 * The fixed bar at the bottom of a screen: one big mic with a one-line hint, the screen's main action (children),
 * and small Examples / Type buttons. Keypad mode hides the mic; typed text still reaches onTalk through talkRef.
 * two: the screen has a side pane on wide screens, so the bar lines up with the left pane.
 */
export function Dock({ ctx, onTalk, hint, examples, two, phase, more, children }: {
  ctx: Pick<Ctx, 'listening' | 'lang' | 'talkRef' | 'interim' | 'mode' | 'stopMic' | 'runSim' | 'sending' | 'missed'> & Partial<Pick<Ctx, 'pauseMic' | 'paused'>> & { caption?: string }; onTalk?: () => void; hint?: React.ReactNode; examples?: string[]; two?: boolean;
  /** what the screen waits for, shown on the voice state strip: a yes to save, or the line just saved */
  phase?: 'confirm' | 'saved';
  /** three controls only (mic, the main action, More): No, examples and Type wait behind More */
  more?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const type = useContext(TypeBox);
  // the Wispr Flow button shows only when the server has a Wispr key; Alt+M still opens the typed box
  const [, setCapsN] = useState(0);
  useEffect(() => onCaps(() => setCapsN((n) => n + 1)), []);
  const wispr = wisprUp();
  const [ex, setEx] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const compact = more !== undefined;
  const dactRef = useRef<HTMLDivElement>(null);
  const dactAt = useRef(0);
  const inRef = useRef<HTMLDivElement>(null);
  // screens pad their bottom by the dock's real height, so nothing hides under it
  useEffect(() => {
    const el = inRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement.style;
    const ro = new ResizeObserver(() => root.setProperty('--dockh', el.offsetHeight + 'px'));
    ro.observe(el);
    return () => { ro.disconnect(); root.removeProperty('--dockh'); };
  }, []);
  useEffect(() => {
    if (!dactAt.current || Date.now() - dactAt.current > 1500) { dactAt.current = 0; return; }
    const ae = document.activeElement as HTMLElement | null;
    if (ae === document.body || ae?.classList.contains('no')) {
      const box = dactRef.current;
      const target = box?.querySelector<HTMLElement>('button.primary:not(:disabled)')
        ?? box?.querySelector<HTMLElement>('button.yes:not(:disabled)')
        ?? box?.querySelector<HTMLElement>('button:not(:disabled)');
      target?.focus({ preventScroll: true });
      dactAt.current = 0;
    }
  });
  if (onTalk) ctx.talkRef.current = onTalk;
  const lang = ctx.lang;
  const voice = !!onTalk && ctx.mode === 'voice';
  const tools = !compact && !!onTalk && (!!examples?.length || !type.open);
  const mic = ctx.sending ? 'sending' : ctx.listening ? 'listening' : ctx.missed ? 'missed' : 'ready';
  // the strip says the state in words big enough to read across the room
  const vs = mic !== 'ready' ? mic : phase ?? 'ready';
  const vsKey: Record<typeof vs, UiKey> = { ready: 'vsReady', listening: 'vsListening', sending: 'vsChecking', missed: 'vsMissed', confirm: 'vsConfirm', saved: 'vsSaved' };
  const talk = voice && (
    <button className={'talk' + (ctx.listening ? ' live' : '')} onClick={() => { if (!ctx.listening) { if (!speechIn.listening) onTalk?.(); } else if (!speechIn.fresh && !speechIn.done()) ctx.stopMic(); }}
      aria-label={ctx.listening ? str('micDone', lang) : ctx.missed ? str('missHint', lang) : t('talk', lang) + (hint ? ' ' + textOf(hint) : '')}>
      <span className="mic" aria-hidden="true"><Icon name="mic" size={30} /></span>
    </button>
  );
  return (
    <div className={'dock' + (two ? ' two' : '')} data-mic-state={mic}>
      <div className="dockin" ref={inRef}>
        {voice && <VoiceNotice lang={lang} />}
        {ctx.caption && <div className="ccap" lang="en" role="status">{ctx.caption}</div>}
        {voice && <Heard lang={lang} />}
        {ex && examples && (
          <div className="exlist" role="group" aria-label={str('examples', lang)}>
            {examples.map((x) => <button key={x} className="pill" onClick={() => { setEx(false); ctx.stopMic(); ctx.runSim(x); }}>“{x}”</button>)}
          </div>
        )}
        {!compact && (voice || tools) && (
          <div className={'dtop' + (children ? '' : ' solo')}>
            {!children && talk}
            <div className={'dhint vs-' + (voice ? vs : 'off') + (ctx.listening || ctx.sending ? ' live' : '')} aria-live="polite">
              {voice && <span className="vstate"><i className="vsdot" aria-hidden="true">{vs === 'saved' && <Icon name="check" size={14} />}</i>{ui(vsKey[vs], lang)}
                {ctx.listening ? <MicLevel /> : ctx.sending && <i className="wave" aria-hidden="true"><b /><b /><b /><b /></i>}</span>}
              {voice && (ctx.listening || ctx.sending ? ctx.interim && <em className="interim">{ctx.interim}</em>
                : ctx.missed ? <span className="dwarn" role="alert">{str('missHint', lang)}</span> : ctx.paused ? <span className="dpaused"><Icon name="pause" size={16} /> {t('micPaused', lang)}</span> : hint && <span className="dsay">{hint}</span>)}
            </div>
            {voice && (ctx.listening || ctx.sending) && <button className="tbtn stopbtn" data-testid="mic-stop" aria-label={t('micStop', lang)} onClick={ctx.pauseMic ?? ctx.stopMic}><Icon name="stop" size={16} /> {t('micStop', lang)}</button>}
            {!!examples?.length && <button className={'tbtn' + (ex ? ' on' : '')} aria-expanded={ex} aria-label={str('examples', lang)} onClick={() => setEx(!ex)}>{str('examples', lang)}</button>}
            {!type.open && <button className="tbtn" aria-expanded={type.open} aria-label={t('typeBox', lang)} onClick={type.toggle}><Icon name="keyboard" size={16} /> <Bi text={str('typeOpen', lang)} en={str('typeOpen', 'en')} lang={lang} /></button>}
            {!type.open && wispr && <button className="tbtn flowb" data-flow aria-keyshortcuts="Alt+M" aria-label={ui('dictateLbl', lang)} title={ui('dictateLbl', lang)} onClick={type.dictate}>Wispr Flow <kbd>Alt+M</kbd></button>}
          </div>
        )}
        {compact && moreOpen && (
          <div className="dmore" role="group" aria-label={str('more', lang)} onClick={() => setMoreOpen(false)}>
            {more}
            {!!examples?.length && <button className={'tbtn' + (ex ? ' on' : '')} aria-expanded={ex} onClick={() => setEx(!ex)}>{str('examples', lang)}</button>}
            {!type.open && <button className="tbtn" aria-label={t('typeBox', lang)} onClick={type.toggle}><Icon name="keyboard" size={16} /> <Bi text={str('typeOpen', lang)} en={str('typeOpen', 'en')} lang={lang} /></button>}
            {!type.open && wispr && <button className="tbtn flowb" data-flow aria-keyshortcuts="Alt+M" aria-label={ui('dictateLbl', lang)} title={ui('dictateLbl', lang)} onClick={type.dictate}>Wispr Flow <kbd>Alt+M</kbd></button>}
          </div>
        )}
        {compact && voice && (
          <div className="dtop solo">
            <div className={'dhint vs-' + vs + (ctx.listening || ctx.sending ? ' live' : '')} aria-live="polite">
              <span className="vstate"><i className="vsdot" aria-hidden="true">{vs === 'saved' && <Icon name="check" size={14} />}</i>{ui(vsKey[vs], lang)}
                {ctx.listening ? <MicLevel /> : ctx.sending && <i className="wave" aria-hidden="true"><b /><b /><b /><b /></i>}</span>
              {ctx.listening || ctx.sending ? ctx.interim && <em className="interim">{ctx.interim}</em>
                : ctx.missed ? <span className="dwarn" role="alert">{str('missHint', lang)}</span> : ctx.paused ? <span className="dpaused"><Icon name="pause" size={16} /> {t('micPaused', lang)}</span> : hint && <span className="dsay">{hint}</span>}
            </div>
            {(ctx.listening || ctx.sending) && <button className="tbtn stopbtn" data-testid="mic-stop" aria-label={t('micStop', lang)} onClick={ctx.pauseMic ?? ctx.stopMic}><Icon name="stop" size={16} /> {t('micStop', lang)}</button>}
          </div>
        )}
        {(children || compact) && (
          <div className="drow">
            {talk}
            <div className="dact" ref={dactRef} onClickCapture={() => { dactAt.current = Date.now(); }}>{children}</div>
            {compact && <button className={'tbtn moreb' + (moreOpen ? ' on' : '')} data-more aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>{str('more', lang)}</button>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Phone bottom tabs on Home, Records and Reports; meeting steps have their own step bar and dock instead. */
export type Tab = 'home' | 'meeting' | 'records' | 'reports';
export function TabBar({ lang, screen, reportsLabel, onTab }: { lang: Lang; screen: Screen; reportsLabel: string; onTab(t: Tab): void }) {
  const tabs: [Tab, IconName, string][] = [['home', 'home', t('home', lang)], ['meeting', 'users', t('meeting', lang)], ['records', 'book', t('records', lang)], ['reports', 'chart', reportsLabel]];
  return (
    <nav className="tabbar" aria-label={t('home', lang)}>{tabs.map(([k, icon, label]) => (
      <button key={k} data-tab={k} className={k === screen ? 'on' : ''} aria-current={k === screen ? 'page' : undefined} onClick={() => onTab(k)}>
        <Icon name={icon} size={22} /><span>{label}</span>
      </button>
    ))}</nav>
  );
}

/** Short buzz when something is saved, where the phone supports it. */
// Chrome blocks vibrate before the first tap (the ?play demo), and logs an error for it
export const buzz = () => { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(60); } catch { /* not allowed */ } };

/** Same look for every empty list and error note. */
export function Empty({ icon, text, action, onAction }: { icon: IconName; text: string; action?: string; onAction?(): void }) {
  return (
    <div className="empty" role="status">
      <span className="eic"><Icon name={icon} size={28} /></span><span>{text}</span>
      {action && <button className="mini" onClick={onAction}>{action}</button>}
    </div>
  );
}

/** Scrolls just enough that the element sits above the fixed dock and below any sticky bar. */
export function showAboveDock(el: Element | null) {
  const r = el?.getBoundingClientRect();
  if (!r) return;
  const dock = document.querySelector('.dock')?.getBoundingClientRect();
  const topEl = document.querySelector('.topstick');
  const topRect = topEl?.getBoundingClientRect();
  const top = topEl && topRect && getComputedStyle(topEl).position === 'sticky' ? topRect.bottom + 6 : 8;
  const bottom = dock ? dock.top : innerHeight;
  if (r.bottom > bottom) window.scrollBy({ top: Math.min(r.bottom - bottom + 8, Math.max(0, r.top - top)) });
  else if (r.top < top) window.scrollBy({ top: r.top - top });
}

export function Keypad({ value, onChange, onOk, lang, empty }: { value: string; empty?: string; onChange(v: string): void; onOk(): void; lang?: Lang }) {
  // the screens do not pass the language; the page language follows the app language
  const lg = lang ?? ((['te', 'hi', 'en'] as string[]).includes(document.documentElement.lang) ? document.documentElement.lang as Lang : 'en');
  // the OK row must not open under the fixed dock on a phone
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => showAboveDock(ref.current), []);
  // a laptop keyboard works too: digits, Backspace and Enter, unless a text box has the focus
  const live = useRef({ value, onChange, onOk });
  live.current = { value, onChange, onOk };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable))) return;
      const k = live.current;
      if (/^[0-9]$/.test(e.key)) { e.preventDefault(); k.onChange((k.value + e.key).replace(/^0+/, '')); }
      else if (e.key === 'Backspace') { e.preventDefault(); k.onChange(k.value.slice(0, -1)); }
      else if (e.key === 'Enter') { e.preventDefault(); k.onOk(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    <div className="keypad" ref={ref} role="group" aria-label={t('keypad', lg)}>
      <div className="kpval">{value ? '₹ ' + value : empty ?? '₹ 0'}</div>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'].map((k) => (
        <button key={k} className={k === 'ok' ? 'ok' : ''} aria-label={k === 'del' ? str('backspace', lg) : k === 'ok' ? t('done', lg) : undefined} onClick={() => (k === 'del' ? onChange(value.slice(0, -1)) : k === 'ok' ? onOk() : onChange((value + k).replace(/^0+/, '')))}>{k === 'del' ? <Icon name="backspace" size={26} /> : k === 'ok' ? <Icon name="check" size={26} /> : k}</button>
      ))}
    </div>
  );
}

/** Shown instead of the app where the browser has no crypto.subtle (plain http on a non-localhost address). */
export function HttpsNote() {
  const langs: Lang[] = ['te', 'hi', 'en'];
  return (
    <div className="app"><main><section className="httpsnote" role="alert">
      {langs.map((l) => <div key={l}><h1 lang={l}>{str('httpsTitle', l)}</h1><p lang={l}>{str('httpsBody', l)}</p></div>)}
    </section></main></div>
  );
}

/** No internet: says the mic still works when the phone can hear on its own, else points to the keypad and the pack. */
function OfflineBanner({ lang }: { lang: Lang }) {
  const ears = useOfflineEars(lang);
  return (
    <div className="banner amber" role="status" data-ears={ears ?? 'none'}>
      <Icon name="offline" /> {ears ? os('banner', lang) : t('offlineVoice', lang) + (hasPack(lang) ? ' ' + os('getHint', lang) : '')}
    </div>
  );
}

/** A tap always listens for a command; a second tap on the same listen stops it. An ear the app opened by itself is taken over. */
export const micTap = (ctx: Ctx, listen: () => void) => { if (ctx.listening && !ctx.micAuto()) ctx.stopMic(); else listen(); };

/** The small corner mic on pages with no voice step of their own: says where to go, or asks about the group. */
export function PageMic({ ctx }: { ctx: Ctx }) {
  return <div className="page-mic">
    {ctx.interim && <span role="status">{ctx.interim}</span>}
    <button className={ctx.listening ? 'on' : ''} aria-label={t('talk', ctx.lang)} aria-pressed={ctx.listening} onClick={() => micTap(ctx, () => ctx.talkRef.current?.())}><Icon name="mic" size={28} /></button>
  </div>;
}
