import { useEffect } from 'react';
import { absentUnpaid, cashView } from '../ledger';
import { hasCmd } from '../parser';
import { t, say, inr, quoted, type LabelKey } from '../i18n';
import type { Ctx } from '../app/ctx';
import { TalkButton, buzz } from '../app/ui';
import { receiptsFor } from '../reports/receipts';
import { str } from './strings';

export default function Close({ ctx }: { ctx: Ctx }) {
  const { meeting, lang, group } = ctx;
  const x = meeting!.totals;
  useEffect(() => { ctx.speakT(say.totals(x)); }, []);
  const lock = async () => {
    await ctx.append({ meetingId: meeting!.id, type: 'close', member: null, values: { totals: x, absentUnpaid: absentUnpaid(meeting!) }, alternatives: [], chosenText: '',
      mode: ctx.mode, corrects: null });
    buzz();
    ctx.setSession(null); ctx.go('records');
  };
  const onResult = (alts: string[]) => { if (hasCmd(alts.join(' '), 'yes')) lock(); else ctx.speakT(say.totals(x)); };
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
      <div className="readback">🔊 {say.totals(x)[lang]}</div>
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={quoted('yes', lang)} />
      <button className="yes wide" onClick={lock}>🔒 {t('lock', lang)}</button>
    </section>
  );
}
