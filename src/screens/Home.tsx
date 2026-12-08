import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { aloud, privateOn } from '../app/prefs';
import { privacyAnswer, privacyAsk, privacyDeclined, privateBalanceText } from '../features/privateBalance';
import { LANGS, pickText, type Texts } from '../lang';
import { answerAsk, intentHint, type Intent } from '../intent';
import { expectedFor, owedOf, type Lang, type MeetingView } from '../ledger';
import { hasCmd, matchName } from '../parser';
import { t, say, cashLine, quoted, hint, inr } from '../i18n';
import type { Settings } from '../store';
import type { Ctx } from '../app/ctx';
import { Bi, Dock, LangByEar, showAboveDock } from '../app/ui';
import { rt } from '../reports/strings';
import { str } from './strings';
import { stepPhrases } from '../app/samples';
import { loanFor } from '../loanIntent';
import { Icon } from '../app/icons';
import { booksBehind, daysSinceClose, groupAnswer, groupAsk, groupSay } from '../groupAsk';
import { myBalance, homeTiles } from '../features/summary';
import { ui } from '../app/uiStrings';
import { MicCheck, micCheckOf, type MicHeard } from '../app/MicCheck';
import type { Group } from '../ledger';
import { ABOUT_FACTS } from '../about';

const HomeSettings = lazy(() => import('./HomeSettings'));

export default function Home({ ctx, meetings, chainOk, covered, settings, onInstall, onStart, onSettings, onLang, onGroup, onTamper, onReset, onPlay }: {
  ctx: Ctx; meetings: MeetingView[]; chainOk: boolean; covered: boolean; settings: Settings; onInstall?(): void; onStart(): void; onSettings(s: Settings): void; onLang(l: Lang): void; onGroup?(g: Group): Promise<void>;
  onTamper(): Promise<boolean>; onReset(): Promise<void>; onPlay?(): void;
}) {
  const { lang, group, meeting } = ctx;
  const [showSet, setShowSet] = useState(false);
  const [which, setWhich] = useState<string[]>([]);
  const [tips, setTips] = useState(false);
  // the tips wait behind the ? button so Start meeting stays in view; ?tips opens them
  useEffect(() => { if (new URLSearchParams(location.search).has('tips')) setTips(true); }, []);
  const helpRef = useRef<HTMLButtonElement>(null);
  const tipsRef = useRef<HTMLDivElement>(null);
  const whichRef = useRef<HTMLDivElement>(null);
  // whose balance waits for her yes to "this will be read aloud"
  const privFor = useRef<string | null>(null);
  const missRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (which.length > 0) { showAboveDock(whichRef.current); whichRef.current?.focus({ preventScroll: true }); } }, [which]);
  const [miss, setMiss] = useState('');
  const [mic, setMic] = useState<MicHeard | null>(null);
  const [answer, setAnswer] = useState('');
  useEffect(() => { if (miss) showAboveDock(missRef.current); }, [miss]);
  const present = meeting ? group.members.filter((m) => meeting.attendance[m.id] === 'present') : [];
  const onResult = (alts: string[]) => {
    const mc = micCheckOf(alts, lang);
    // words in the wrong script still count when they are clear ("start meeting" in a Telugu room); the warning stays on
    // screen and is said only when nothing in them was understood
    if (mc) setMic(mc);
    const latinSay = mc?.latin ? Object.fromEntries(LANGS.map((l) => [l, ui('micLatin', l, { heard: mc.heard })])) as Texts : null;
    const a = alts.join(' ');
    if (privFor.current) {
      const who = privFor.current; privFor.current = null;
      const ans = privacyAnswer(alts[0] ?? '');
      const tx = ans === 'yes' ? privateBalanceText(group, ctx.log, who) : ans === 'no' ? privacyDeclined() : null;
      if (tx) { setAnswer(pickText(tx, lang)); ctx.speakT(tx); ctx.openPassbook(who); return; }
    }
    const offered = !!miss;
    setMiss(''); setAnswer('');
    // "ee nela entha vachindi" and the like: answered from the books, nothing is saved
    const q = groupAsk(alts[0] ?? '');
    if (q) { const tx = groupAnswer(q, group, ctx.log, meeting?.id); setAnswer(pickText(tx, lang)); ctx.speakT(q === 'overdue' ? aloud(tx) : tx); return; }
    // every member's name, so a member marked absent is named on the loan screen instead of a present one who sounds alike
    const asked = meeting && alts.find((x) => loanFor(x, group.members.map((m) => m.name)));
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
        // "Saraswathi passbook" asks for the page, not for a balance said to the room: open it on screen, read nothing out
        if (b?.kind === 'ok' && hasCmd(a, 'passbook') && !hasCmd(a, 'balance')) { ctx.openPassbook(b.balance.memberId); return; }
        if (b?.kind === 'ok' && !privateOn()) { privFor.current = b.balance.memberId; const ask = privacyAsk(); setAnswer(pickText(ask, lang)); ctx.speakT(ask); return; }
        if (b?.kind === 'ok') { setAnswer(pickText(b.text, lang)); ctx.speakT(aloud(b.text)); }
        ctx.openPassbook(b?.kind === 'ok' ? b.balance.memberId : null);
      }
    }
    // never just "not understood": say what was heard and offer the likely step as a tap
    else if (latinSay) ctx.speakT(latinSay);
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
          <LangByEar lang={lang} onPick={onLang} />
        </div>
        <div className="hero">
        <button ref={helpRef} className="pill help" aria-expanded={tips} aria-label={str('help', lang)} onClick={toggleTips}>?</button>
        <p className="tagline">{ui('heroLine', lang)}</p>
        <h1 className="gname">{group.name}</h1>
        <div className={'chain ' + (chainOk ? 'ok' : 'bad')}>{chainOk ? <Icon name="lock" size={16} /> : <Icon name="alert" size={16} />}{chainOk ? (!covered && ctx.log.some((e) => e.type === 'start') ? str('booksOpenNot', lang) : t('chainOk', lang)) : t('banTampered', lang)}
          {ctx.log.length > 0 && ' · ' + (ctx.log.length === 1 ? str('entry1', lang) : str('entries', lang, { n: ctx.log.length }))}</div>
        <div className={'booksage' + (booksBehind(age) ? ' late' : '')} role="status"><Icon name={booksBehind(age) ? 'alert' : 'calendar'} size={16} /> {pickText(groupSay.booksAge(age), lang)}</div>
        {tips && (
          <div ref={tipsRef} tabIndex={-1} className="tips" role="note">
            <b>{str('tipsTitle', lang)}</b>
            <ol><li>{str('tip1', lang)}</li><li>{str('tip2', lang)}</li><li>{str('tip3', lang)}</li></ol>
            <button className="mini" onClick={() => { setTips(false); helpRef.current?.focus(); }}>{str('gotIt', lang)}</button>
          </div>
        )}
        {/* the three numbers come from src/about.ts, which tests/about.test.ts checks against the real test files */}
        <button className="proof" data-proof aria-label={str('about', lang)} onClick={() => ctx.go('about')}>
          <span><b>{ABOUT_FACTS.corpus}</b>{ui('proofPhrases', lang)}</span>
          <span><b>{ABOUT_FACTS.tamperTests}</b>{ui('proofTamper', lang)}</span>
          <span><b>{LANGS.length}</b>{ui('proofLangs', lang)}</span>
        </button>
        <button className="startbig" data-start aria-label={t(meeting ? 'resume' : 'start', lang)} onClick={meeting ? resume : onStart}>
          <span className="sbcircle" aria-hidden="true"><Icon name="play" size={44} /></span>
          <Bi text={t(meeting ? 'resume' : 'start', lang)} en={t(meeting ? 'resume' : 'start', 'en')} lang={lang} />
        </button>
        {!meeting && <MicCheck lang={lang} heard={mic} onKeypad={() => ctx.setMode('keypad')} />}
        {present.length > 0 && <button className="secondary" data-loanfor onClick={() => ctx.openLoan('')}><Icon name="plus" /> {t('loanFor', lang)}</button>}
        {onPlay && group.sample && !meeting && (
          <button className="mini sample" aria-label={str('demoPlay', lang)} onClick={onPlay}><Icon name="play" size={16} /> {str('demoPlay', lang)}</button>
        )}
        </div>
        <div className="card saycard">
          <h2>{str('sayTitle', lang)}</h2>
          <div className="saylist">
            <button className="sayrow go" onClick={meeting ? resume : () => tryIt(hint('start', lang))}><span><Icon name="play" size={14} /> {t(meeting ? 'resume' : 'start', lang)}</span><b>“{hint('start', lang)}”</b></button>
            <div className="sayrow"><span>{str('stTurns', lang)}</span><b>“{ph.turn}”</b></div>
            <button className="sayrow go" onClick={() => tryIt(ph.balance)}><span><Icon name="play" size={14} /> {t('balance', lang)}</span><b>“{ph.balance}”</b></button>
          </div>
        </div>
        <div className="whatfor">
          <p>{str('whatFor', lang)}</p>
          <dl className="stat4" data-tiles>{(() => { const n = homeTiles(group, ctx.members, meetings); return ([
            ['tileMembers', String(n.members)], ['tilePool', '₹' + inr(n.pool)], ['tileLoans', '₹' + inr(n.loans)], ['tileCash', '₹' + inr(n.cash)],
          ] as const).map(([k, v]) => <div key={k} data-tile={k}><dt>{ui(k, lang)}</dt><dd>{v}</dd></div>); })()}</dl>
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
        {showSet && <Suspense fallback={null}><HomeSettings ctx={ctx} settings={settings} onSettings={onSettings} onGroup={onGroup} onTamper={onTamper} onReset={onReset} onPlay={onPlay} /></Suspense>}
      </div>
      <aside className="side always">
        <div className="sayfull">
        <h2>{str('sayTitle', lang)}</h2>
        <div className="muted">{str('sayTap', lang)}</div>
        <div className="saylist">
          <button className="sayrow go" onClick={meeting ? resume : () => tryIt(hint('start', lang))}><span><Icon name="play" size={14} /> {t(meeting ? 'resume' : 'start', lang)}</span><b>“{hint('start', lang)}”</b></button>
          <div className="sayrow"><span>{str('stRoll', lang)}</span><b>“{ph.roll}”</b></div>
          <div className="sayrow"><span>{str('stTurns', lang)}</span><b>“{ph.turn}”</b></div>
          <div className="sayrow"><span>{str('stLoans', lang)}</span><b>“{ph.loan}”</b></div>
          <button className="sayrow go" onClick={() => tryIt(ph.balance)}><span><Icon name="play" size={14} /> {t('balance', lang)}</span><b>“{ph.balance}”</b></button>
        </div>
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
