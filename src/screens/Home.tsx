import { useEffect, useState } from 'react';
import { expectedFor, owedOf, type Lang, type MeetingView } from '../ledger';
import { parseSynonymLines } from '../parser';
import { voiceRoute } from '../app/voice-route';
import { t, say, cashLine, quoted, hint } from '../i18n';
import type { Settings } from '../store';
import type { Ctx } from '../app/ctx';
import { Dock } from '../app/ui';
import { useDev, setDev } from '../app/ctx';
import { listVoices, getVoiceChoice, setVoiceChoice, onVoicesChanged, voicePath, micPath } from '../speech';
import { VOICE_PATH_TEXT, onCaps } from '../sarvam';
import { rt } from '../reports/strings';
import { str } from './strings';
import { stepPhrases } from '../app/samples';
import { SyncPanel } from '../app/SyncPanel';
import CloudConsent from '../app/CloudConsent';
import LocalSpeech from '../app/LocalSpeech';
import { localOnly, onLocalOnly } from '../local-speech.mjs';
import { cancelSpeech } from '../speech';

export default function Home({ ctx, meetings, chainOk, covered, settings, onInstall, onStart, onSettings, onLang, onTamper, onReset, onPlay }: {
  ctx: Ctx; meetings: MeetingView[]; chainOk: boolean; covered: boolean; settings: Settings; onInstall?(): void; onStart(): void; onSettings(s: Settings): void; onLang(l: Lang): void;
  onTamper(): Promise<boolean>; onReset(): Promise<void>; onPlay?(): void;
}) {
  const { lang, group, meeting } = ctx;
  const [showSet, setShowSet] = useState(false);
  const [syn, setSyn] = useState(settings.synonyms);
  const [demoMsg, setDemoMsg] = useState('');
  const [synMsg, setSynMsg] = useState('');
  const [which, setWhich] = useState<string[]>([]);
  const [tips, setTips] = useState(false);
  const dev = useDev();
  const [, refreshLocal] = useState(0);
  useEffect(() => onLocalOnly(() => refreshLocal(n => n+1)), []);
  const [voice, setVoice] = useState(getVoiceChoice(lang) ?? 'auto');
  const [, setVt] = useState(0);
  useEffect(() => onVoicesChanged(() => setVt((n) => n + 1)), []);
  useEffect(() => onCaps(() => setVt((n) => n + 1)), []);
  useEffect(() => setVoice(getVoiceChoice(lang) ?? 'auto'), [lang]);
  const voices = listVoices(lang);
  // the tips wait behind the ? button so Start meeting stays in view; ?tips opens them
  useEffect(() => { if (new URLSearchParams(location.search).has('tips')) setTips(true); }, []);
  const [miss, setMiss] = useState('');
  const onResult = (alts: string[]) => {
    setMiss(''); setWhich([]);
    const route = voiceRoute(alts, group.members.map(m => m.name), 'home');
    if (route.kind === 'start') { if (meeting) resume(); else if (chainOk) onStart(); return; }
    if (route.kind === 'member') { ctx.openPassbook(group.members.find(m => m.name === route.names[0])?.id ?? null); return; }
    if (route.kind === 'choose') {
      if (!route.names.length) { ctx.openPassbook(null); return; }
      setWhich(route.names);
      const q = say.closest(route.names);
      ctx.speakT({ te: t('whichOne', 'te') + ' ' + q.te, hi: t('whichOne', 'hi') + ' ' + q.hi, en: t('whichOne', 'en') + ' ' + q.en });
      return;
    }
    setMiss(str('voiceRouteRetry', lang)); ctx.speakT(say.again());
  };
  const resume = () => ctx.go(ctx.session?.step === 'turns' ? 'turn' : ctx.session?.step === 'loans' ? 'loan' : ctx.session?.step === 'close' ? 'close' : 'rollcall');
  const past = meetings.filter((m) => m.locked).reverse();
  // the turn example uses a member who has a loan, so it shows all three amounts
  const loanee = group.members.find((x) => ctx.members[x.id] && owedOf(ctx.members[x.id]) > 0);
  const ph = stepPhrases(lang, loanee ? expectedFor(group, ctx.members[loanee.id]) : undefined, group.members[0]?.name);
  const tryIt = (x: string) => { ctx.stopMic(); ctx.runSim(x); };
  return (
    <section className="screen two home">
      <div className="pane">
        <div className="row langsw">{(['te', 'hi', 'en'] as Lang[]).map((x) => <button key={x} className={'pill' + (x === lang ? ' on' : '')}
          aria-pressed={x === lang} onClick={() => onLang(x)}>{{ te: 'తెలుగు', hi: 'हिंदी', en: 'English' }[x]}</button>)}
          <button className="pill help" aria-expanded={tips} aria-label={str('help', lang)} onClick={() => setTips(!tips)}>?</button></div>
        <h1 className="gname">{group.name}</h1>
        <div className={'chain ' + (chainOk ? 'ok' : 'bad')}>{chainOk ? '🔒 ' + (!covered && ctx.log.some((e) => e.type === 'start') ? str('booksOpenNot', lang) : t('chainOk', lang)) : '⚠ ' + t('banTampered', lang)}
          {ctx.log.length > 0 && ' · ' + (ctx.log.length === 1 ? str('entry1', lang) : str('entries', lang, { n: ctx.log.length }))}</div>
        <div className="whatfor">
          <p>{str('whatFor', lang)}</p>
          <ol className="steps4" aria-label={str('stepsTitle', lang)}>{(['stRoll', 'stTurns', 'stLoans', 'stClose'] as const).map((k, i) => <li key={k}><b>{i + 1}</b>{str(k, lang)}</li>)}</ol>
        </div>
        {tips && (
          <div className="tips" role="note">
            <b>💡 {str('tipsTitle', lang)}</b>
            <ol><li>{str('tip1', lang)}</li><li>{str('tip2', lang)}</li><li>{str('tip3', lang)}</li></ol>
            <button className="mini" onClick={() => setTips(false)}>{str('gotIt', lang)}</button>
          </div>
        )}
        <button className="primary huge" data-start disabled={!chainOk && !meeting} onClick={meeting ? resume : onStart}>▶ {t(meeting ? 'resume' : 'start', lang)}</button>
        {onPlay && group.sample && !meeting && <button className="mini sample" onClick={onPlay}>▶ {str('demoPlay', lang)}</button>}
        {miss && <div className="note warn" role="alert">⚠ {miss}</div>}
        {which.length > 0 && (
          <div className="card" role="group" aria-label={t('whichOne', lang)}>
            <div className="lbl">❓ {t('whichOne', lang)}</div>
            <div className="choice">{which.map((n) => <button key={n} className="secondary" onClick={() => ctx.openPassbook(group.members.find((m) => m.name === n)!.id)}>{n}</button>)}</div>
          </div>
        )}
        <div className="row">
          <button className="secondary" onClick={() => ctx.go('records')}>📒 {t('records', lang)}</button>
          <button className="secondary" onClick={() => ctx.go('reports')}>📊 {str('reports', lang)}</button>
        </div>
        {onInstall && <button className="secondary" onClick={onInstall}>⬇ {str('install', lang)}</button>}
        <button className="secondary" aria-expanded={showSet} onClick={() => setShowSet(!showSet)}>⚙ {t('settings', lang)}</button>
        {showSet && (
          <div className="card settings">
            <div className="vstat" role="status">🎤 {str(localOnly() ? 'localOnlyVoice' : micPath() === 'sarvam' ? 'micSarvam' : 'micBrowser', lang)} · 🔊 {VOICE_PATH_TEXT[voicePath(lang)][lang]}</div>
            <h3>👥 {str('groupSet', lang)}</h3>
            <button className="secondary" onClick={() => ctx.go('setup')}>➕ {t('newGroup', lang)}</button>
            <SyncPanel lang={lang} />
            <CloudConsent lang={lang} />
            <LocalSpeech key={lang} lang={lang} onChange={() => { ctx.stopMic(); cancelSpeech(); }} />
            <label className="check"><input type="checkbox" checked={ctx.easy} onChange={(e) => ctx.setEasy(e.target.checked)} /> 👁 {str('easyRead', lang)}</label>
            <label className="check"><input type="checkbox" checked={ctx.hands} onChange={(e) => ctx.setHands(e.target.checked)} /> 🎤 {t('handsFree', lang)}</label>
            <label htmlFor="vpick">🔊 {str('voicePick', lang)}</label>
            <div className="row">
              <select id="vpick" value={voices.some(v => v.id === voice) ? voice : 'auto'} onChange={(e) => { const v = e.target.value; setVoice(v); setVoiceChoice(lang, v === 'auto' ? null : v); }}>
                {voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
              <button className="mini" onClick={() => ctx.speakT({ te: str('voiceHello', 'te'), hi: str('voiceHello', 'hi'), en: str('voiceHello', 'en') })}>▶ {str('voiceTest', lang)}</button>
            </div>
            {voices.length < 2 && <div className="note">{str('voiceNone', lang)}</div>}
            <label>{t('synonyms', lang)}</label>
            <textarea rows={4} value={syn} onChange={(e) => setSyn(e.target.value)} placeholder={'podhupu = savings\nvaddi = interest'} />
            <button className="mini" onClick={() => {
              onSettings({ synonyms: syn });
              // a line whose right side is not a known meaning gives no rule: say which ones
              const bad = syn.split('\n').filter((x) => x.trim() && !parseSynonymLines(x).length);
              setSynMsg(bad.length ? str('synBad', lang) + ' ' + bad.join(', ') : str('synSaved', lang));
            }}>{t('save', lang)}</button>
            {synMsg && <div className="note" role="status">{synMsg}</div>}
            <h3>🧪 {str('demoHelp', lang)}</h3>
            <label className="check"><input type="checkbox" checked={dev} onChange={(e) => setDev(e.target.checked)} /> {str('devTools', lang)}</label>
            <div className="row wrap">
              {onPlay && <button className="mini" onClick={onPlay}>▶ {str('demoPlay', lang)}</button>}
              <button className="mini" onClick={() => ctx.go('speechtest')}>🎙 {str('speechTest', lang)}</button>
              <button className="mini" onClick={() => ctx.go('about')}>ℹ {str('about', lang)}</button>
            </div>
            {dev && (group.sample ? (
              <div className="row wrap">
                <button className="mini" onClick={async () => setDemoMsg((await onTamper()) ? '' : t('tamperNone', lang))}>{t('tamper', lang)}</button>
                <button className="mini" onClick={async () => { await onReset(); setDemoMsg(''); }}>{t('resetSample', lang)}</button>
              </div>
            ) : <div className="note">{str('demoSampleOnly', lang)}</div>)}
            {demoMsg && <div className="note">{demoMsg}</div>}
          </div>
        )}
      </div>
      <aside className="side always">
        <h2>🗣 {str('sayTitle', lang)}</h2>
        <div className="muted">{str('sayTap', lang)}</div>
        <div className="saylist">
          <button className="sayrow go" onClick={meeting ? resume : () => tryIt(hint('start', lang))}><span>▶ {t(meeting ? 'resume' : 'start', lang)}</span><b>“{hint('start', lang)}”</b></button>
          <div className="sayrow"><span>👥 {str('stRoll', lang)}</span><b>“{ph.roll}”</b></div>
          <div className="sayrow"><span>💰 {str('stTurns', lang)}</span><b>“{ph.turn}”</b></div>
          <div className="sayrow"><span>🏦 {str('stLoans', lang)}</span><b>“{ph.loan}”</b></div>
          <button className="sayrow go" onClick={() => tryIt(ph.balance)}><span>❓ {t('balance', lang)}</span><b>“{ph.balance}”</b></button>
        </div>
        {past.length > 0 && <h2>📒 {t('past', lang)}</h2>}
        {past.map((m) => (
          <button key={m.id} className="listrow" onClick={() => ctx.openRecords(m.id)}>
            <span>{m.date}</span><span>👥 {m.totals.present}</span><span className="numsm">{cashLine(m.totals.cash, lang)}</span>
          </button>
        ))}
      </aside>
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)} hint={quoted('start', lang)} />
    </section>
  );
}
