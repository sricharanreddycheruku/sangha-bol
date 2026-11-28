import { useEffect, useRef, useState } from 'react';
import { absentUnpaid, cashView, meetingGaps } from '../ledger';
import { chooseAlternative } from '../parser';
import { t, say, inr, quoted, type LabelKey } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Dock, buzz } from '../app/ui';
import { makeReconciliation } from '../../meeting-rules.mjs';
import { isExplicitApproval } from '../confirmation.mjs';
import { receiptsFor } from '../reports/receipts';
import { str, strT } from './strings';
import StopSpeak from './StopSpeak';
import { oneShot } from '../app/auto';
import TrialCard from '../reports/TrialCard';
import CashReview from '../reports/CashReview';
import { chooseCount } from '../reports/cash-count.mjs';
import { parseCountAmount } from '../reports/cash-count-parser';
import { minutes, shortMinutes, waLink, openWa } from '../reports/minutes';

export default function Close({ ctx, chainOk }: { ctx: Ctx; chainOk: boolean }) {
  const { meeting, lang, group } = ctx;
  const x = meeting!.totals;
  const gaps = meetingGaps(group, meeting!);
  const incomplete = gaps.unmarked.length + gaps.unpaidPresent.length > 0;
  const head = ctx.log.at(-1)?.hash ?? '';
  const [reviewHead, setReviewHead] = useState<string | null>(null);
  const [draft, setDraft] = useState({ head, amount: '', direction: x.cash < 0 ? 'withdraw' as const : 'deposit' as const, reason: '' });
  const d = draft.head === head ? draft : { head, amount: '', direction: x.cash < 0 ? 'withdraw' as const : 'deposit' as const, reason: '' };
  const reconciliation = makeReconciliation(x.cash, d.amount, d.direction, d.reason);
  const diff = d.amount !== '' && /^\d{1,16}$/.test(d.amount) && Number.isSafeInteger(Number(d.amount)) ? (d.direction === 'withdraw' ? -Number(d.amount) : Number(d.amount)) - x.cash : null;
  const reviewKey = JSON.stringify([head, reconciliation]);
  const reviewed = reviewHead === reviewKey;
  const needsReview = incomplete || reconciliation?.status === 'difference';
  const [saving, setSaving] = useState(false);
  const change = (patch: Partial<typeof d>) => { ctx.stopAuto(true); ctx.stopMic(); setDraft({ ...d, ...patch }); setReviewHead(null); setPick([]); };
  const names = (ids: string[]) => ids.map((id) => group.members.find((m) => m.id === id)?.name ?? id).join(', ');
  const reviewText = () => strT('lockIncomplete', { attendance: gaps.unmarked.length, payments: gaps.unpaidPresent.length });
  useEffect(() => { ctx.speakT(say.totals(x)); }, [head]);
  // one lock per tap or word, even when a stale result or a double tap arrives
  const lockOnce = useRef(oneShot()).current;
  const [pick, setPick] = useState<string[]>([]);
  const lock = async (mode: Ctx['mode'] = 'keypad', alts: string[] = []) => {
    if (!chainOk || !reconciliation || saving) return;
    if (needsReview && !reviewed) {
      setReviewHead(reviewKey);
      const gap = incomplete ? reviewText() : null;
      const cash = reconciliation.status === 'difference' ? strT('cashMismatchConfirm', { x: inr(Math.abs(reconciliation.difference)) }) : null;
      ctx.speakT({ te: [gap?.te, cash?.te].filter(Boolean).join('. '), hi: [gap?.hi, cash?.hi].filter(Boolean).join('. '), en: [gap?.en, cash?.en].filter(Boolean).join('. ') }); return;
    }
    if (!lockOnce.take()) return;
    ctx.stopMic();
    setSaving(true);
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'close', member: null, values: { totals: x, absentUnpaid: absentUnpaid(meeting!), unmarked: gaps.unmarked, unpaidPresent: gaps.unpaidPresent, incompleteAcknowledged: incomplete, reconciliation }, alternatives: alts, chosenText: alts[0] ?? '',
        mode, corrects: null }, null, head);
    } catch { lockOnce.reset(); setSaving(false); return; } // the save-failed banner explains; the secretary can try again
    buzz();
    ctx.go('records');
  };
  const onResult = (alts: string[]) => {
    if (saving) return;
    const count = chooseCount(alts, parseCountAmount);
    if (count.kind === 'ambiguous') { setPick(count.choices); setReviewHead(null); ctx.speakT(strT('whichOne')); return; }
    if (count.kind === 'invalid') { setPick([]); setReviewHead(null); ctx.speakT(strT('cashVoiceHint')); return; }
    if (count.kind === 'count') {
      if (ctx.fromAi(alts)) return;
      const { amount, direction } = count.count;
      setDraft({ head, amount: String(amount), direction, reason: '' }); setReviewHead(null); setPick([]);
      const f = (l: typeof lang) => str('cashVoiceReadback', l, { amount: inr(amount), direction: t(direction === 'withdraw' ? 'withdraw' : 'cash', l) });
      ctx.speakT({ te: f('te'), hi: f('hi'), en: f('en') });
      return;
    }
    const best = chooseAlternative(alts, {});
    // "yes" and "no" among the guesses: the secretary picks, nothing is locked
    if (best.ambiguous === 'consent' || (!isExplicitApproval(alts) && alts.length > 1 && alts.some(a => isExplicitApproval([a])))) { setPick(best.ambiguous ? best.choices : alts.slice(0, 3)); setReviewHead(null); ctx.speakT(strT('whichOne')); return; }
    setPick([]);
    if (!ctx.fromAi(alts) && isExplicitApproval(alts)) void lock('voice', alts); else { setReviewHead(null); ctx.speakT(say.totals(x)); }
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
        <div className="card" style={{ marginTop: 10 }}>
          <h2>{str('cashReconcile', lang)}</h2>
          <p className="muted">{str('cashReconcileHint', lang)}</p>
          <p className="muted">{str('cashVoiceHint', lang)}</p>
          <label>{str('cashDirection', lang)}<select value={d.direction} disabled={saving} onChange={e => change({ direction: e.target.value === 'withdraw' ? 'withdraw' : 'deposit' })}><option value="deposit">{t('cash', lang)}</option><option value="withdraw">{t('withdraw', lang)}</option></select></label>
          <label>{str('cashCounted', lang)}<input className="field" inputMode="numeric" maxLength={16} value={d.amount} disabled={saving} onChange={e => change({ amount: e.target.value })} placeholder={str('cashNotCounted', lang)} /></label>
          {d.amount === '' && <p className="muted">{str('cashNotCounted', lang)}</p>}
          {diff === 0 && <div className="note" role="status">{str('cashMatched', lang)}</div>}
          {diff !== null && diff !== 0 && <div className="note warn" role="status">{str(diff > 0 ? 'cashExtra' : 'cashShort', lang, { x: inr(Math.abs(diff)) })}<label>{str('cashReason', lang)}<textarea maxLength={240} disabled={saving} value={d.reason} onChange={e => change({ reason: e.target.value })} /></label>{reviewed && <p>{str('cashMismatchConfirm', lang, { x: inr(Math.abs(diff)) })}</p>}</div>}
          {chainOk && diff !== null && Number.isSafeInteger(diff) && diff !== 0 && <CashReview ctx={ctx} difference={diff} disabled={saving} />}
          {d.amount !== '' && !reconciliation && <div className="muted">{str('cashNeedsReason', lang)}</div>}
        </div>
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
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)} hint={quoted('yes', lang)} examples={lang === 'te' ? ['లెక్కించిన జమ వంద', 'లెక్కించిన తీసివేత 4850'] : lang === 'hi' ? ['गिनी जमा सौ', 'गिनी निकासी 4850'] : ['counted deposit 100', 'counted withdraw 4850']}>
        <button className="yes primary" disabled={!chainOk || !reconciliation || saving || pick.length > 0} onClick={() => void lock()}>🔒 {needsReview ? str(reviewed ? 'lockAnyway' : 'lockReview', lang) : t('lock', lang)}</button>
      </Dock>
    </section>
  );
}
