import { useEffect, useRef, useState } from 'react';
import { privateOn, setPrivateOn } from '../app/prefs';
import { parseSynonymLines } from '../parser';
import { t } from '../i18n';
import type { Group } from '../ledger';
import type { Settings } from '../store';
import type { Ctx } from '../app/ctx';
import { useDev, setDev } from '../app/ctx';
import { listVoices, getVoiceChoice, setVoiceChoice, onVoicesChanged, voicePath, voiceState, micPath, RATES, getRate, setRate } from '../speech';
import { VOICE_PATH_TEXT, onCaps, sttVia } from '../sarvam';
import { str } from './strings';
import { SyncPanel } from '../app/SyncPanel';
import { Icon } from '../app/icons';
import { GroupExtras, cleanExtras, extrasOf } from '../features/GroupExtras';
import { QuorumPick } from './QuorumPick';
import { InterestPick } from './InterestPick';
import { ui } from '../app/uiStrings';
import { GetWispr } from '../features/GetWispr';
import { OfflineVoice } from '../features/OfflineVoice';
import { GroupSwitch } from '../features/GroupSwitch';
import { tab as tabName } from '../app/tabStrings';
import { SET_TABS } from '../app/voiceNav';

/** The settings card under Home; loaded only when Settings is opened. */

export default function HomeSettings({ ctx, settings, onSettings, onGroup, onTamper, onReset, onPlay }: {
  ctx: Ctx; settings: Settings; onSettings(s: Settings): void; onGroup?(g: Group): Promise<void>;
  onTamper(): Promise<boolean>; onReset(): Promise<void>; onPlay?(): void;
}) {
  const { lang, group } = ctx;
  const [syn, setSyn] = useState(settings.synonyms);
  const [demoMsg, setDemoMsg] = useState('');
  const [synMsg, setSynMsg] = useState('');
  const [extras, setExtras] = useState(() => extrasOf(group));
  const [extrasMsg, setExtrasMsg] = useState('');
  const [quorum, setQuorum] = useState(group.quorum);
  const [interest, setInterest] = useState(group.interest);
  // the method is in the setup fingerprint of every meeting start, so it is fixed once a meeting has begun
  const started = ctx.log.some((e) => e.type === 'start');
  const dev = useDev();
  const [voice, setVoice] = useState(getVoiceChoice(lang) ?? 'auto');
  // the card mounts each time Settings opens, so a speed changed by voice ("slower") shows here
  const [priv, setPriv] = useState(privateOn);
  const [rate, setRateS] = useState(getRate);
  const [, setVt] = useState(0);
  useEffect(() => onVoicesChanged(() => setVt((n) => n + 1)), []);
  useEffect(() => onCaps(() => setVt((n) => n + 1)), []);
  useEffect(() => setVoice(getVoiceChoice(lang) ?? 'auto'), [lang]);
  const voices = listVoices(lang);
  const synMsgRef = useRef<HTMLDivElement>(null);
  // one part of the settings at a time, picked from the tabs
  const [part, setPart] = useState<(typeof SET_TABS)[number]>('voice');
  useEffect(() => { const k = SET_TABS.find((x) => x === ctx.wantTab?.tab); if (k) setPart(k); }, [ctx.wantTab]);
  const sec = (k: string) => 'set-sec' + (part === k ? '' : ' off');
  return (
    <div className="settings-wrap">
    <div className="tabs set-tabs" role="tablist" aria-label={t('settings', lang)}>
      {SET_TABS.map((k) => <button key={k} role="tab" aria-selected={part === k} className={part === k ? 'on' : ''} onClick={() => setPart(k)}>{tabName(k, lang)}</button>)}
    </div>
    <div className="card settings">
      <div className={sec('voice')}>
      <div className="vstat" role="status">{micPath() === 'wispr' ? str('micBrowser', lang).split(':')[0] + ': Wispr Flow' : str(micPath() === 'sarvam' ? (sttVia() === 'gemini' ? 'micGemini' : 'micSarvam') : 'micBrowser', lang)} · {VOICE_PATH_TEXT[voicePath(lang)][lang]}{voicePath(lang) !== 'sarvam' && voiceState(lang) === 'no' ? ' · ' + str('noVoiceQuiet', lang) : ''}</div>
      <GetWispr lang={lang} />
      <OfflineVoice lang={lang} />
      </div>
      <div className={sec('group')}>
      <h3>{str('groupSet', lang)}</h3>
      <button className="secondary" aria-label={t('newGroup', lang)} onClick={() => ctx.go('setup')}><Icon name="plus" /> {t('newGroup', lang)}</button>
      <GroupSwitch lang={lang} name={group.name} />
      {onGroup && (
        <div className="card">
          <GroupExtras members={group.members} value={extras} onChange={(v) => { setExtras(v); setExtrasMsg(''); }} lang={lang} />
          <QuorumPick id="quorum-edit" value={quorum} onChange={(q) => { setQuorum(q); setExtrasMsg(''); }} lang={lang} />
          <InterestPick value={started ? group.interest : interest} onChange={(v) => { setInterest(v); setExtrasMsg(''); }} lang={lang} locked={started} />
          <button className="mini" onClick={async () => {
            const { phones: _p, bankDue: _b, leaders: _l, upi: _u, quorum: _q, interest: _i, ...rest } = group;
            const method = started ? group.interest : interest;
            await onGroup({ ...rest, ...cleanExtras(extras), ...(quorum !== undefined ? { quorum } : {}), ...(method ? { interest: method } : {}) });
            setExtrasMsg(ui('extrasSaved', lang));
          }}>{t('save', lang)}</button>
          {extrasMsg && <div className="note" role="status">{extrasMsg}</div>}
        </div>
      )}
      <SyncPanel lang={lang} />
      </div>
      <div className={sec('voice')}>
      <label className="check"><input type="checkbox" checked={ctx.easy} onChange={(e) => ctx.setEasy(e.target.checked)} /> {str('easyRead', lang)}</label>
      <label className="check"><input type="checkbox" checked={ctx.hands} onChange={(e) => ctx.setHands(e.target.checked)} /> {t('handsFree', lang)}</label>
      <label htmlFor="vpick">{str('voicePick', lang)}</label>
      <div className="row">
        <select id="vpick" value={voice} onChange={(e) => { const v = e.target.value; setVoice(v); setVoiceChoice(lang, v === 'auto' ? null : v); }}>
          {voices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        </select>
        <button className="mini" aria-label={str('voiceTest', lang)} onClick={() => ctx.speakT({ te: str('voiceHello', 'te'), hi: str('voiceHello', 'hi'), en: str('voiceHello', 'en') })}>
          <Icon name="speaker" size={16} /> {str('voiceTest', lang)}
        </button>
      </div>
      {voices.length < 2 && <div className="note">{str('voiceNone', lang)}</div>}
      <label className="check"><input type="checkbox" data-private checked={priv} onChange={(e) => { setPriv(e.target.checked); setPrivateOn(e.target.checked); }} /> {ui('privateLbl', lang)}</label>
      <label htmlFor="rpick">{ui('rateLbl', lang)}</label>
      <select id="rpick" value={rate} onChange={(e) => { const r = Number(e.target.value); setRateS(r); setRate(r); }}>
        {RATES.map((r, i) => <option key={r} value={r}>{ui((['rateNormal', 'rateSlow', 'rateSlower'] as const)[i], lang)}</option>)}
      </select>
      </div>
      <div className={sec('words')}>
      <label htmlFor="syntxt">{t('synonyms', lang)}</label>
      <textarea id="syntxt" rows={4} value={syn} onChange={(e) => setSyn(e.target.value)} placeholder={'podhupu = savings\nvaddi = interest'} />
      <button className="mini" onClick={() => {
        onSettings({ synonyms: syn });
        // a line whose right side is not a known meaning gives no rule: say which ones
        const bad = syn.split('\n').filter((x) => x.trim() && !parseSynonymLines(x).length);
        setSynMsg(bad.length ? str('synBad', lang) + ' ' + bad.join(', ') : str('synSaved', lang));
        requestAnimationFrame(() => synMsgRef.current?.focus({ preventScroll: true }));
      }}>{t('save', lang)}</button>
      {synMsg && <div ref={synMsgRef} tabIndex={-1} className="note" role="status">{synMsg}</div>}
      </div>
      <div className={sec('help')}>
      <h3>{str('demoHelp', lang)}</h3>
      <label className="check"><input type="checkbox" checked={dev} onChange={(e) => setDev(e.target.checked)} /> {str('devTools', lang)}</label>
      <div className="row wrap">
        {onPlay && <button className="mini" aria-label={str('demoPlay', lang)} onClick={onPlay}><Icon name="play" size={16} /> {str('demoPlay', lang)}</button>}
        <button className="mini" aria-label={str('speechTest', lang)} onClick={() => ctx.go('speechtest')}><Icon name="chart" size={16} /> {str('speechTest', lang)}</button>
        <button className="mini" aria-label={str('about', lang)} onClick={() => ctx.go('about')}><Icon name="info" size={16} /> {str('about', lang)}</button>
      </div>
      {dev && (group.sample ? (
        <div className="row wrap">
          <button className="mini" onClick={async () => setDemoMsg((await onTamper()) ? '' : t('tamperNone', lang))}>{t('tamper', lang)}</button>
          <button className="mini" onClick={async () => { await onReset(); setDemoMsg(''); }}>{t('resetSample', lang)}</button>
        </div>
      ) : <div className="note">{str('demoSampleOnly', lang)}</div>)}
      {demoMsg && <div className="note" role="status">{demoMsg}</div>}
      </div>
    </div>
    </div>
  );
}
