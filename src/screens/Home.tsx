import { useEffect, useState } from 'react';
import type { Lang, MeetingView } from '../ledger';
import { hasCmd, matchName, parseSynonymLines } from '../parser';
import { t, say, cashLine, quoted } from '../i18n';
import type { Settings } from '../store';
import type { Ctx } from '../app/ctx';
import { Dock, Empty } from '../app/ui';
import { useDev, setDev } from '../app/ctx';
import { listVoices, getVoiceChoice, setVoiceChoice, onVoicesChanged, voicePath, micPath } from '../speech';
import { VOICE_PATH_TEXT, onCaps } from '../sarvam';
import { getKV } from '../app/prefs';
import { putKV } from '../store';
import { rt } from '../reports/strings';
import { str } from './strings';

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
  const [voice, setVoice] = useState(getVoiceChoice(lang) ?? 'auto');
  const [, setVt] = useState(0);
  useEffect(() => onVoicesChanged(() => setVt((n) => n + 1)), []);
  useEffect(() => onCaps(() => setVt((n) => n + 1)), []);
  useEffect(() => setVoice(getVoiceChoice(lang) ?? 'auto'), [lang]);
  const voices = listVoices(lang);
  // the 3 tips show on the first visit only; ?tips=1 shows them again
  useEffect(() => {
    getKV<boolean>('tips').then((seen) => {
      // on a short screen the open tips push Start meeting under the dock, so they wait for the ? button
      if ((!seen && innerHeight >= 760) || new URLSearchParams(location.search).has('tips')) { setTips(true); putKV('tips', true); }
    });
  }, []);
  const onResult = (alts: string[]) => {
    const a = alts.join(' ');
    if (hasCmd(a, 'start')) onStart();
    else if (hasCmd(a, 'balance') || hasCmd(a, 'passbook')) {
      // "naa balance entha" alone asks who; a name opens that member
      const r = matchName(a, group.members.map((m) => m.name));
      if (r.ambiguous) {
        // two names sound alike: ask which one and let her tap
        setWhich(r.close);
        const q = say.closest(r.close);
        ctx.speakT({ te: t('whichOne', 'te') + ' ' + q.te, hi: t('whichOne', 'hi') + ' ' + q.hi, en: t('whichOne', 'en') + ' ' + q.en });
      } else ctx.openPassbook(r.best ? group.members.find((m) => m.name === r.best)!.id : null);
    }
    else ctx.speakT(say.again());
  };
  const resume = () => ctx.go(ctx.session?.step === 'turns' ? 'turn' : ctx.session?.step === 'loans' ? 'loan' : ctx.session?.step === 'close' ? 'close' : 'rollcall');
  const past = meetings.filter((m) => m.locked).reverse();
  return (
    <section className="screen two home">
      <div className="pane">
        <div className="row langsw">{(['te', 'hi', 'en'] as Lang[]).map((x) => <button key={x} className={'pill' + (x === lang ? ' on' : '')}
          onClick={() => onLang(x)}>{{ te: 'తెలుగు', hi: 'हिंदी', en: 'English' }[x]}</button>)}
          <button className="pill help" aria-expanded={tips} aria-label={str('help', lang)} onClick={() => setTips(!tips)}>?</button></div>
        <h1 className="gname">{group.name}</h1>
        <div className={'chain ' + (chainOk ? 'ok' : 'bad')}>{chainOk ? '🔒 ' + (!covered && ctx.log.some((e) => e.type === 'start') ? str('booksOpenNot', lang) : t('chainOk', lang)) : '⚠ ' + t('banTampered', lang)} · {ctx.log.length}</div>
        <div className="vstat" role="status">🎤 {str(micPath() === 'sarvam' ? 'micSarvam' : 'micBrowser', lang)} · 🔊 {VOICE_PATH_TEXT[voicePath(lang)][lang]}</div>
        {tips && (
          <div className="tips" role="note">
            <b>💡 {str('tipsTitle', lang)}</b>
            <ol><li>{str('tip1', lang)}</li><li>{str('tip2', lang)}</li><li>{str('tip3', lang)}</li></ol>
            <button className="mini" onClick={() => setTips(false)}>{str('gotIt', lang)}</button>
          </div>
        )}
        <button className="primary huge" data-start onClick={meeting ? resume : onStart}>▶ {t(meeting ? 'resume' : 'start', lang)}</button>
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
            <h3>👥 {str('groupSet', lang)}</h3>
            <button className="secondary" onClick={() => ctx.go('setup')}>➕ {t('newGroup', lang)}</button>
            <label className="check"><input type="checkbox" checked={ctx.easy} onChange={(e) => ctx.setEasy(e.target.checked)} /> 👁 {str('easyRead', lang)}</label>
            <label className="check"><input type="checkbox" checked={ctx.hands} onChange={(e) => ctx.setHands(e.target.checked)} /> 🎤 {t('handsFree', lang)}</label>
            <label htmlFor="vpick">🔊 {str('voicePick', lang)}</label>
            <div className="row">
              <select id="vpick" value={voice} onChange={(e) => { const v = e.target.value; setVoice(v); setVoiceChoice(lang, v === 'auto' ? null : v); }}>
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
        <h2>📒 {t('past', lang)}</h2>
        {past.length === 0 && <Empty icon="📒" text={str('emptyPast', lang)} />}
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
