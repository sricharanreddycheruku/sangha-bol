import { useEffect, useRef, useState } from 'react';
import { absentUnpaid, cashView, meetingGaps, type Lang } from '../ledger';
import { chooseAlternative, hasCmd, parseNumber } from '../parser';
import { t, say, inr, quoted, cashLine, type LabelKey } from '../i18n';
import type { Texts } from '../app/ctx';
import type { Ctx } from '../app/ctx';
import { Dock, buzz, showAboveDock } from '../app/ui';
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
import { ui } from '../app/uiStrings';
import { joinT } from '../features/join';
import { LANGS, pickText } from '../lang';
import type { Entry } from '../ledger';
import { getRate } from '../speech';
import { litTimes } from './turnLogic';

export default function Close({ ctx, chainOk }: { ctx: Ctx; chainOk: boolean }) {
  const { meeting, lang, group } = ctx;
  const x = meeting!.totals;
  const tri = (f: (l: Lang) => string): Texts => ({ te: f('te'), hi: f('hi'), en: f('en') });
  const nameOf = (id: string) => group.members.find((m) => m.id === id)?.name ?? id;
  // present members with no saved turn and members never marked: the close summary names them first
  const gaps = meetingGaps(group, meeting!);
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
    const queue = group.members.filter((m) => meeting!.attendance[m.id] === 'present');
    ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: Math.max(0, queue.findIndex((m) => m.id === id)) }); ctx.go('turn');
  };
  const goRoll = (id: string) => {
    ctx.setSession({ meetingId: meeting!.id, step: 'rollcall', index: Math.max(0, group.members.findIndex((m) => m.id === id)) }); ctx.go('rollcall');
  };
  const pickRef = useRef<HTMLDivElement>(null);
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
      e = await ctx.append({ meetingId: meeting!.id, type: 'close', member: null, values: { totals: x, absentUnpaid: absentUnpaid(meeting!), ...cash }, alternatives: [], chosenText: '',
        mode: ctx.mode, corrects: null });
    } catch { lockOnce.reset(); return; } // the save-failed banner explains; the secretary can try again
    buzz();
    // the seal code, said one character at a time, for the paper minutes book
    const sealT: Texts = Object.fromEntries(LANGS.map((l) => [l, ui('sealSay', l, { code: spellCode(receiptCode(e)) })])) as Texts;
    const said = monthLine([...ctx.log, e], c);
    ctx.speakT(said ? joinT(said, sealT) : sealT);
    ctx.setSession(null); ctx.go('records');
  };
  const onResult = (alts: string[]) => {
    const best = chooseAlternative(alts, {});
    // "yes" and "no" among the guesses: the secretary picks, nothing is locked
    if (best.ambiguous === 'consent') { setPick(best.choices); ctx.speakT(strT('whichOne')); return; }
    setPick([]);
    const n = parseNumber(best.text);
    // while the reason is asked, what she says is the reason, unless it is a plain yes or a new count
    const said = best.text.trim(), words = said.split(/\s+/).length;
    const plainYes = words <= 2 && (hasCmd(said, 'yes') || hasCmd(said, 'close'));
    if (askingReason.current && said && !plainYes && !(n !== null && words <= 3)) {
      setReason(said); askingReason.current = false;
      ctx.speakT(tri((l) => rt('reasonSaved', l) + ': ' + said)); return;
    }
    // on this screen "meeting mugiddam" means the same as yes: lock the books
    if (hasCmd(best.text, 'yes') || (hasCmd(best.text, 'close') && !hasCmd(best.text, 'no'))) lock(); else if (n !== null && !cv.withdraw) count(n); else readTotals();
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
        <div className="totals">{rows.map(([k, v, money], i) => <div key={k} className={'trow' + (lit === i ? ' on' : '')}><span>{t(k, lang)}</span><b>{money ? '₹' + inr(v) : `${v}/${group.members.length}`}</b></div>)}</div>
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
        <TrialCard ctx={ctx} meetingId={meeting!.id} />
      </aside>
      <Dock ctx={ctx} two phase="confirm" onTalk={() => ctx.listen(onResult)} hint={quoted('yes', lang)}>
        <button className="yes primary" aria-label={t('lock', lang)} onClick={lock}><Icon name="lock" /> {warn ? rt('lockAnyway', lang) : t('lock', lang)}</button>
      </Dock>
    </section>
  );
}
