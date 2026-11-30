import { useEffect, useRef, useState } from 'react';
import { absentUnpaid, cashView } from '../ledger';
import { chooseAlternative, hasCmd, parseNumber } from '../parser';
import { t, say, inr, quoted, type LabelKey } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Dock, buzz, showAboveDock } from '../app/ui';
import { Icon } from '../app/icons';
import { receiptsFor } from '../reports/receipts';
import { rt } from '../reports/strings';
import { str, strT } from './strings';
import StopSpeak from './StopSpeak';
import { oneShot } from '../app/auto';
import TrialCard from '../reports/TrialCard';
import CashCount, { statusLine } from '../reports/CashCount';
import { reconcile } from '../reports/reconcile';
import { minutes, shortMinutes, waLink, openWa } from '../reports/minutes';

export default function Close({ ctx, chainOk }: { ctx: Ctx; chainOk: boolean }) {
  const { meeting, lang, group } = ctx;
  const x = meeting!.totals;
  useEffect(() => { ctx.speakT(say.totals(x)); }, []);
  // one lock per tap or word, even when a stale result or a double tap arrives
  const lockOnce = useRef(oneShot()).current;
  const [pick, setPick] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // the cash the secretary counted in the box; saved on the close entry when she locks
  const [counted, setCounted] = useState<number | null>(null);
  const count = (n: number) => {
    setCounted(n);
    const r = reconcile(group, meeting!, ctx.members, n);
    ctx.speakT({ te: statusLine(r, 'te'), hi: statusLine(r, 'hi'), en: statusLine(r, 'en') });
  };
  const pickRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pick.length > 0) { showAboveDock(pickRef.current); pickRef.current?.focus({ preventScroll: true }); } }, [pick]);
  const copyCode = async (id: string, code: string) => {
    try { await navigator.clipboard?.writeText(code); } catch { /* clipboard unavailable */ }
    setCopiedId(id);
  };
  const lock = async () => {
    if (!lockOnce.take()) return;
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'close', member: null, values: { totals: x, absentUnpaid: absentUnpaid(meeting!), ...(counted === null ? {} : { counted }) }, alternatives: [], chosenText: '',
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
    const n = parseNumber(best.text);
    // on this screen "meeting mugiddam" means the same as yes: lock the books
    if (hasCmd(best.text, 'yes') || (hasCmd(best.text, 'close') && !hasCmd(best.text, 'no'))) lock(); else if (n !== null && !cv.withdraw) count(n); else ctx.speakT(say.totals(x));
  };
  const rows: [LabelKey, number, boolean][] = [
    ['presentCount', x.present, false], ['savings', x.savings, true], ['principal', x.principal, true],
    ['interest', x.interest, true], ['fines', x.fines, true], ['loansGiven', x.loansGiven, true],
  ];
  const codes = receiptsFor(meeting!);
  const unpaid = absentUnpaid(meeting!).map((id) => group.members.find((m) => m.id === id)?.name);
  const cv = cashView(x.cash);
  return (
    <section className="screen two">
      <div className="pane">
        <h1>{t('close', lang)}</h1>
        <div className={'cashbox' + (cv.withdraw ? ' out' : '')}><div className="lbl">{t(cv.withdraw ? 'withdraw' : 'cash', lang)}</div><div className="num xl">₹{inr(cv.amount)}</div>
          <div className="cbhint">{str('lockHint', lang)}</div></div>
        <div className="totals">{rows.map(([k, v, money]) => <div key={k} className="trow"><span>{t(k, lang)}</span><b>{money ? '₹' + inr(v) : `${v}/${group.members.length}`}</b></div>)}</div>
        {!cv.withdraw && <CashCount ctx={ctx} counted={counted} onCount={count} />}
        {unpaid.length > 0 && <div className="flags"><Icon name="alert" size={16} /> {t('absent', lang)}: {unpaid.join(', ')}</div>}
        <div className="readback">{say.totals(x)[lang]} <StopSpeak lang={lang} /></div>
        <div className="row wrap">
          <button type="button" className="mini" aria-label={rt('hearTotals', lang)} onClick={() => ctx.speakT(say.totals(x))}>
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
          <div className="rcgrid">{group.members.filter((m) => codes[m.id]).map((m) => (
            <div key={m.id} className="rcrow">
              <span>{m.name}</span>
              <code>{codes[m.id]}</code>
              <button type="button" className={'mini rccopy' + (copiedId === m.id ? ' on' : '')}
                aria-label={`${rt(copiedId === m.id ? 'copied' : 'copyCode', lang)} ${m.name} ${codes[m.id]}`}
                onClick={() => copyCode(m.id, codes[m.id])}>{copiedId === m.id ? <><Icon name="check" size={16} /> {rt('copied', lang)}</> : <><Icon name="copy" size={16} /> {rt('copyWord', lang)}</>}</button>
            </div>
          ))}</div>
        </div>
        <TrialCard ctx={ctx} meetingId={meeting!.id} />
      </aside>
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)} hint={quoted('yes', lang)}>
        <button className="yes primary" aria-label={t('lock', lang)} onClick={lock}><Icon name="lock" /> {t('lock', lang)}</button>
      </Dock>
    </section>
  );
}
