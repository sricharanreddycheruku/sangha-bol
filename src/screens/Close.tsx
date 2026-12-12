import { useEffect, useRef, useState } from 'react';
import { absentUnpaid, activeMembers, inMeeting, bankBook, cashView, exitSettlement, meetingGaps, replay, type Lang } from '../ledger';
import { chooseAlternative, hasCmd, parseNumber } from '../parser';
import { t, say, inr, quoted, cashLine, type LabelKey } from '../i18n';
import type { Texts } from '../app/ctx';
import type { Ctx } from '../app/ctx';
import { Bi, Dock, buzz, showAboveDock } from '../app/ui';
import { Icon } from '../app/icons';
import { loanReceiptsFor, receiptCode, receiptsFor, spellCode } from '../reports/receipts';
import { rt, rtf } from '../reports/strings';
import { str, strT } from './strings';
import StopSpeak from './StopSpeak';
import { oneShot } from '../app/auto';
import TrialCard from '../reports/TrialCard';
import CashCount, { statusLine } from '../reports/CashCount';
import { joinLines, reconcile, suspectLine } from '../reports/reconcile';
import { minutes, shortMinutes, waLink, openWa } from '../reports/minutes';
import { monthSpoken, monthSummary, nextDue, nextDueSpoken, type MonthSummary } from '../features/summary';
import { bankReminder } from '../features/loanGuards';
import { ReminderList } from '../features/ReminderList';
import { GradeCard } from '../features/GradeCard';
import { asClosed } from '../features/closeView';
import { defaultWatch, watchSpoken } from '../features/defaultWatch';
import { ui } from '../app/uiStrings';
import { joinT } from '../features/join';
import { LANGS, pickText } from '../lang';
import type { Entry } from '../ledger';
import { getRate } from '../speech';
import { litTimes } from './turnLogic';
import { tidyNotes } from '../features/aob';
import { vs, vsAll } from '../features/voiceStrings';
import { ev, evT } from '../features/eventStrings';
import { parseExit } from '../rollcall';

// "lock it", "lock cheyyi", "लॉक करो", "seal": the same as the Lock button
const LOCK_RE = /^(?:please )?(?:lock|lock it|lock the books|lock the meeting|seal|seal it|seal the meeting|lock (?:cheyyi|cheyandi|chey|karo|kar do|kijiye)|లాక్|లాక్ (?:చేయి|చెయ్యి|చేయండి|చెయ్యండి)|లాక్ చేద్దాం|ముద్ర వేయండి|ముద్ర వెయ్యి|लॉक|लॉक करो|लॉक कर दो|लॉक कीजिए|सील करो)(?: please)?$/;
const saysLock = (text: string): boolean => LOCK_RE.test(text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim());
export default function Close({ ctx, chainOk }: { ctx: Ctx; chainOk: boolean }) {
  const { meeting, lang, group } = ctx;
  const x = meeting!.totals;
  const tri = (f: (l: Lang) => string): Texts => ({ te: f('te'), hi: f('hi'), en: f('en') });
  const nameOf = (id: string) => group.members.find((m) => m.id === id)?.name ?? id;
  // present members with no saved turn and members never marked: the close summary names them first
  const gone = group.members.filter((m) => ctx.members[m.id]?.exited).map((m) => m.id);
  const gaps = meetingGaps(group, meeting!, gone);
  const gapIds = [...gaps.unpaid, ...gaps.unmarked];
  const gapLine = (l: Lang) => rtf('gapsSay', l, { n: gapIds.length, names: gapIds.map(nameOf).join(', ') });
  // blind count: the book cash stays hidden until the box is counted, so nobody can just read it off the screen
  const [counted, setCounted] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const blind = x.cash >= 0 && counted === null && !shown;
  const totals: Texts = blind ? Object.fromEntries(LANGS.map((l) => [l, say.totals(x)[l].replace(cashLine(x.cash, l), ui('blindAsk', l))])) as Texts : say.totals(x);
  // while the totals are read, the row being said lights up, so a member who cannot read follows along
  const [lit, setLit] = useState(-1);
  const litT = useRef<number[]>([]);
  const readTotals = (gapsFirst = false) => {
    litT.current.forEach(clearTimeout);
    ctx.speakT(gapsFirst ? tri((l) => gapLine(l) + ' ' + totals[l]) : totals);
    const at = litTimes(pickText(totals, lang), gapsFirst ? gapLine(lang).length : 0, getRate());
    litT.current = [...at.map((ms, i) => window.setTimeout(() => setLit(i), ms)), window.setTimeout(() => setLit(-1), at[at.length - 1] + 2500)];
  };
  useEffect(() => { readTotals(gapIds.length > 0); return () => litT.current.forEach(clearTimeout); }, []);
  // one lock per tap or word, even when a stale result or a double tap arrives
  const lockOnce = useRef(oneShot()).current;
  const [pick, setPick] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // why the box differs from the book, said or typed; refs because a voice result can arrive in an older render
  const [reason, setReasonS] = useState('');
  // any other business: what she said waits in draft until a yes; notes holds the accepted lines for the close entry
  const [aobText, setAobText] = useState('');
  const [draft, setDraftS] = useState<string[]>([]);
  const [notes, setNotesS] = useState<string[]>([]);
  const [tidying, setTidying] = useState(false);
  const aob = useRef({ hearing: false, draft: [] as string[], notes: [] as string[] }).current;
  const setDraft = (v: string[]) => { aob.draft = v; setDraftS(v); };
  const setNotes = (v: string[]) => { aob.notes = v; setNotesS(v); };
  const tidy = async (heard: string) => {
    if (!heard.trim()) return;
    setTidying(true);
    const got = await tidyNotes(heard, lang, group.members.map((m) => m.name));
    setTidying(false);
    if (!got.lines.length) return;
    setDraft(got.lines);
    ctx.speakT(vsAll('aobAsk', { lines: got.lines.map((l) => l.replace(/[.?!।॥]+$/, '')).join('. ') }));
  };
  const speakNotes = () => { aob.hearing = true; setDraft([]); ctx.listen(onResult, () => { aob.hearing = false; }); };
  const answerNotes = (yes: boolean) => {
    if (yes) setNotes([...aob.notes, ...aob.draft].slice(0, 10));
    setDraft([]); setAobText('');
    ctx.speakT(vsAll(yes ? 'aobAdded' : 'aobDropped'));
  };
  // a member leaving the group: picked, read back with her settlement, written only after a yes
  const live = activeMembers(group, ctx.members);
  const [exitPick, setExitPick] = useState('');
  const [exitAsk, setExitAskS] = useState<string | null>(null);
  const exitRef = useRef<string | null>(null), exitBox = useRef<HTMLDivElement>(null);
  const setExitAsk = (id: string | null) => { exitRef.current = id; setExitAskS(id); };
  const exitText = (id: string) => {
    const s = exitSettlement(ctx.members[id]);
    return evT(s.payout >= 0 ? 'exitAsk' : 'exitAskPays', { name: nameOf(id), savings: '₹' + inr(s.savings), loan: '₹' + inr(s.loan), pay: '₹' + inr(Math.abs(s.payout)) });
  };
  const askExit = (id: string) => { if (!id) return; setExitAsk(id); ctx.speakT(joinT(exitText(id), evT('exitNote'))); };
  const saveExit = async () => {
    const id = exitRef.current;
    setExitAsk(null);
    if (!id || ctx.members[id]?.exited) return;
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'exit', member: id, values: exitSettlement(ctx.members[id]), alternatives: [], chosenText: '', mode: ctx.mode, corrects: null });
    } catch { return; }
    buzz(); setExitPick('');
    ctx.speakT(evT('exitDone', { name: nameOf(id) }));
  };
  // the bank passbook balance said at close, against what the books say; a check written into the close entry, never money
  const [bankIn, setBankIn] = useState('');
  const [bankSaid, setBankSaidS] = useState<number | null>(null);
  const bankRef = useRef<number | null>(null), bankHearing = useRef(false);
  const books = bankBook(replay(group, ctx.log).meetings, meeting!.id);
  const bankLine = (b: number) => books === null ? evT('bankFirst', { bank: '₹' + inr(b) })
    : evT(b === books ? 'bankMatch' : b > books ? 'bankMore' : 'bankLess', { bank: '₹' + inr(b), books: '₹' + inr(books), diff: '₹' + inr(Math.abs(b - books)) });
  const checkBank = (b: number) => { bankRef.current = b; setBankSaidS(b); ctx.speakT(bankLine(b)); };
  const countedRef = useRef<number | null>(null), reasonRef = useRef(''), askingReason = useRef(false);
  const setReason = (r: string) => { reasonRef.current = r; setReasonS(r); };
  // a lock with gaps or an unexplained cash difference needs a second yes; warnedAt keeps a double tap from counting as both
  const [warn, setWarn] = useState<'' | 'gaps' | 'reason'>('');
  const warned = useRef({ gaps: false, reason: false, at: 0 });
  const warnRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (warn) showAboveDock(warnRef.current); }, [warn]);
  // the short or over line must be in view after a count, not under the dock; when a reason is asked, its box too
  useEffect(() => { if (counted !== null) showAboveDock(document.querySelector('.reasonbox') ?? document.querySelector('.cashcount')); }, [counted]);
  const count = (n: number) => {
    setCounted(n); countedRef.current = n;
    const r = reconcile(group, meeting!, ctx.members, n);
    askingReason.current = r.status !== 'match' && !reasonRef.current;
    ctx.speakT(tri((l) => joinLines([statusLine(r, l), suspectLine(r, nameOf, l), askingReason.current ? rt('reasonAsk', l) : ''])));
  };
  const goTurn = (id: string) => {
    const queue = group.members.filter((m) => meeting!.attendance[m.id] === 'present' && !ctx.members[m.id]?.exited);
    ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: Math.max(0, queue.findIndex((m) => m.id === id)) }); ctx.go('turn');
  };
  const goRoll = (id: string) => {
    ctx.setSession({ meetingId: meeting!.id, step: 'rollcall', index: Math.max(0, group.members.findIndex((m) => m.id === id)) }); ctx.go('rollcall');
  };
  const pickRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (exitAsk) showAboveDock(exitBox.current); }, [exitAsk]);
  useEffect(() => { if (pick.length > 0) { showAboveDock(pickRef.current); pickRef.current?.focus({ preventScroll: true }); } }, [pick]);
  const copyCode = async (id: string, code: string) => {
    try { await navigator.clipboard?.writeText(code); } catch { /* clipboard unavailable */ }
    setCopiedId(id);
  };
  // the month in one spoken line, and the bank instalment when one is set; said again after the lock
  const bank = bankReminder(group.bankDue ?? null);
  const monthLine = (log: Entry[], cnt: number | null): Texts | null => {
    const s0 = monthSummary(group, log, meeting!.id);
    if (!s0) return null;
    const s1: MonthSummary = cnt === null ? s0 : { ...s0, cash: cnt === x.cash ? 'match' : 'off' };
    const m = monthSpoken(s1);
    return joinT(m, bank?.text);
  };
  const month = monthLine(ctx.log, counted);
  const lock = async () => {
    const w = warned.current;
    if (w.at && Date.now() - w.at < 800) return;
    if (gapIds.length && !w.gaps) {
      w.gaps = true; w.at = Date.now(); setWarn('gaps');
      ctx.speakT(tri((l) => gapLine(l) + ' ' + rt('gapsAgain', l))); return;
    }
    const c = countedRef.current, why = reasonRef.current.trim().slice(0, 240);
    if (c !== null && c !== x.cash && !why && !w.reason) {
      w.reason = true; w.at = Date.now(); askingReason.current = true; setWarn('reason');
      ctx.speakT(tri((l) => rt('reasonAsk', l) + ' ' + rt('gapsAgain', l))); return;
    }
    if (!lockOnce.take()) return;
    let e: Entry;
    const cash = c === null ? {} : c !== x.cash && why ? { counted: c, cashReason: why } : { counted: c };
    try {
      e = await ctx.append({ meetingId: meeting!.id, type: 'close', member: null, values: { totals: x, absentUnpaid: absentUnpaid(meeting!), ...cash, ...(aob.notes.length ? { notes: aob.notes } : {}), ...(bankRef.current !== null ? { bank: bankRef.current } : {}) }, alternatives: [], chosenText: '',
        mode: ctx.mode, corrects: null });
    } catch { lockOnce.reset(); return; } // the save-failed banner explains; the secretary can try again
    buzz();
    // the seal code, said one character at a time, for the paper minutes book
    const sealT: Texts = Object.fromEntries(LANGS.map((l) => [l, ui('sealSay', l, { code: spellCode(receiptCode(e)) })])) as Texts;
    const said = monthLine([...ctx.log, e], c);
    // members with two or more missed or short instalments are named once, after the month and before the seal
    const warn = watchSpoken(defaultWatch(group, [...ctx.log, e]));
    const head = said && warn ? joinT(said, warn) : said ?? warn;
    ctx.speakT(head ? joinT(head, sealT) : sealT);
    ctx.setSession(null); ctx.go('records');
  };
  const onResult = (alts: string[]) => {
    const best = chooseAlternative(alts, {});
    // "yes" and "no" among the guesses: the secretary picks, nothing is locked
    if (best.ambiguous === 'consent') { setPick(best.choices); ctx.speakT(strT('whichOne')); return; }
    setPick([]);
    // the notes step owns this answer: what she said is the notes, or the yes/no for them; never a lock
    if (aob.hearing) { aob.hearing = false; void tidy(best.text); return; }
    if (aob.draft.length && (hasCmd(best.text, 'yes') || hasCmd(best.text, 'no'))) { answerNotes(!hasCmd(best.text, 'no')); return; }
    // the bank mic: the number said is the passbook balance
    if (bankHearing.current) { bankHearing.current = false; const b = parseNumber(best.text); if (b !== null) checkBank(b); else ctx.speakT(evT('bankAsk')); return; }
    // a settlement read back waits for its own yes or no, before any lock
    if (exitRef.current) {
      if (hasCmd(best.text, 'yes') && !hasCmd(best.text, 'no')) { void saveExit(); return; }
      if (hasCmd(best.text, 'no')) { setExitAsk(null); return; }
    }
    // "Rani group nunchi velipotundi": her settlement is worked out and read back
    const ex = parseExit(best.text, live.map((m) => m.name));
    if (ex && 'ask' in ex) { ctx.speakT(evT('whichMember', { names: ex.ask.join(', ') })); return; }
    if (ex) { const hit = live.find((m) => m.name === ex.name); if (hit) { setExitPick(hit.id); askExit(hit.id); } return; }
    const n = parseNumber(best.text);
    // while the reason is asked, what she says is the reason, unless it is a plain yes or a new count
    const said = best.text.trim(), words = said.split(/\s+/).length;
    const plainYes = saysLock(said) || (words <= 2 && (hasCmd(said, 'yes') || hasCmd(said, 'close')));
    if (askingReason.current && said && !plainYes && !(n !== null && words <= 3)) {
      setReason(said); askingReason.current = false;
      ctx.speakT(tri((l) => rt('reasonSaved', l) + ': ' + said)); return;
    }
    // on this screen "meeting mugiddam" means the same as yes: lock the books
    if (hasCmd(best.text, 'yes') || ((hasCmd(best.text, 'close') || saysLock(best.text)) && !hasCmd(best.text, 'no'))) lock(); else if (n !== null && !cv.withdraw) count(n); else readTotals();
  };
  const rows: [LabelKey, number, boolean][] = [
    ['presentCount', x.present, false], ['savings', x.savings, true], ['principal', x.principal, true],
    ['interest', x.interest, true], ['fines', x.fines, true], ['loansGiven', x.loansGiven, true],
  ];
  const codes = receiptsFor(meeting!), loanCodes = loanReceiptsFor(meeting!);
  // payment codes, then a code for each loan given today
  const rcRows = [
    ...group.members.filter((m) => codes[m.id]).map((m) => ({ key: m.id, label: m.name, code: codes[m.id] })),
    ...group.members.filter((m) => loanCodes[m.id]).map((m) => ({ key: m.id + '-loan', label: `${m.name} (${rt('loanWord', lang)})`, code: loanCodes[m.id] })),
  ];
  const unpaid = absentUnpaid(meeting!).map((id) => group.members.find((m) => m.id === id)?.name);
  const cv = cashView(x.cash);
  return (
    <section className="screen two">
      <div className="pane">
        <h1>{t('close', lang)}</h1>
        <div className={'cashbox' + (cv.withdraw ? ' out' : '') + (lit === rows.length ? ' on' : '')}><div className="lbl">{t(cv.withdraw ? 'withdraw' : 'cash', lang)}</div><div className="num xl">{blind ? '₹ ?' : '₹' + inr(cv.amount)}</div>
          <div className="cbhint">{blind ? ui('blindHint', lang) : str('lockHint', lang)}</div>
          {blind && <button type="button" className="mini showbook" onClick={() => setShown(true)}>{ui('showBook', lang)}</button>}</div>
        <div className="totals">{rows.map(([k, v, money], i) => <div key={k} className={'trow' + (lit === i ? ' on' : '')}><span>{t(k, lang)}</span><b>{money ? '₹' + inr(v) : `${v}/${inMeeting(group, meeting!).length}`}</b></div>)}</div>
        {!cv.withdraw && <CashCount ctx={ctx} counted={counted} onCount={count} />}
        {!cv.withdraw && counted !== null && counted !== x.cash && (
          <label className="reasonbox">{rt('reasonLabel', lang)}
            <input className="field" value={reason} maxLength={240} placeholder={rt('reasonAsk', lang)}
              onChange={(e) => { setReason(e.target.value); askingReason.current = false; }} />
          </label>
        )}
        {unpaid.length > 0 && <div className="flags"><Icon name="alert" size={16} /> {t('absent', lang)}: {unpaid.join(', ')}</div>}
        {gapIds.length > 0 && (
          <div className="flags gaps" role="group" aria-label={rt('gapsTitle', lang)}>
            <div><Icon name="alert" size={16} /> {rt('gapsTitle', lang)}</div>
            {([['gapsUnpaid', gaps.unpaid, goTurn], ['gapsUnmarked', gaps.unmarked, goRoll]] as const).map(([k, ids, go]) => ids.length > 0 && (
              <div key={k}><div className="muted">{rt(k, lang)}</div>
                <div className="row wrap">{ids.map((id) => (
                  <button key={id} type="button" className="mini" aria-label={rtf('goTo', lang, { name: nameOf(id) })} onClick={() => go(id)}>{nameOf(id)} <Icon name="fwd" size={16} /></button>
                ))}</div>
              </div>
            ))}
          </div>
        )}
        {warn && (
          <div ref={warnRef} className="readback" role="alert">
            {warn === 'gaps' ? gapLine(lang) : rt('reasonAsk', lang)} {rt('gapsAgain', lang)}
          </div>
        )}
        <div className="readback" aria-live="polite">{totals[lang]} <StopSpeak lang={lang} /></div>
        {month && (
          <div className="card monthsum" role="status">
            <div className="lbl">{ui('monthTitle', lang)}</div>
            <p>{pickText(month, lang)}</p>
            <button type="button" className="mini" onClick={() => ctx.speakT(month)}><Icon name="speaker" size={16} /> {ui('monthTitle', lang)}</button>
          </div>
        )}
        {bank?.overdue && <div className="note warn" role="alert"><Icon name="alert" size={16} /> {pickText(bank.text, lang)}</div>}
        <div className="row wrap">
          <button type="button" className="mini" aria-label={rt('hearTotals', lang)} onClick={() => readTotals()}>
            <Icon name="speaker" /> {rt('hearTotals', lang)}
          </button>
          <button className="secondary" aria-label={str('whatsapp', lang)} onClick={() => openWa(waLink([minutes(group, meeting!, lang, chainOk), shortMinutes(group, meeting!, lang, chainOk)]))}>
            <Icon name="chat" /> {str('whatsapp', lang)}
          </button>
        </div>
        <div className="card bankcheck" data-testid="bankcheck">
          <div className="lbl">{ev('bankTitle', lang)}</div>
          <form className="row wrap" onSubmit={(e) => { e.preventDefault(); const b = parseNumber(bankIn); if (b !== null) checkBank(b); }}>
            <input className="field" inputMode="numeric" aria-label={ev('bankAsk', lang)} placeholder={ev('bankSaidLbl', lang) + ' ₹'} value={bankIn} onChange={(e) => setBankIn(e.target.value)} />
            <button type="submit" className="mini">{ev('bankBtn', lang)}</button>
            <button type="button" className="mini" aria-label={ev('bankAsk', lang)} onClick={() => { bankHearing.current = true; ctx.speakT(evT('bankAsk')); ctx.listen(onResult, () => { bankHearing.current = false; }); }}><Icon name="chat" size={16} /></button>
          </form>
          {bankSaid !== null && <p className={books === null || bankSaid === books ? 'ok' : 'note warn'} role="status">{bankLine(bankSaid)[lang]}</p>}
          {books !== null && <p className="muted">{ev('booksLbl', lang)} ₹{inr(books)}. {ev('bankHint', lang)}</p>}
        </div>
        <div className="card exitcard" data-testid="exitcard">
          <div className="lbl">{ev('exitTitle', lang)}</div>
          <div className="row wrap">
            <select className="field" aria-label={ev('exitPick', lang)} value={exitPick} onChange={(e) => { setExitPick(e.target.value); setExitAsk(null); }}>
              <option value="">{ev('exitPick', lang)}</option>
              {live.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <button type="button" className="mini" disabled={!exitPick} onClick={() => askExit(exitPick)}>{ev('exitBtn', lang)}</button>
          </div>
          {exitAsk && (
            <div ref={exitBox} role="group" aria-label={ev('exitTitle', lang)}>
              <div className="readback">{exitText(exitAsk)[lang]}</div>
              <p className="muted">{ev('exitNote', lang)}</p>
              <div className="choice">
                <button type="button" className="pill on" onClick={() => void saveExit()}><Icon name="check" size={16} /> {t('yes', lang)}</button>
                <button type="button" className="pill" onClick={() => setExitAsk(null)}><Icon name="x" size={16} /> {t('no', lang)}</button>
              </div>
            </div>
          )}
          {gone.length > 0 && <p className="muted">{ev('exitTag', lang)}: {gone.map(nameOf).join(', ')}</p>}
        </div>
        {pick.length > 0 && (
          <div ref={pickRef} tabIndex={-1} role="group" aria-label={str('whichOne', lang)}>
            <div className="readback">{str('whichOne', lang)}</div>
            <div className="choice">{pick.map((y) => <button key={y} className="pill" onClick={() => onResult([y])}>{y}</button>)}</div>
          </div>
        )}
      </div>
      <aside className="side always">
        <div className="receipts">
          <div className="sidehead"><span>{str('receiptsTitle', lang)}</span></div>
          <p className="muted">{str('receiptsHint', lang)}</p>
          <div className="rcgrid">{rcRows.map((r) => (
            <div key={r.key} className="rcrow">
              <span>{r.label}</span>
              <code>{r.code}</code>
              <button type="button" className={'mini rccopy' + (copiedId === r.key ? ' on' : '')}
                aria-label={`${rt(copiedId === r.key ? 'copied' : 'copyCode', lang)} ${r.label} ${r.code}`}
                onClick={() => copyCode(r.key, r.code)}>{copiedId === r.key ? <><Icon name="check" size={16} /> {rt('copied', lang)}</> : <><Icon name="copy" size={16} /> {rt('copyWord', lang)}</>}</button>
            </div>
          ))}</div>
        </div>
        <div className="remind">
          <div className="sidehead"><span>{ui('remindTitle', lang)}</span></div>
          <p className="muted">{ui('remindHint', lang)}</p>
          <ReminderList group={group} log={ctx.log} meetingId={meeting!.id} lang={lang} phones={group.phones} />
        </div>
        <details className="nextdue">
          <summary>{ui('nextDueTitle', lang)}</summary>
          <ul>{nextDue(group, ctx.log).map((d) => <li key={d.memberId}>{pickText(nextDueSpoken(d), lang)}</li>)}</ul>
        </details>
        <div className="aob" data-testid="aob">
          <div className="sidehead"><span>{vs('aobTitle', lang)}</span></div>
          <p className="muted">{vs('aobHint', lang)}</p>
          <button type="button" className="secondary" onClick={speakNotes} disabled={tidying}><Icon name="chat" /> {vs('aobSpeak', lang)}</button>
          <form onSubmit={(ev) => { ev.preventDefault(); void tidy(aobText); }}>
            <input className="field" value={aobText} maxLength={1200} placeholder={vs('aobListen', lang)} aria-label={vs('aobTitle', lang)} onChange={(ev) => setAobText(ev.target.value)} />
          </form>
          {draft.length > 0 && (
            <div role="group" aria-label={vs('aobTitle', lang)}>
              <ul className="readback">{draft.map((l, i) => <li key={i}>{l}</li>)}</ul>
              <div className="choice">
                <button type="button" className="pill" onClick={() => answerNotes(true)}>{t('yes', lang)}</button>
                <button type="button" className="pill" onClick={() => answerNotes(false)}>{t('no', lang)}</button>
              </div>
            </div>
          )}
          {notes.length > 0 && <ul data-testid="aob-notes">{notes.map((l, i) => (
            <li key={i}>{l} <button type="button" className="mini" aria-label={`${vs('aobRemove', lang)} ${l}`} onClick={() => setNotes(notes.filter((_, j) => j !== i))}>{vs('aobRemove', lang)}</button></li>
          ))}</ul>}
        </div>
        <GradeCard group={group} log={asClosed(group, ctx.log, meeting!.id)} lang={lang} />
        <TrialCard ctx={ctx} meetingId={meeting!.id} />
      </aside>
      <Dock ctx={ctx} two phase="confirm" onTalk={() => ctx.listen(onResult)} hint={quoted('yes', lang)}>
        {exitAsk ? <button className="yes primary" onClick={() => void saveExit()}><Icon name="check" /> {t('yes', lang)}</button> : <button className="yes primary" aria-label={t('lock', lang)} onClick={lock}><Icon name="lock" /> {warn ? <Bi text={rt('lockAnyway', lang)} en={rt('lockAnyway', 'en')} lang={lang} /> : <Bi text={t('lock', lang)} en={t('lock', 'en')} lang={lang} />}</button>}
      </Dock>
    </section>
  );
}
