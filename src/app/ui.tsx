import { useState } from 'react';
import type { Lang, Mode } from '../ledger';
import { t } from '../i18n';
import type { BannerKind, Ctx } from './ctx';
import { str } from '../screens/strings';

export function Shell(p: {
  children: React.ReactNode; banners: BannerKind[]; lang: Lang; chainOk: boolean; mode: Mode; setMode(m: Mode): void;
  simText: string; setSimText(s: string): void; runSim(s: string): void; offline?: boolean; top?: React.ReactNode;
  /** no mode switch and typed box (the speech test has its own) */
  bare?: boolean;
  /** pick the voice to use when the phone has none for the group's language */
  onVoice?(l: Lang): void;
  /** set while the sample group is loaded: shows the sample note; onOwn goes to the setup screen */
  onOwn?(): void;
}) {
  const [ask, setAsk] = useState(false);
  // the no-voice note can be closed for this visit
  const [hideVoice, setHideVoice] = useState(false);
  const text: Record<BannerKind, string> = {
    network: '📶 ' + t('banNetwork', p.lang), mic: '🎤 ' + t('banMic', p.lang), unsupported: '🎤 ' + t('banUnsupported', p.lang),
    storage: '💾 ' + t('banStorage', p.lang), novoice: '🔈 ' + t('banNoVoice', p.lang), saveFail: '⚠ ' + str('saveFail', p.lang),
  };
  return (
    <div className="app">
      {p.top}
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
      {!p.bare && <div className="modebar">
        <button className={p.mode === 'voice' ? 'on' : ''} onClick={() => p.setMode('voice')}>🎤 {t('voice', p.lang)}</button>
        <button className={p.mode === 'keypad' ? 'on' : ''} onClick={() => p.setMode('keypad')}>⌨ {t('keypad', p.lang)}</button>
      </div>}
      {!p.bare && <form className="sim" onSubmit={(e) => { e.preventDefault(); p.runSim(p.simText); p.setSimText(''); }}>
        <input aria-label="simulate speech" placeholder={'⌨ ' + t('typeBox', p.lang)} value={p.simText} onChange={(e) => p.setSimText(e.target.value)} />
        <button aria-label={t('typeBox', p.lang)}>▶</button>
      </form>}
    </div>
  );
}

/** onSample adds a small "Try a sample" button under Talk; the screen decides which phrase it sends. */
export function TalkButton({ ctx, onTalk, label, onSample }: { ctx: Pick<Ctx, 'listening' | 'lang' | 'talkRef' | 'interim'>; onTalk(): void; label?: string; onSample?(): void }) {
  ctx.talkRef.current = onTalk;
  return (
    <>
      <button className={'talk' + (ctx.listening ? ' live' : '')} onClick={onTalk} aria-live="polite" aria-label={t('talk', ctx.lang) + (label ? ' ' + label : '')}>
        <span className="mic">🎤</span>
        <span>
          {ctx.listening ? t('listening', ctx.lang) : label ?? t('talk', ctx.lang)}
          {ctx.listening && <i className="wave"><b /><b /><b /><b /></i>}
          {ctx.listening && ctx.interim && <small className="interim">{ctx.interim}</small>}
        </span>
      </button>
      {onSample && <button className="mini sample" onClick={onSample}>✨ {str('trySample', ctx.lang)}</button>}
    </>
  );
}

/** Short buzz when something is saved, where the phone supports it. */
export const buzz = () => { try { navigator.vibrate?.(60); } catch { /* not allowed */ } };

/** Same look for every empty list and error note. */
export function Empty({ icon, text, action, onAction }: { icon: string; text: string; action?: string; onAction?(): void }) {
  return (
    <div className="empty" role="status">
      <span className="eic">{icon}</span><span>{text}</span>
      {action && <button className="mini" onClick={onAction}>{action}</button>}
    </div>
  );
}

export function Keypad({ value, onChange, onOk, lang }: { value: string; onChange(v: string): void; onOk(): void; lang?: Lang }) {
  // the screens do not pass the language; the page language follows the app language
  const lg = lang ?? ((['te', 'hi', 'en'] as string[]).includes(document.documentElement.lang) ? document.documentElement.lang as Lang : 'en');
  return (
    <div className="keypad">
      <div className="kpval">₹ {value || '0'}</div>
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
