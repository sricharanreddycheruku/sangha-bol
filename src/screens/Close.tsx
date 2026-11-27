import { useEffect, useRef, useState } from 'react';
import { absentUnpaid, cashView } from '../ledger';
import { chooseAlternative, hasCmd } from '../parser';
import { t, say, inr, quoted, type LabelKey } from '../i18n';
import type { Ctx } from '../app/ctx';
import { TalkButton, buzz } from '../app/ui';
import { receiptsFor } from '../reports/receipts';
import { str, strT } from './strings';
import StopSpeak from './StopSpeak';
import { oneShot } from '../app/auto';
import TrialCard from '../reports/TrialCard';

export default function Close({ ctx }: { ctx: Ctx }) {
  const { meeting, lang, group } = ctx;
  const x = meeting!.totals;
  useEffect(() => { ctx.speakT(say.totals(x)); }, []);
  // one lock per tap or word, even when a stale result or a double tap arrives
  const lockOnce = useRef(oneShot()).current;
  const [pick, setPick] = useState<string[]>([]);
  const lock = async () => {
    if (!lockOnce.take()) return;
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'close', member: null, values: { totals: x, absentUnpaid: absentUnpaid(meeting!) }, alternatives: [], chosenText: '',
        mode: ctx.mode, corrects: null });
    } catch { lockOnce.reset(); return; } // the save-failed banner explains; the secretary can try again
    buzz();
    ctx.setSession(null); ctx.go('records');
  };
  const onResult = (alts: string[]) => {
    const best = chooseAlternative(alts, {});
    // "yes" and "no" among the guesses: the secretary picks, nothing is locked
    if (best.ambiguous === 'consent') { setPick(best.choices); ctx.speakT(strT('whichOne')); return; }
    setPick([]);
    if (hasCmd(best.text, 'yes')) lock(); else ctx.speakT(say.totals(x));
  };
  const rows: [string, LabelKey, number, boolean][] = [
    ['👥', 'presentCount', x.present, false], ['💰', 'savings', x.savings, true], ['📅', 'principal', x.principal, true],
    ['%', 'interest', x.interest, true], ['⚠', 'fines', x.fines, true], ['🏦', 'loansGiven', x.loansGiven, true],
  ];
  const codes = receiptsFor(meeting!);
  const unpaid = absentUnpaid(meeting!).map((id) => group.members.find((m) => m.id === id)?.name);
  return (
    <section>
      <h1>⏹ {t('close', lang)}</h1>
      <div className="totals">{rows.map(([i, k, v, money]) => <div key={k} className="trow"><span>{i} {t(k, lang)}</span><b>{money ? '₹' + inr(v) : `${v}/${group.members.length}`}</b></div>)}</div>
      <div className={'cashbox' + (cashView(x.cash).withdraw ? ' out' : '')}><div className="lbl">🏧 {t(cashView(x.cash).withdraw ? 'withdraw' : 'cash',
        lang)}</div><div className="num xl">₹{inr(cashView(x.cash).amount)}</div></div>
      {unpaid.length > 0 && <div className="flags">⚠ {t('absent', lang)}: {unpaid.join(', ')}</div>}
      <div className="receipts">
        <h2>🧾 {str('receiptsTitle', lang)}</h2>
        <p className="muted">{str('receiptsHint', lang)}</p>
        <div className="rcgrid">{group.members.filter((m) => codes[m.id]).map((m) => <div key={m.id} className="rcrow"><span>{m.name}</span><code>{codes[m.id]}</code></div>)}</div>
      </div>
      <TrialCard ctx={ctx} meetingId={meeting!.id} />
      <div className="readback">🔊 {say.totals(x)[lang]} <StopSpeak lang={lang} /></div>
      {pick.length > 0 && (
        <div role="group" aria-label={str('whichOne', lang)}>
          <div className="readback">❓ {str('whichOne', lang)}</div>
          <div className="row">{pick.map((y) => <button key={y} className="pill" onClick={() => onResult([y])}>{y}</button>)}</div>
        </div>
      )}
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={quoted('yes', lang)} />
      <button className="yes wide" onClick={lock}>🔒 {t('lock', lang)}</button>
    </section>
  );
}
