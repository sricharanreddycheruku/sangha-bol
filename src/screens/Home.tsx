import { asksCluster, cw } from '../cluster';
import { listSlots } from '../groups';
import { useCallback, lazy, Suspense, useRef, useState } from 'react';
import { aloud, privateOn } from '../app/prefs';
import { privacyAnswer, privacyAsk, privacyDeclined, privateBalanceText } from '../features/privateBalance';
import { LANGS, LANG_NAMES, pickText, type Texts } from '../lang';
import { answerAsk, intentHint, type Intent } from '../intent';
import type { Lang, MeetingView } from '../ledger';
import { hasCmd, matchName } from '../parser';
import { t, say } from '../i18n';
import { rt } from '../reports/strings';
import type { Settings } from '../store';
import type { Ctx } from '../app/ctx';
import { str } from './strings';
import { homeWord } from './homeWords';
import { loanFor } from '../loanIntent';
import { Icon } from '../app/icons';
import { groupAnswer, groupAsk } from '../groupAsk';
import { myBalance } from '../features/summary';
import { ui } from '../app/uiStrings';
import type { Group } from '../ledger';

const HomeSettings = lazy(() => import('./HomeSettings'));
const demoText: Record<Lang, string> = { te: 'డెమో', hi: 'डेमो', en: 'demo', bn: 'ডেমো', mr: 'डेमो', ta: 'டெமோ', kn: 'ಡೆಮೊ', od: 'ଡେମୋ', ml: 'ഡെമോ', gu: 'ડેમો' };

export default function Home({ ctx, meetings: _meetings, chainOk: _chainOk, covered: _covered, settings, onInstall, onStart, onSettings, onLang, onGroup, onTamper, onReset, onPlay }: {
  ctx: Ctx; meetings: MeetingView[]; chainOk: boolean; covered: boolean; settings: Settings; onInstall?(): void; onStart(listenNow?: boolean): void; onSettings(s: Settings): void; onLang(l: Lang): void; onGroup?(g: Group): Promise<void>;
  onTamper(): Promise<boolean>; onReset(): Promise<void>; onPlay?(): void;
}) {
  const { lang, group, meeting } = ctx;
  const [showSet, setShowSet] = useState(false);
  // Settings opens below the tiles: bring it into view
  const setBox = useCallback((el: HTMLDivElement | null) => { el?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }); }, []);
  const [which, setWhich] = useState<string[]>([]);
  const [miss, setMiss] = useState('');
  const [answer, setAnswer] = useState('');
  const privFor = useRef<string | null>(null);

  const onResult = (alts: string[]) => {
    const a = alts.join(' ');
    const offered = !!miss;
    setMiss(''); setAnswer('');
    if (privFor.current) {
      const who = privFor.current; privFor.current = null;
      const ans = privacyAnswer(alts[0] ?? '');
      const tx = ans === 'yes' ? privateBalanceText(group, ctx.log, who) : ans === 'no' ? privacyDeclined() : null;
      if (tx) { setAnswer(pickText(tx, lang)); ctx.speakT(tx); ctx.openPassbook(who); return; }
    }
    if (alts.some(asksCluster)) { ctx.go('groups'); return; }
    const q = groupAsk(alts[0] ?? '');
    if (q) { const tx = groupAnswer(q, group, ctx.log, meeting?.id); setAnswer(pickText(tx, lang)); ctx.speakT(q === 'overdue' ? aloud(tx) : tx); return; }
    const asked = meeting && alts.find((x) => loanFor(x, group.members.map((m) => m.name)));
    if (asked) { ctx.openLoan(asked); return; }
    if (hasCmd(a, 'start') || (offered && hasCmd(a, 'yes'))) { onStart(true); return; }
    if (hasCmd(a, 'balance') || hasCmd(a, 'passbook')) {
      const r = matchName(a, group.members.map((m) => m.name));
      if (r.ambiguous) {
        setWhich(r.close);
        const q0 = say.closest(r.close);
        const q: Texts = { te: t('whichOne', 'te') + ' ' + q0.te, hi: t('whichOne', 'hi') + ' ' + q0.hi, en: t('whichOne', 'en') + ' ' + q0.en };
        ctx.speakT(q);
      } else {
        const b = r.best ? myBalance(group, ctx.log, r.best) : null;
        if (b?.kind === 'ok' && hasCmd(a, 'passbook') && !hasCmd(a, 'balance')) { ctx.openPassbook(b.balance.memberId); return; }
        if (b?.kind === 'ok' && !privateOn()) { privFor.current = b.balance.memberId; const ask = privacyAsk(); setAnswer(pickText(ask, lang)); ctx.speakT(ask); return; }
        if (b?.kind === 'ok') { setAnswer(pickText(b.text, lang)); ctx.speakT(aloud(b.text)); }
        ctx.openPassbook(b?.kind === 'ok' ? b.balance.memberId : null);
      }
    } else if (!ctx.understand(alts[0] ?? '', { screen: 'home' }, onIntent)) {
      setMiss(str('homeMean', lang, { said: alts[0] ?? '' }));
      ctx.speakT(say.meanStart());
    }
  };

  const onIntent = (x: Intent, sentence: string | null) => {
    const reply = (tx: Texts, money = false) => { setAnswer(pickText(tx, lang)); ctx.speakT(money ? aloud(tx) : tx); };
    if (x.action === 'ask') reply(answerAsk(x.kind, group, ctx.log, meeting?.id, x.member), x.kind === 'overdue' || x.kind === 'member_balance');
    else if (x.action === 'loan_request' && meeting) ctx.openLoan(sentence!, group.members.find((m) => m.name === x.member)?.id);
    else if (x.action === 'open' && (x.screen === 'records' || x.screen === 'reports')) ctx.go(x.screen);
    else if (x.action === 'open' && (x.screen === 'loan' || x.screen === 'close') && meeting) { if (x.screen === 'loan') ctx.openLoan(''); else ctx.go('live'); }
    else if (x.action === 'pick_member') reply(myBalance(group, ctx.log, x.name).text, true);
    else reply(intentHint(x.action === 'none' ? x.reason : 'unclear'));
  };

  const quickListen = () => ctx.listen(onResult);
  // typed words and the sample meeting reach this screen the same way speech does
  ctx.talkRef.current = quickListen;

  return <section className="home-clean">
    <div className="home-clean-head">
      <h1>{group.name}</h1>
      {group.sample && <span className="home-demo">{demoText[lang]}</span>}
      <select aria-label={t('language', lang)} value={lang} onChange={(event) => onLang(event.target.value as Lang)}>
        {LANGS.map((l) => <option key={l} value={l} lang={l === 'od' ? 'or' : l}>{LANG_NAMES[l]}</option>)}
      </select>
    </div>
    <div className="home-hero">
      <p className="home-line">{homeWord('line', lang)}</p>
      <p className="home-sub">{homeWord('sub', lang)}</p>
      <button className="startbig home-start" data-start aria-label={t(meeting ? 'resume' : 'start', lang)} onClick={() => onStart(true)}>
        <span className="sbcircle" aria-hidden="true"><Icon name="mic" size={46} /></span>
        <span>{t(meeting ? 'resume' : 'start', lang)}</span>
      </button>
      {group.sample && <div className="home-say"><b>{homeWord('say', lang)}</b>
        {(['all', 'pay', 'loan'] as const).map((k) => <span key={k}>{homeWord(k, lang)}</span>)}</div>}
      {group.sample && onPlay && <button className="home-sample" onClick={onPlay}><Icon name="play" size={16} /> {str('demoPlay', lang)}</button>}
    </div>
    <ol className="home-steps">
      <li><Icon name="mic" size={18} />{homeWord('s1', lang)}</li>
      <li><Icon name="check" size={18} />{homeWord('s2', lang)}</li>
      <li><Icon name="lock" size={18} />{homeWord('s3', lang)}</li>
    </ol>
    <button className="home-voice" onClick={quickListen} aria-label={t('talk', lang)} title={t('talk', lang)}>
      <Icon name="chat" size={20} /><b>{homeWord('ask', lang)}</b><span>{homeWord('askEg', lang)}</span><i aria-hidden="true"><Icon name="mic" size={18} /></i>
    </button>
    {miss && <div className="home-clean-message" role="status">{miss}</div>}
    {answer && <div className="home-clean-message" role="status">{answer}</div>}
    {which.length > 0 && <div className="home-clean-message home-who" role="group" aria-label={t('whichOne', lang)}>
      {which.map((name) => <button key={name} onClick={() => ctx.openPassbook(group.members.find((m) => m.name === name)!.id)}>{name}</button>)}
    </div>}
    <nav className="home-clean-links" aria-label={t('home', lang)}>
      <button onClick={() => ctx.go('records')}><Icon name="book" size={22} />{t('records', lang)}</button>
      <button onClick={() => ctx.go('reports')}><Icon name="chart" size={22} />{rt('title', lang)}</button>
      {(group.sample || listSlots().length > 1) && <button data-groups onClick={() => ctx.go('groups')}><Icon name="users" size={22} />{cw('title', lang)}</button>}
      <button aria-expanded={showSet} onClick={() => setShowSet((v) => !v)}><Icon name="gear" size={22} />{t('settings', lang)}</button>
    </nav>
    {showSet && <div className="home-settings-wrap" ref={setBox}>
      <Suspense fallback={null}><HomeSettings ctx={ctx} settings={settings} onSettings={onSettings} onGroup={onGroup} onTamper={onTamper} onReset={onReset} onPlay={group.sample ? onPlay : undefined} /></Suspense>
      {meeting && group.members.some((m) => meeting.attendance[m.id] === 'present') && <button className="secondary" data-loanfor onClick={() => ctx.openLoan('')}><Icon name="plus" /> {t('loanFor', lang)}</button>}
      {onInstall && <button className="secondary" aria-label={str('install', lang)} onClick={onInstall}><Icon name="download" /> {str('install', lang)}</button>}
    </div>}
  </section>;
}
