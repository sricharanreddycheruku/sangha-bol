import { useEffect, useRef, useState } from 'react';
import { aloud, privateOn, setPrivateOn } from '../app/prefs';
import { LANGS, LANG_NAMES, pickText, type Texts } from '../lang';
import { answerAsk, intentHint, type Intent } from '../intent';
import { expectedFor, owedOf, type Lang, type MeetingView } from '../ledger';
import { hasCmd, matchName, parseSynonymLines } from '../parser';
import { t, say, cashLine, quoted, hint } from '../i18n';
import type { Settings } from '../store';
import type { Ctx } from '../app/ctx';
import { Dock, LangByEar, showAboveDock } from '../app/ui';
import { useDev, setDev } from '../app/ctx';
import { listVoices, getVoiceChoice, setVoiceChoice, onVoicesChanged, voicePath, micPath, RATES, getRate, setRate } from '../speech';
import { VOICE_PATH_TEXT, onCaps } from '../sarvam';
import { rt } from '../reports/strings';
import { str } from './strings';
import { stepPhrases } from '../app/samples';
import { loanFor } from '../loanIntent';
import { SyncPanel } from '../app/SyncPanel';
import { Icon } from '../app/icons';
import { booksBehind, daysSinceClose, groupAnswer, groupAsk, groupSay } from '../groupAsk';
import { GroupExtras, cleanExtras, extrasOf } from '../features/GroupExtras';
import { myBalance } from '../features/summary';
import { ui } from '../app/uiStrings';
import type { Group } from '../ledger';

export default function Home({ ctx, meetings, chainOk, covered, settings, onInstall, onStart, onSettings, onLang, onGroup, onTamper, onReset, onPlay }: {
  ctx: Ctx; meetings: MeetingView[]; chainOk: boolean; covered: boolean; settings: Settings; onInstall?(): void; onStart(): void; onSettings(s: Settings): void; onLang(l: Lang): void; onGroup?(g: Group): Promise<void>;
  onTamper(): Promise<boolean>; onReset(): Promise<void>; onPlay?(): void;
}) {
  const { lang, group, meeting } = ctx;
  const [showSet, setShowSet] = useState(false);
  const [syn, setSyn] = useState(settings.synonyms);
  const [demoMsg, setDemoMsg] = useState('');
  const [synMsg, setSynMsg] = useState('');
  const [which, setWhich] = useState<string[]>([]);
  const [tips, setTips] = useState(false);
  const [extras, setExtras] = useState(() => extrasOf(group));
  const [extrasMsg, setExtrasMsg] = useState('');
  const dev = useDev();
  const [voice, setVoice] = useState(getVoiceChoice(lang) ?? 'auto');
  const [priv, setPriv] = useState(privateOn);
  const [rate, setRateS] = useState(getRate);
  // "slower" said by voice changes the speed, so the settings read it again each time they open
  useEffect(() => { if (showSet) { setRateS(getRate()); setPriv(privateOn()); } }, [showSet]);
  const [, setVt] = useState(0);
  useEffect(() => onVoicesChanged(() => setVt((n) => n + 1)), []);
  useEffect(() => onCaps(() => setVt((n) => n + 1)), []);
  useEffect(() => setVoice(getVoiceChoice(lang) ?? 'auto'), [lang]);
  const voices = listVoices(lang);
  // the tips wait behind the ? button so Start meeting stays in view; ?tips opens them
  useEffect(() => { if (new URLSearchParams(location.search).has('tips')) setTips(true); }, []);
  const helpRef = useRef<HTMLButtonElement>(null);
  const tipsRef = useRef<HTMLDivElement>(null);
  const whichRef = useRef<HTMLDivElement>(null);
  const synMsgRef = useRef<HTMLDivElement>(null);
  const missRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (which.length > 0) { showAboveDock(whichRef.current); whichRef.current?.focus({ preventScroll: true }); } }, [which]);
  const [miss, setMiss] = useState('');
  const [answer, setAnswer] = useState('');
  useEffect(() => { if (miss) showAboveDock(missRef.current); }, [miss]);
  const present = meeting ? group.members.filter((m) => meeting.attendance[m.id] === 'present') : [];
  const onResult = (alts: string[]) => {
    const a = alts.join(' ');
    const offered = !!miss;
    setMiss(''); setAnswer('');
    // "ee nela entha vachindi" and the like: answered from the books, nothing is saved
    const q = groupAsk(alts[0] ?? '');
    if (q) { const tx = groupAnswer(q, group, ctx.log, meeting?.id); setAnswer(pickText(tx, lang)); ctx.speakT(q === 'overdue' ? aloud(tx) : tx); return; }
    const asked = meeting && alts.find((x) => loanFor(x, present.map((m) => m.name)));
    if (asked) ctx.openLoan(asked);
    // after "Start the meeting?" a plain yes starts it
    else if (hasCmd(a, 'start') || (offered && hasCmd(a, 'yes'))) onStart();
    else if (hasCmd(a, 'balance') || hasCmd(a, 'passbook')) {
      // "naa balance entha" alone asks who; a name opens that member
      const r = matchName(a, group.members.map((m) => m.name));
      if (r.ambiguous) {
        // two names sound alike: ask which one and let her tap
        setWhich(r.close);
        const q = say.closest(r.close);
        ctx.speakT({ te: t('whichOne', 'te') + ' ' + q.te, hi: t('whichOne', 'hi') + ' ' + q.hi, en: t('whichOne', 'en') + ' ' + q.en });
      } else {
        const b = r.best ? myBalance(group, ctx.log, r.best) : null;
        if (b?.kind === 'ok') { setAnswer(pickText(b.text, lang)); ctx.speakT(aloud(b.text)); }
        ctx.openPassbook(b?.kind === 'ok' ? b.balance.memberId : null);
      }
    }
    // never just "not understood": say what was heard and offer the likely step as a tap
    else if (!ctx.understand(alts[0] ?? '', { screen: 'home' }, onIntent)) { setMiss(str('homeMean', lang, { said: alts[0] ?? '' })); ctx.speakT(say.meanStart()); }
  };
  // what the server made of words the rules could not read; answers come from the books, never from the model
  const onIntent = (x: Intent, s: string | null) => {
    const reply = (tx: Texts, money = false) => { setAnswer(pickText(tx, lang)); ctx.speakT(money ? aloud(tx) : tx); };
    if (x.action === 'ask') reply(answerAsk(x.kind, group, ctx.log, meeting?.id, x.member), x.kind === 'overdue' || x.kind === 'member_balance');
    else if (x.action === 'loan_request' && meeting) ctx.openLoan(s!, group.members.find((m) => m.name === x.member)?.id);
    else if (x.action === 'open' && (x.screen === 'records' || x.screen === 'reports')) ctx.go(x.screen);
    else if (x.action === 'open' && (x.screen === 'loan' || x.screen === 'close') && meeting) { if (x.screen === 'loan') ctx.openLoan(''); else resume(); }
    else if (x.action === 'pick_member') reply(myBalance(group, ctx.log, x.name).text, true);
    else reply(intentHint(x.action === 'none' ? x.reason : 'unclear'));
  };
  const resume = () => ctx.go(ctx.session?.step === 'turns' ? 'turn' : ctx.session?.step === 'loans' ? 'loan' : ctx.session?.step === 'close' ? 'close' : 'rollcall');
  const past = meetings.filter((m) => m.locked).reverse();
  const age = daysSinceClose(group, ctx.log);
  // the turn example uses a member who has a loan, so it shows all three amounts
  const loanee = group.members.find((x) => ctx.members[x.id] && owedOf(ctx.members[x.id]) > 0);
  const ph = stepPhrases(lang, loanee ? expectedFor(group, ctx.members[loanee.id]) : undefined, group.members[0]?.name);
  const tryIt = (x: string) => { ctx.stopMic(); ctx.runSim(x); };
  const toggleTips = () => {
    const next = !tips;
    setTips(next);
    if (next) requestAnimationFrame(() => tipsRef.current?.focus({ preventScroll: true }));
  };
  return (
    <section className="screen two home">
      <div className="pane">
        <div className="row langsw">
          <select className="langpick" aria-label={t('language', lang)} value={lang} onChange={(e) => onLang(e.target.value as Lang)}>
            {LANGS.map((x) => <option key={x} value={x}>{LANG_NAMES[x]}</option>)}
          </select>
          <button ref={helpRef} className="pill help" aria-expanded={tips} aria-label={str('help', lang)} onClick={toggleTips}>?</button>
        </div>
        <LangByEar lang={lang} onPick={onLang} />
        <div className="hero">
        <h1 className="gname">{group.name}</h1>
        <div className={'chain ' + (chainOk ? 'ok' : 'bad')}>{chainOk ? <Icon name="lock" size={16} /> : <Icon name="alert" size={16} />}{chainOk ? (!covered && ctx.log.some((e) => e.type === 'start') ? str('booksOpenNot', lang) : t('chainOk', lang)) : t('banTampered', lang)}
          {ctx.log.length > 0 && ' · ' + (ctx.log.length === 1 ? str('entry1', lang) : str('entries', lang, { n: ctx.log.length }))}</div>
        <div className={'booksage' + (booksBehind(age) ? ' late' : '')} role="status"><Icon name={booksBehind(age) ? 'alert' : 'calendar'} size={16} /> {pickText(groupSay.booksAge(age), lang)}</div>
        <div className="whatfor">
          <p>{str('whatFor', lang)}</p>
          <ol className="steps4" aria-label={str('stepsTitle', lang)}>{(['stRoll', 'stTurns', 'stLoans', 'stClose'] as const).map((k, i) => <li key={k}><b>{i + 1}</b>{str(k, lang)}</li>)}</ol>
        </div>
        {tips && (
          <div ref={tipsRef} tabIndex={-1} className="tips" role="note">
            <b>{str('tipsTitle', lang)}</b>
            <ol><li>{str('tip1', lang)}</li><li>{str('tip2', lang)}</li><li>{str('tip3', lang)}</li></ol>
            <button className="mini" onClick={() => { setTips(false); helpRef.current?.focus(); }}>{str('gotIt', lang)}</button>
          </div>
        )}
        <button className="primary huge" data-start aria-label={t(meeting ? 'resume' : 'start', lang)} onClick={meeting ? resume : onStart}>
          <Icon name="mic" size={24} /> {t(meeting ? 'resume' : 'start', lang)}
        </button>
        {present.length > 0 && <button className="secondary" data-loanfor onClick={() => ctx.openLoan('')}><Icon name="plus" /> {t('loanFor', lang)}</button>}
        {onPlay && group.sample && !meeting && (
          <button className="mini sample" aria-label={str('demoPlay', lang)} onClick={onPlay}><Icon name="play" size={16} /> {str('demoPlay', lang)}</button>
        )}
        </div>
        {miss && (
          <div ref={missRef} className="note warn mean" role="alert">{miss}
            <div className="choice">
              <button className="pill" onClick={meeting ? resume : onStart}><Icon name="play" size={14} /> {t(meeting ? 'resume' : 'start', lang)}</button>
              <button className="pill" onClick={() => ctx.openPassbook(null)}><Icon name="book" size={16} /> {t('passbook', lang)}</button>
            </div>
          </div>
        )}
        {answer && <div className="readback" role="status">{answer}</div>}
        {which.length > 0 && (
          <div ref={whichRef} tabIndex={-1} className="card" role="group" aria-label={t('whichOne', lang)}>
            <div className="lbl">{t('whichOne', lang)}</div>
            <div className="choice">{which.map((n) => <button key={n} className="secondary" onClick={() => ctx.openPassbook(group.members.find((m) => m.name === n)!.id)}>{n}</button>)}</div>
          </div>
        )}
        <div className="tiles">
          <button className="secondary" aria-label={t('records', lang)} onClick={() => ctx.go('records')}><Icon name="book" /> {t('records', lang)}</button>
          <button className="secondary" aria-label={rt('title', lang)} onClick={() => ctx.go('reports')}><Icon name="chart" /> {rt('title', lang)}</button>
          <button className="secondary" aria-expanded={showSet} aria-label={t('settings', lang)} onClick={() => setShowSet(!showSet)}><Icon name="gear" /> {t('settings', lang)}</button>
        </div>
        {onInstall && <button className="secondary" aria-label={str('install', lang)} onClick={onInstall}><Icon name="download" /> {str('install', lang)}</button>}
        {showSet && (
          <div className="card settings">
            <div className="vstat" role="status">{str(micPath() === 'sarvam' ? 'micSarvam' : 'micBrowser', lang)} · {VOICE_PATH_TEXT[voicePath(lang)][lang]}</div>
            <h3>{str('groupSet', lang)}</h3>
            <button className="secondary" aria-label={t('newGroup', lang)} onClick={() => ctx.go('setup')}><Icon name="plus" /> {t('newGroup', lang)}</button>
            {onGroup && (
              <div className="card">
                <GroupExtras members={group.members} value={extras} onChange={(v) => { setExtras(v); setExtrasMsg(''); }} lang={lang} />
                <button className="mini" onClick={async () => {
                  const { phones: _p, bankDue: _b, leaders: _l, ...rest } = group;
                  await onGroup({ ...rest, ...cleanExtras(extras) });
                  setExtrasMsg(ui('extrasSaved', lang));
                }}>{t('save', lang)}</button>
                {extrasMsg && <div className="note" role="status">{extrasMsg}</div>}
              </div>
            )}
            <SyncPanel lang={lang} />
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
            <h3>{str('demoHelp', lang)}</h3>
            <label className="check"><input type="checkbox" checked={dev} onChange={(e) => setDev(e.target.checked)} /> {str('devTools', lang)}</label>
            <div className="row wrap">
              {onPlay && <button className="mini" aria-label={str('demoPlay', lang)} onClick={onPlay}><Icon name="play" size={16} /> {str('demoPlay', lang)}</button>}
              <button className="mini" aria-label={str('speechTest', lang)} onClick={() => ctx.go('speechtest')}><Icon name="mic" size={16} /> {str('speechTest', lang)}</button>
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
        )}
      </div>
      <aside className="side always">
        <h2>{str('sayTitle', lang)}</h2>
        <div className="muted">{str('sayTap', lang)}</div>
        <div className="saylist">
          <button className="sayrow go" onClick={meeting ? resume : () => tryIt(hint('start', lang))}><span><Icon name="play" size={14} /> {t(meeting ? 'resume' : 'start', lang)}</span><b>“{hint('start', lang)}”</b></button>
          <div className="sayrow"><span>{str('stRoll', lang)}</span><b>“{ph.roll}”</b></div>
          <div className="sayrow"><span>{str('stTurns', lang)}</span><b>“{ph.turn}”</b></div>
          <div className="sayrow"><span>{str('stLoans', lang)}</span><b>“{ph.loan}”</b></div>
          <button className="sayrow go" onClick={() => tryIt(ph.balance)}><span><Icon name="play" size={14} /> {t('balance', lang)}</span><b>“{ph.balance}”</b></button>
        </div>
        {past.length > 0 && <h2>{t('past', lang)}</h2>}
        {past.map((m) => (
          <button key={m.id} className="listrow" onClick={() => ctx.openRecords(m.id)}>
            <span>{m.date}</span><span><Icon name="users" size={16} /> {m.totals.present}</span><span className="numsm">{cashLine(m.totals.cash, lang)}</span>
          </button>
        ))}
      </aside>
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)} hint={quoted('start', lang)} />
    </section>
  );
}
