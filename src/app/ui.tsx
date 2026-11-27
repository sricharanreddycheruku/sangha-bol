import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { Lang, Mode } from '../ledger';
import { t } from '../i18n';
import { useDev, type BannerKind, type Ctx, type Screen } from './ctx';
import { str, type StrKey } from '../screens/strings';

// the typed box is closed until "Type" is tapped (always open with the demo tools on)
const TypeBox = createContext<{ open: boolean; toggle(): void }>({ open: false, toggle() {} });
const STEPS: [Screen, string, StrKey][] = [['rollcall', '👥', 'stRoll'], ['turn', '💰', 'stTurns'], ['loan', '🏦', 'stLoans'], ['close', '🔒', 'stClose']];

export function Shell(p: {
  children: React.ReactNode; banners: BannerKind[]; lang: Lang; chainOk: boolean; mode: Mode; setMode(m: Mode): void;
  simText: string; setSimText(s: string): void; runSim(s: string): void; offline?: boolean; top?: React.ReactNode;
  /** no mode switch and typed box (the speech test has its own) */
  bare?: boolean;
  /** pick the voice to use when the phone has none for the group's language */
  onVoice?(l: Lang): void;
  /** set while the sample group is loaded: shows the sample note; onOwn goes to the setup screen */
  onOwn?(): void;
  /** meeting screens get the step bar, a home button and the voice / keypad switch */
  screen?: Screen; onHome?(): void;
}) {
  const [ask, setAsk] = useState(false);
  // the no-voice note can be closed for this visit
  const [hideVoice, setHideVoice] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const dev = useDev();
  const sim = !p.bare && (dev || typeOpen);
  const step = STEPS.findIndex((x) => x[0] === p.screen);
  const text: Record<BannerKind, string> = {
    network: '📶 ' + t('banNetwork', p.lang), mic: '🎤 ' + t('banMic', p.lang), unsupported: '🎤 ' + t('banUnsupported', p.lang),
    storage: '💾 ' + t('banStorage', p.lang), novoice: '🔈 ' + t('banNoVoice', p.lang), saveFail: '⚠ ' + str('saveFail', p.lang),
  };
  return (
    <TypeBox.Provider value={{ open: sim, toggle: () => setTypeOpen((x) => !x) }}>
    <div className={'app' + (sim ? ' withsim' : '') + (sim && !dev ? ' typehint' : '')}>
      {p.top}
      {step >= 0 && (
        <header className="bar">
          {p.onHome && <button className="hbtn" onClick={p.onHome} aria-label={t('home', p.lang)}>🏠</button>}
          <ol className="stepper">{STEPS.map(([s, icon, k], i) => (
            <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
              <span className="si">{i < step ? '✓' : icon}</span><span className="sw">{str(k, p.lang)}</span>
            </li>
          ))}</ol>
          {!p.bare && <button className={'hbtn mode' + (p.mode === 'keypad' ? ' on' : '')} aria-label={t(p.mode === 'voice' ? 'keypad' : 'voice', p.lang)} onClick={() => p.setMode(p.mode === 'voice' ? 'keypad' : 'voice')}>
            {p.mode === 'voice' ? '⌨' : '🎤'}<span>{t(p.mode === 'voice' ? 'keypad' : 'voice', p.lang)}</span>
          </button>}
        </header>
      )}
      {p.onOwn && (
        <div className="sampleban" role="note">
          <span>{str('sampleBanner', p.lang)}</span>
          {!ask && <button className="mini" onClick={() => setAsk(true)}>{str('ownGroup', p.lang)}</button>}
          {ask && (
            <div className="sbask">
              <span>{str('ownAsk', p.lang)}</span>
              <button className="mini" onClick={() => { setAsk(false); p.onOwn!(); }}>✓ {t('yes', p.lang)}</button>
              <button className="mini" onClick={() => setAsk(false)}>{t('cancel', p.lang)}</button>
            </div>
          )}
        </div>
      )}
      {!p.chainOk && <div className="banner red">⚠ {t('banTampered', p.lang)}{p.lang !== 'en' && <small>Records changed outside a meeting</small>}</div>}
      {p.offline && <div className="banner amber" role="status">📴 {str('offline', p.lang)}</div>}
      {p.banners.filter((b) => b !== 'novoice' || !hideVoice).map((b) => (
        <div key={b} className={'banner ' + (b === 'storage' || b === 'saveFail' ? 'red' : 'amber') + (b === 'novoice' ? ' compact' : '')}>
          {b === 'novoice' ? <span>{text[b]}</span> : text[b]}
          {b === 'novoice' && p.onVoice && (
            <div className="row">{(['hi', 'en'] as Lang[]).filter((l) => l !== p.lang).map((l) => <button key={l} className="mini" onClick={() => p.onVoice!(l)}>{t(l === 'hi'
              ? 'voiceHi' : 'voiceEn', p.lang)}</button>)}</div>
          )}
          {b === 'novoice' && <button className="mini x" aria-label={t('dismiss', p.lang)} onClick={() => setHideVoice(true)}>✕</button>}
        </div>
      ))}
      <main>{p.children}</main>
      {sim && <form className="sim" onSubmit={(e) => { e.preventDefault(); p.runSim(p.simText); p.setSimText(''); }}>
        {!dev && <div className="simhint">{str('typeHint', p.lang)}<button type="button" className="mini x" aria-label={t('dismiss', p.lang)} onClick={() => setTypeOpen(false)}>✕</button></div>}
        <input aria-label="simulate speech" placeholder={'⌨ ' + t('typeBox', p.lang)} value={p.simText} onChange={(e) => p.setSimText(e.target.value)} autoFocus={!dev} />
        <button aria-label={t('typeBox', p.lang)}>▶</button>
      </form>}
    </div>
    </TypeBox.Provider>
  );
}

/**
 * The fixed bar at the bottom of a screen: one big mic with a one-line hint, the screen's main action (children),
 * and small Examples / Type buttons. Keypad mode hides the mic; typed text still reaches onTalk through talkRef.
 * two: the screen has a side pane on wide screens, so the bar lines up with the left pane.
 */
export function Dock({ ctx, onTalk, hint, examples, two, children }: {
  ctx: Pick<Ctx, 'listening' | 'lang' | 'talkRef' | 'interim' | 'mode' | 'stopMic' | 'runSim'>; onTalk?: () => void; hint?: React.ReactNode; examples?: string[]; two?: boolean;
  children?: React.ReactNode;
}) {
  const type = useContext(TypeBox);
  const [ex, setEx] = useState(false);
  if (onTalk) ctx.talkRef.current = onTalk;
  const lang = ctx.lang;
  const voice = !!onTalk && ctx.mode === 'voice';
  const tools = !!onTalk && (!!examples?.length || !type.open);
  return (
    <div className={'dock' + (two ? ' two' : '')}>
      <div className="dockin">
        {ex && examples && (
          <div className="exlist" role="group" aria-label={str('examples', lang)}>
            {examples.map((x) => <button key={x} className="pill" onClick={() => { setEx(false); ctx.stopMic(); ctx.runSim(x); }}>“{x}”</button>)}
          </div>
        )}
        {(voice || tools) && (
          <div className="dtop">
            <div className={'dhint' + (ctx.listening ? ' live' : '')} aria-live="polite">
              {voice && (ctx.listening ? <>{t('listening', lang)}<i className="wave"><b /><b /><b /><b /></i>{ctx.interim && <em className="interim">{ctx.interim}</em>}</> : hint)}
            </div>
            {!!examples?.length && <button className={'tbtn' + (ex ? ' on' : '')} aria-expanded={ex} onClick={() => setEx(!ex)}>✨ {str('examples', lang)}</button>}
            {!type.open && <button className="tbtn" onClick={type.toggle}>⌨ {str('typeOpen', lang)}</button>}
          </div>
        )}
        <div className="drow">
          {voice && (
            <button className={'talk' + (ctx.listening ? ' live' : '')} onClick={onTalk} aria-label={t('talk', lang) + (hint ? ' ' + hint : '')}>
              <span className="mic">🎤</span>
            </button>
          )}
          {children && <div className="dact">{children}</div>}
        </div>
      </div>
    </div>
  );
}

/** Short buzz when something is saved, where the phone supports it. */
// Chrome blocks vibrate before the first tap (the ?play demo), and logs an error for it
export const buzz = () => { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(60); } catch { /* not allowed */ } };

/** Same look for every empty list and error note. */
export function Empty({ icon, text, action, onAction }: { icon: string; text: string; action?: string; onAction?(): void }) {
  return (
    <div className="empty" role="status">
      <span className="eic">{icon}</span><span>{text}</span>
      {action && <button className="mini" onClick={onAction}>{action}</button>}
    </div>
  );
}

/** Scrolls just enough that the element sits above the fixed dock (scrollIntoView does not know about the dock). */
export function showAboveDock(el: Element | null) {
  const r = el?.getBoundingClientRect();
  const dock = document.querySelector('.dock')?.getBoundingClientRect();
  const bottom = dock ? dock.top : innerHeight;
  if (r && r.bottom > bottom) window.scrollBy({ top: Math.min(r.bottom - bottom + 8, r.top - 8) });
  else if (r && r.top < 0) window.scrollBy({ top: r.top - 8 });
}

export function Keypad({ value, onChange, onOk, lang, empty }: { value: string; empty?: string; onChange(v: string): void; onOk(): void; lang?: Lang }) {
  // the screens do not pass the language; the page language follows the app language
  const lg = lang ?? ((['te', 'hi', 'en'] as string[]).includes(document.documentElement.lang) ? document.documentElement.lang as Lang : 'en');
  // the ✓ row must not open under the fixed dock on a phone
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => showAboveDock(ref.current), []);
  return (
    <div className="keypad" ref={ref}>
      <div className="kpval">{value ? '₹ ' + value : empty ?? '₹ 0'}</div>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
        <button key={k} className={k === '✓' ? 'ok' : ''} aria-label={k === '⌫' ? str('backspace', lg) : k === '✓' ? t('done', lg) : undefined} onClick={() => (k === '⌫' ? onChange(value.slice(0, -1)) : k === '✓' ? onOk() : onChange((value + k).replace(/^0+/, '')))}>{k}</button>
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
