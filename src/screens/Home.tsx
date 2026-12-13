import { asksCluster, clusterRow, cw, sampleNeighbours, type ClusterRow } from '../cluster';
import { addBooksSlot, allBooks, chooseSlot, currentSlot, phoneGroups, type Slot } from '../groups';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { dropSaid, endSaid, es } from '../app/endStrings';
import { gs } from '../features/groupStrings';
import { aloud, privateOn } from '../app/prefs';
import { privacyAnswer, privacyAsk, privacyDeclined, privateBalanceText } from '../features/privateBalance';
import { LANGS, LANG_NAMES, pickText, type Texts } from '../lang';
import { answerAsk, intentHint, type Intent } from '../intent';
import type { Lang, MeetingView } from '../ledger';
import { hasCmd, matchName } from '../parser';
import { inr, t, say } from '../i18n';
import { rt } from '../reports/strings';
import type { Settings } from '../store';
import type { Ctx } from '../app/ctx';
import { str } from './strings';
import { homeWord } from './homeWords';
import { loanFor } from '../loanIntent';
import { Icon } from '../app/icons';
import { micTap } from '../app/ui';
import MembersBox from './MembersBox';
import { asksRepay, groupSaid, memberAsk } from '../features/memberWords';
import { groupAnswer, groupAsk } from '../groupAsk';
import { myBalance } from '../features/summary';
import { ui } from '../app/uiStrings';
import { activeMembers, type Group } from '../ledger';

const HomeSettings = lazy(() => import('./HomeSettings'));

export default function Home({ ctx, showSet, meetings: _meetings, chainOk: _chainOk, covered: _covered, settings, onInstall, onStart, onSettings, onLang, onGroup, onTamper, onReset, onPlay, onEnd, onDiscard }: {
  ctx: Ctx; showSet: boolean; meetings: MeetingView[]; chainOk: boolean; covered: boolean; settings: Settings; onInstall?(): void; onStart(listenNow?: boolean): void; onSettings(s: Settings): void; onLang(l: Lang): void; onGroup?(g: Group): Promise<void>;
  onTamper(): Promise<boolean>; onReset(): Promise<void>; onPlay?(): void; onEnd?(): Promise<void>; onDiscard?(): Promise<void>;
}) {
  const { lang, group, meeting } = ctx;
  const [groupsOpen, setGroupsOpen] = useState(false);
  // 0: nothing asked, 1: close the meeting?, 2: delete everything from it?
  const [endStep, setEndStepS] = useState(0);
  const endRef = useRef(0);
  const setEndStep = (n: number) => { endRef.current = n; setEndStepS(n); };
  const [which, setWhich] = useState<string[]>([]);
  const [miss, setMiss] = useState('');
  const [answer, setAnswer] = useState('');
  // the members box: whose card is open, and the loan amount it is checked for
  const [pick, setPick] = useState<string | null>(null);
  const [amount, setAmount] = useState(5000);
  const readRef = useRef<(() => void) | null>(null);
  const whichCard = useRef(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  useEffect(() => { let live = true; void phoneGroups().then((l) => { if (live) setSlots(l); }); return () => { live = false; }; }, []);
  const privFor = useRef<string | null>(null);

  const showMember = (name: string, sum: number | null = null) => {
    const m = group.members.find((x) => x.name === name);
    if (!m) return;
    setWhich([]); setGroupsOpen(false); setPick(m.id);
    if (sum) setAmount(sum);
  };
  /** A name opens her card, shown and not spoken; with her card open an amount or "read it" is about her. */
  const members = (text: string): boolean => {
    const x = memberAsk(text, activeMembers(group, ctx.members).map((m) => m.name), !!pick);
    if (!x) return false;
    if (x.do === 'list') { setPick(null); setWhich([]); setGroupsOpen(false); }
    else if (x.do === 'read') readRef.current?.();
    else if (x.do === 'amount') { if (x.amount) setAmount(x.amount); }
    else if (x.do === 'show') showMember(x.name, x.amount);
    else { whichCard.current = true; if (x.amount) setAmount(x.amount); setWhich(x.names); }
    return true;
  };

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
    // the end-meeting question answers by voice and typing as well as by its buttons
    if (meeting && alts.some(dropSaid)) { setEndStep(2); return; }
    if (meeting && endRef.current) {
      const step = endRef.current;
      if (hasCmd(a, 'no')) { setEndStep(step === 2 ? 1 : 0); return; }
      if (hasCmd(a, 'yes')) { setEndStep(0); void (step === 2 ? onDiscard?.() : onEnd?.()); return; }
    }
    if (meeting && alts.some(endSaid)) { setEndStep(1); return; }
    if (alts.some(asksCluster)) { setGroupsOpen(true); return; }
    const q = groupAsk(alts[0] ?? '');
    if (q) { const tx = groupAnswer(q, group, ctx.log, meeting?.id); setAnswer(pickText(tx, lang)); ctx.speakT(q === 'overdue' ? aloud(tx) : tx); return; }
    const to = groupSaid(alts[0] ?? '', [...slots, ...demoSlots(group, slots)]);
    if (to) { openSlot(to, group); return; }
    if (asksRepay(alts[0] ?? '') && members(alts[0] ?? '')) return;
    const asked = meeting && alts.find((x) => loanFor(x, group.members.map((m) => m.name)));
    if (asked) { ctx.openLoan(asked); return; }
    if (hasCmd(a, 'start') || (offered && hasCmd(a, 'yes'))) { onStart(true); return; }
    if (hasCmd(a, 'balance') || hasCmd(a, 'passbook')) {
      const r = matchName(a, group.members.map((m) => m.name));
      if (r.ambiguous) {
        whichCard.current = false; setWhich(r.close);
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
    } else if (members(alts[0] ?? '')) {
      return;
    } else if (!ctx.understand(alts[0] ?? '', { screen: 'home' }, onIntent)) {
      // shown, not spoken: the home mic stays open, so talk in the room must not set the phone talking
      setMiss(str('homeMean', lang, { said: alts[0] ?? '' }));
    }
  };

  const onIntent = (x: Intent, sentence: string | null) => {
    const reply = (tx: Texts, money = false) => { setAnswer(pickText(tx, lang)); ctx.speakT(money ? aloud(tx) : tx); };
    if (x.action === 'ask' && x.kind === 'member_balance' && x.member) showMember(x.member);
    else if (x.action === 'ask') reply(answerAsk(x.kind, group, ctx.log, meeting?.id, x.member), x.kind === 'overdue' || x.kind === 'member_balance');
    else if (x.action === 'loan_request' && meeting) ctx.openLoan(sentence!, group.members.find((m) => m.name === x.member)?.id);
    else if (x.action === 'open' && (x.screen === 'loan' || x.screen === 'close') && meeting) ctx.go('live');
    else if (x.action === 'pick_member') showMember(x.name);
    else if (x.action === 'loan_request' && x.member) showMember(x.member, x.amount ?? null);
    else reply(intentHint(x.action === 'none' ? x.reason : 'unclear'));
  };

  const quickListen = () => ctx.listen(onResult);
  // typed words and the sample meeting reach this screen the same way speech does; Settings has the app's own listener
  if (!showSet) {
    ctx.talkRef.current = quickListen;
    ctx.subBack.current = () => {
      if (!groupsOpen && !endStep && !which.length && !pick) return false;
      setGroupsOpen(false); setPick(null); setEndStep(0); setWhich([]);
      return true;
    };
  }

  if (showSet) return <section className="home-set-page">
    <div className="home-set-head">
      <button className="back" onClick={() => ctx.back()}><Icon name="back" /> {str('back', lang)}</button>
      <h1>{t('settings', lang)}</h1>
    </div>
    <div className="home-set-body">
    <Suspense fallback={null}><HomeSettings ctx={ctx} settings={settings} onSettings={onSettings} onGroup={onGroup} onTamper={onTamper} onReset={onReset} onPlay={group.sample ? onPlay : undefined} /></Suspense>
    {onInstall && <button className="secondary" aria-label={str('install', lang)} onClick={onInstall}><Icon name="download" /> {str('install', lang)}</button>}
    </div>
  </section>;

  return <section className="home-clean">
    <div className="home-clean-head">
      <GroupPick ctx={ctx} />
      <select aria-label={t('language', lang)} value={lang} onChange={(event) => onLang(event.target.value as Lang)}>
        {LANGS.map((l) => <option key={l} value={l} lang={l === 'od' ? 'or' : l}>{LANG_NAMES[l]}</option>)}
      </select>
    </div>
    <div className="home-card">
      <p className="home-line">{homeWord('line', lang)}</p>
      <button className={'home-mic' + (ctx.listening ? ' on' : '')} aria-label={t('talk', lang)} aria-pressed={ctx.listening} onClick={() => micTap(ctx, quickListen)}><Icon name="mic" size={52} /></button>
      <p className="home-heard" role="status">{ctx.interim || (ctx.sending ? '…' : t(ctx.listening ? 'listening' : 'talk', lang))}</p>
      <button className="home-start" data-start aria-label={t(meeting ? 'resume' : 'start', lang)} onClick={() => onStart(true)}>
        <span className="home-go">{t(meeting ? 'resume' : 'start', lang)}</span>
      </button>
      {group.sample && onPlay && !meeting && <button className="home-sample" onClick={onPlay}><Icon name="play" size={16} /> {str('demoPlay', lang)}</button>}
      {meeting && onEnd && endStep === 0 && <button className="home-end" onClick={() => setEndStep(1)}>{es('end', lang)}</button>}
      {meeting && endStep === 1 && <div className="home-end-ask" role="group" aria-label={es('ask', lang)}>
        <p>{es('ask', lang)}</p>
        <button onClick={() => { setEndStep(0); void onEnd?.(); }}>{t('yes', lang)}</button>
        <button onClick={() => setEndStep(0)}>{t('no', lang)}</button>
        {onDiscard && <button className="is-drop" onClick={() => setEndStep(2)}>{es('discard', lang)}</button>}
      </div>}
      {meeting && endStep === 2 && <div className="home-end-ask is-drop" role="group" aria-label={es('sure', lang)}>
        <p>{es('sure', lang)}</p>
        <button className="is-drop" onClick={() => { setEndStep(0); void onDiscard?.(); }}>{t('yes', lang)}</button>
        <button onClick={() => setEndStep(1)}>{t('no', lang)}</button>
      </div>}
    </div>
    {miss && <div className="home-clean-message" role="status">{miss}</div>}
    {answer && <div className="home-clean-message" role="status">{answer}</div>}
    {which.length > 0 && <div className="home-clean-message home-who" role="group" aria-label={t('whichOne', lang)}>
      {which.map((name) => <button key={name} onClick={() => whichCard.current ? showMember(name) : ctx.openPassbook(group.members.find((m) => m.name === name)!.id)}>{name}</button>)}
    </div>}
    <nav className="home-clean-links" aria-label={t('home', lang)}>
      <button onClick={() => ctx.go('records')}><Icon name="book" size={22} />{t('records', lang)}</button>
      <button onClick={() => ctx.go('reports')}><Icon name="chart" size={22} />{rt('title', lang)}</button>
      <button onClick={() => ctx.go('settings')}><Icon name="gear" size={22} />{t('settings', lang)}</button>
    </nav>
    <div className="home-side">
      {!groupsOpen && <MembersBox ctx={ctx} pick={pick} setPick={setPick} amount={amount} setAmount={setAmount} readRef={readRef} />}
      {!pick && <GroupsBox ctx={ctx} open={groupsOpen} setOpen={setGroupsOpen} />}
    </div>
  </section>;
}

const localDay = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
type Pick1 = Slot & { books?: ReturnType<typeof sampleNeighbours>[number] };
/** the demo neighbours, until each has been picked once and is saved as a group of its own */
const demoSlots = (group: Group, saved: Slot[]): Pick1[] => (group.sample ? sampleNeighbours(localDay()).filter((n) => !saved.some((s) => s.name === n.group.name)).map((n) => ({ id: n.id, name: n.group.name, books: n })) : []);
/** Opens another group: the same step for the list and for "switch to ... group". */
const openSlot = (s: Pick1, group: Group) => {
  if (s.books) { void addBooksSlot({ ...s.books.group, sample: false, lang: group.lang }, s.books.log).then(() => location.assign(location.pathname)); return; }
  if (s.id === currentSlot()) return;
  chooseSlot(s.id); location.assign(location.pathname);
};

/** The group name with a drop-down: switch to another group on this phone, or start a new one. */
function GroupPick({ ctx }: { ctx: Ctx }) {
  const { lang, group } = ctx;
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Slot[]>([]);
  const cur = currentSlot();
  const box = useRef<HTMLDivElement>(null);
  // the demo neighbours become real books the first time they are picked
  const demo = demoSlots(group, list);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void phoneGroups().then((l) => { if (live) setList(l); });
    const shut = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', shut);
    return () => { live = false; document.removeEventListener('pointerdown', shut); };
  }, [open]);
  return <div className="home-pick" ref={box}>
    <button className="home-pick-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
      <h1>{group.name}</h1><span aria-hidden="true">{open ? '▴' : '▾'}</span>
    </button>
    {open && <ul className="home-pick-menu" role="listbox" aria-label={cw('title', lang)}>
      {list.map((s) => <li key={s.id}><button role="option" aria-selected={s.id === cur} onClick={() => { setOpen(false); openSlot(s, group); }}>{s.name}{s.id === cur && <Icon name="check" size={18} />}</button></li>)}
      {demo.map((n) => <li key={n.id}><button role="option" aria-selected={false} onClick={() => { setOpen(false); openSlot(n, group); }}>{n.name}</button></li>)}
      <li><button className="home-pick-new" onClick={() => { setOpen(false); ctx.go('setup'); }}><Icon name="plus" size={18} /> {t('newGroup', lang)}</button></li>
    </ul>}
  </div>;
}

/** Every group on this phone: open the list, tap a group for its overview, switch to it from there. */
function GroupsBox({ ctx, open, setOpen }: { ctx: Ctx; open: boolean; setOpen(v: boolean): void }) {
  const { lang, group, log } = ctx;
  const [rows, setRows] = useState<{ row: ClusterRow; names: string[] }[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const cur = currentSlot();
  useEffect(() => {
    if (!open) return;
    let live = true;
    const now = new Date();
    const today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
    void allBooks().then((saved) => {
      if (!live) return;
      const books = saved.length ? saved : [{ id: cur, group, log }, ...(group.sample ? sampleNeighbours(today) : [])];
      setRows(books.map((b) => ({ row: clusterRow(b.id, b.group, b.log, today), names: b.group.members.map((m) => m.name) })));
    });
    return () => { live = false; };
  }, [open, group, log]);
  return <aside className="home-groups">
    <button className="home-groups-head" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Icon name="users" size={22} />{cw('title', lang)}<span aria-hidden="true">{open ? '▴' : '▾'}</span>
    </button>
    {open && rows && <ul>
      {rows.map(({ row, names }) => <li key={row.id}>
        <button className={'home-groups-name' + (pick === row.id ? ' on' : '')} aria-expanded={pick === row.id} onClick={() => setPick(pick === row.id ? null : row.id)}>
          <b>{row.name}</b>{row.id === cur && <Icon name="check" size={18} />}
        </button>
        {pick === row.id && <div className="home-groups-info">
          <dl>
            <div><dt>{gs('members', lang)}</dt><dd>{row.members}</dd></div>
            <div><dt>{gs('savings', lang)}</dt><dd>₹{inr(row.savings)}</dd></div>
            <div><dt>{gs('loansOut', lang)}</dt><dd>₹{inr(row.loansOut)}</dd></div>
          </dl>
          <p>{names.join(', ')}</p>
          {!row.sample && row.id !== cur && <button className="home-groups-use" onClick={() => { chooseSlot(row.id); location.assign(location.pathname); }}>{es('use', lang)}</button>}
        </div>}
      </li>)}
    </ul>}
  </aside>;
}
