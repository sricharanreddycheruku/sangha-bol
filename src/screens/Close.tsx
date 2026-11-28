import { useEffect, useRef, useState } from 'react';
import { absentUnpaid, cashView, meetingGaps } from '../ledger';
import { chooseAlternative, hasCmd } from '../parser';
import { t, say, inr, quoted, type LabelKey } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Dock, buzz } from '../app/ui';
import { isExplicitApproval } from '../confirmation.mjs';
import { receiptsFor } from '../reports/receipts';
import { str, strT } from './strings';
import StopSpeak from './StopSpeak';
import { oneShot } from '../app/auto';
import TrialCard from '../reports/TrialCard';
import { minutes, shortMinutes, waLink, openWa } from '../reports/minutes';

export default function Close({ ctx, chainOk }: { ctx: Ctx; chainOk: boolean }) {
  const { meeting, lang, group } = ctx;
  const x = meeting!.totals;
  const gaps = meetingGaps(group, meeting!);
  const incomplete = gaps.unmarked.length + gaps.unpaidPresent.length > 0;
  const head = ctx.log.at(-1)?.hash ?? '';
  const [reviewHead, setReviewHead] = useState<string | null>(null);
  const reviewed = reviewHead === head;
  const names = (ids: string[]) => ids.map((id) => group.members.find((m) => m.id === id)?.name ?? id).join(', ');
  const reviewText = () => strT('lockIncomplete', { attendance: gaps.unmarked.length, payments: gaps.unpaidPresent.length });
  useEffect(() => { ctx.speakT(say.totals(x)); }, [head]);
  // one lock per tap or word, even when a stale result or a double tap arrives
  const lockOnce = useRef(oneShot()).current;
  const [pick, setPick] = useState<string[]>([]);
  const lock = async () => {
    if (!chainOk) return;
    if (incomplete && !reviewed) { setReviewHead(head); ctx.speakT(reviewText()); return; }
    if (!lockOnce.take()) return;
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'close', member: null, values: { totals: x, absentUnpaid: absentUnpaid(meeting!), unmarked: gaps.unmarked, unpaidPresent: gaps.unpaidPresent, incompleteAcknowledged: incomplete }, alternatives: [], chosenText: '',
        mode: ctx.mode, corrects: null }, null, head);
    } catch { lockOnce.reset(); return; } // the save-failed banner explains; the secretary can try again
    buzz();
    ctx.go('records');
  };
  const onResult = (alts: string[]) => {
    const best = chooseAlternative(alts, {});
    // "yes" and "no" among the guesses: the secretary picks, nothing is locked
    if (best.ambiguous === 'consent' || (!isExplicitApproval(alts) && alts.length > 1 && alts.some(a => isExplicitApproval([a])))) { setPick(best.ambiguous ? best.choices : alts.slice(0, 3)); setReviewHead(null); ctx.speakT(strT('whichOne')); return; }
    setPick([]);
    if (!ctx.fromAi(alts) && isExplicitApproval(alts)) lock(); else { setReviewHead(null); ctx.speakT(say.totals(x)); }
  };
  const rows: [string, LabelKey, number, boolean][] = [
    ['👥', 'presentCount', x.present, false], ['💰', 'savings', x.savings, true], ['📅', 'principal', x.principal, true],
    ['%', 'interest', x.interest, true], ['⚠', 'fines', x.fines, true], ['🏦', 'loansGiven', x.loansGiven, true],
  ];
  const codes = receiptsFor(meeting!);
  const unpaid = absentUnpaid(meeting!).map((id) => group.members.find((m) => m.id === id)?.name);
  const cv = cashView(x.cash);
  return (
    <section className="screen two">
      <div className="pane">
        <h1>🔒 {t('close', lang)}</h1>
        <div className={'cashbox' + (cv.withdraw ? ' out' : '')}><div className="lbl">🏧 {t(cv.withdraw ? 'withdraw' : 'cash', lang)}</div><div className="num xl">₹{inr(cv.amount)}</div>
          <div className="cbhint">{str('lockHint', lang)}</div></div>
        <div className="totals">{rows.map(([i, k, v, money]) => <div key={k} className="trow"><span>{i} {t(k, lang)}</span><b>{money ? '₹' + inr(v) : `${v}/${group.members.length}`}</b></div>)}</div>
        {incomplete && <div className="note warn" role="alert">
          <b>{str('lockReview', lang)}</b>
          {gaps.unmarked.length > 0 && <div>{str('missingAttendance', lang)}: {names(gaps.unmarked)}
            <button className="mini" onClick={() => { ctx.setSession({ meetingId: meeting!.id, step: 'rollcall', index: group.members.findIndex((m) => m.id === gaps.unmarked[0]) }); ctx.go('rollcall'); }}>{str('reviewAttendance', lang)}</button>
          </div>}
          {gaps.unpaidPresent.length > 0 && <div>{str('missingPayments', lang)}: {names(gaps.unpaidPresent)}
            <button className="mini" onClick={() => { ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: group.members.filter((m) => meeting!.attendance[m.id] === 'present').findIndex((m) => m.id === gaps.unpaidPresent[0]) }); ctx.go('turn'); }}>{str('reviewPayments', lang)}</button>
          </div>}
          {reviewed && <p>{reviewText()[lang]}</p>}
        </div>}
        {unpaid.length > 0 && <div className="flags">⚠ {t('absent', lang)}: {unpaid.join(', ')}</div>}
        <div className="readback">🔊 {say.totals(x)[lang]} <StopSpeak lang={lang} /></div>
        <button className="secondary" onClick={() => openWa(waLink([minutes(group, meeting!, lang, chainOk), shortMinutes(group, meeting!, lang, chainOk)]))}>💬 {str('whatsapp', lang)}</button>
        {pick.length > 0 && (
          <div role="group" aria-label={str('whichOne', lang)}>
            <div className="readback">❓ {str('whichOne', lang)}</div>
            <div className="choice">{pick.map((y) => <button key={y} className="pill" onClick={() => onResult([y])}>{y}</button>)}</div>
          </div>
        )}
      </div>
      <aside className="side always">
        <div className="receipts">
          <div className="sidehead"><span>🧾 {str('receiptsTitle', lang)}</span></div>
          <p className="muted">{str('receiptsHint', lang)}</p>
          <div className="rcgrid">{group.members.filter((m) => codes[m.id]).map((m) => <div key={m.id} className="rcrow"><span>{m.name}</span><code>{codes[m.id]}</code></div>)}</div>
        </div>
        <TrialCard ctx={ctx} meetingId={meeting!.id} />
      </aside>
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)} hint={quoted('yes', lang)}>
        <button className="yes primary" disabled={!chainOk} onClick={lock}>🔒 {incomplete ? str(reviewed ? 'lockAnyway' : 'lockReview', lang) : t('lock', lang)}</button>
      </Dock>
    </section>
  );
}
