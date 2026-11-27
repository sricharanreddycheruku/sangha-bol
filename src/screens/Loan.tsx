import { useEffect, useRef, useState } from 'react';
import { canGiveLoan, instalmentFor, loanOk, owedOf } from '../ledger';
import { chooseAlternative, hasCmd, matchName, parseLoanRequest, parseMonths, tokenize, PURPOSES } from '../parser';
import { t, say, inr, quoted, purposeName, decisionName } from '../i18n';
import { params, type Ctx } from '../app/ctx';
import { TalkButton, Keypad, Empty, buzz } from '../app/ui';
import { str, strT } from './strings';
import './loan.css';
import StopSpeak from './StopSpeak';
import { oneShot } from '../app/auto';
import type { Lang } from '../ledger';
import { samplePhrase, type SampleStep } from '../app/samples';

export default function Loan({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang } = ctx;
  const [who, setWho] = useState<string | null>(params.get('member') ? group.members.find((m) => m.name.toLowerCase() === params.get('member')!.toLowerCase())?.id ?? null : null);
  const [amount, setAmount] = useState<number | null>(null);
  const [purpose, setPurpose] = useState('');
  const [months, setMonths] = useState<number | null>(null);
  const [heardText, setHeardText] = useState('');
  const [close, setClose] = useState<string[]>([]);
  const [kp, setKp] = useState('');
  const [fix, setFix] = useState(false);
  const [err, setErr] = useState('');
  // the decision waits for a read-back and a confirm; where it came from is kept for the saved entry
  const [pend, setPend] = useState<{ decision: string; alts: string[]; text: string; mode: 'voice' | 'keypad' } | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const saveOnce = useRef(oneShot()).current;
  const present = group.members.filter((m) => meeting!.attendance[m.id] === 'present');
  const owed = who ? owedOf(ctx.members[who]) : 0;
  // one active loan per member: someone who still owes gets no new loan
  const blocked = !!who && !canGiveLoan(ctx.members[who]);
  const stage = !who ? 'who' : blocked ? 'blocked' : amount == null ? 'ask' : months == null ? 'months' : 'decide';
  const blockText = () => strT('loanBlocked', { name: group.members.find((m) => m.id === who)?.name ?? '', x: inr(owed) });
  useEffect(() => { if (blocked) ctx.speakT(blockText()); }, [who]); // eslint-disable-line react-hooks/exhaustive-deps

  // closing with a loan waiting for confirm: the first try only warns, the second leaves
  const warned = useRef(false);
  const leave = () => {
    if (pend && !warned.current) { warned.current = true; setErr(str('loanPending', lang)); ctx.speakT(strT('loanPending')); return; }
    ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close');
  };
  const reset = () => { warned.current = false; setWho(null); setAmount(null); setPurpose(''); setMonths(null); setHeardText(''); setFix(false); setErr(''); setPend(null); setPick([]); };
  // "tarvati", "vaddu" or "kaadu" while a request is open drops it and asks who is next
  const dropsRequest = (a: string) => hasCmd(a, 'next') || hasCmd(a, 'refuse') || hasCmd(a, 'no') || hasCmd(a, 'absent');
  const badLoan = () => { setErr(str('loanBad', lang)); ctx.speakT({ te: str('loanBad', 'te'), hi: str('loanBad', 'hi'), en: str('loanBad', 'en') }); };
  const cancelRequest = () => { reset(); setErr(str('loanCancelled', lang)); ctx.speakT(say.loanWho()); };

  const onResult = (alts: string[]) => {
    const best = chooseAlternative(alts, {});
    const a = stage === 'who' || stage === 'blocked' ? alts[0] ?? '' : best.text;
    setHeardText(a); setErr(''); setPick([]);
    if (hasCmd(a, 'close')) { leave(); return; }
    // guesses that disagree on money or on yes/no are never settled by the phone
    if ((best.ambiguous === 'amount' && (stage === 'ask' || stage === 'months')) || (best.ambiguous === 'consent' && stage === 'decide')) {
      setPick(best.choices); ctx.speakT(strT('whichOne')); return;
    }
    if (stage === 'who' || stage === 'blocked') {
      // "tarvati" finishes the loans, "sare" or "appulu" asks who wants one
      if (hasCmd(a, 'next')) { ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); return; }
      if (hasCmd(a, 'yes') || tokenize(a).some((k) => k.t === 'field' && k.f === 'loan')) { ctx.speakT(say.loanWho()); return; }
      const r = matchName(a, present.map((m) => m.name));
      if (r.best) setWho(present.find((m) => m.name === r.best)!.id);
      else { setClose(r.close); ctx.speakT(say.closest(r.close)); }
    } else if (stage === 'ask') {
      const r = parseLoanRequest(a);
      if (r.amount && r.amount > 0) {
        setAmount(r.amount); setPurpose(r.purpose);
        if (r.months && r.months >= 1) setMonths(r.months); else ctx.speakT(say.askMonths());
      }
      else if (dropsRequest(a)) cancelRequest();
      else ctx.speakT(say.again());
    } else if (stage === 'months') {
      const n = parseMonths(a);
      if (n && n >= 1) setMonths(n);
      else if (dropsRequest(a)) cancelRequest();
      else ctx.speakT(say.askMonths());
    } else {
      // a refusal is checked before a give: "don't give" must never save a loan
      if (pend && hasCmd(a, 'yes')) commit();
      else if (hasCmd(a, 'refuse')) ask('refused', 'voice', alts, a);
      else if (hasCmd(a, 'given')) ask('given', 'voice', alts, a);
      else if (hasCmd(a, 'nextmonth')) ask('next_month', 'voice', alts, a);
      else if (pend && hasCmd(a, 'no')) { setPend(null); ctx.speakT(say.again()); }
      else ctx.speakT(say.again());
    }
  };
  const confirmText = (decision: string) => {
    const name = group.members.find((m) => m.id === who)?.name ?? '';
    const f = (l: Lang) => str('loanConfirm', l, { name, amt: inr(amount ?? 0), months: months ?? 0, dec: decisionName(decision, l) });
    return { te: f('te'), hi: f('hi'), en: f('en') };
  };
  // read member, amount, months and decision back; nothing is saved until the secretary confirms
  const ask = (decision: string, mode: 'voice' | 'keypad', alts: string[], text: string) => {
    if (busy) return;
    if (!loanOk(amount ?? 0, months ?? 0)) { badLoan(); return; }
    if (decision === 'given' && !canGiveLoan(ctx.members[who!])) { setErr(blockText()[lang]); ctx.speakT(blockText()); return; }
    setPend({ decision, alts, text, mode }); saveOnce.reset(); warned.current = false;
    ctx.speakT(confirmText(decision));
  };
  const commit = async () => {
    if (!pend || !saveOnce.take()) return;
    setBusy(true);
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'loan', member: who, values: { amount, purpose, months, decision: pend.decision, instalment: instalmentFor(amount ?? 0, months ?? 1) },
        alternatives: pend.alts, chosenText: pend.text, mode: pend.mode, corrects: null });
      reset();
      buzz();
    } finally { setBusy(false); }
  };
  const wm = group.members.find((m) => m.id === who);
  const sampleName = present.length ? present[meeting!.loans.length % present.length].name : '';
  const sample = () => {
    const step: SampleStep = stage === 'who' ? 'loan-who' : stage === 'ask' ? 'loan-ask' : stage === 'months' ? 'loan-months' : pend ? 'loan-confirm' : 'loan-decide';
    ctx.stopMic();
    ctx.runSim(samplePhrase(lang, step, 0, undefined, sampleName));
  };
  return (
    <section>
      <h1>🏦 {t('loanReq', lang)}</h1>
      {stage === 'who' && (
        <>
          <div className="lbl">{t('who', lang)}</div>
          <div className="muted">{t('loanPrompt', lang)}</div>
          {present.length === 0 && <Empty icon="🪑" text={str('emptyPresent', lang)} />}
          <div className="namegrid">{(close.length ? present.filter((m) => close.includes(m.name)) : present).map((m) => <button key={m.id} className="pill"
            onClick={() => setWho(m.id)}>{m.name}</button>)}</div>
        </>
      )}
      {wm && <div className="bigname">{wm.name}</div>}
      {blocked && (
        <>
          <div className="note warn" role="alert">⛔ {blockText()[lang]}</div>
          <button className="primary" onClick={reset}>{str('chooseOther', lang)}</button>
        </>
      )}
      {who && !blocked && (
        <div className="grid2">
          <div className="card"><div className="lbl">💵 {t('amount', lang)}</div><div className="num">{amount == null ? '-' : '₹' + inr(amount)}</div></div>
          <div className="card"><div className="lbl">🐐 {t('purpose', lang)}</div><div className="num sm">{purpose ? purposeName(purpose, lang) : '-'}</div></div>
          <div className="card"><div className="lbl">📅 {t('months', lang)}</div><div className="num">{months ?? '-'}</div></div>
          <div className="card"><div className="lbl">📅 {t('instalment', lang)}</div><div className="num">{amount && months ? '₹' + inr(instalmentFor(amount, months)) : '-'}</div></div>
        </div>
      )}
      {stage === 'months' && <div className="readback">🔊 {say.askMonths()[lang]}</div>}
      {heardText && (stage === 'ask' || stage === 'months')
        ? <button className="heard" onClick={() => setFix(true)}>🗣 {str('heard', lang)}: "{heardText}" <span>✎ {str('tapFix', lang)}</span></button>
        : heardText && <div className="muted">"{heardText}"</div>}
      {(ctx.mode === 'keypad' || fix) && (stage === 'ask' || stage === 'months') && (
        <>
          {stage === 'ask' && <div className="row">{[...new Set(Object.values(PURPOSES))].map((x) => <button key={x} className={'pill' + (purpose === x ? ' on' : '')}
            onClick={() => setPurpose(x)}>{purposeName(x, lang)}</button>)}</div>}
          <Keypad value={kp} onChange={setKp} onOk={() => {
            const n = Number(kp) || 0;
            if (stage === 'ask' ? n <= 0 : n < 1) { badLoan(); setKp(''); return; }
            setErr('');
            if (stage === 'ask') { setAmount(n); ctx.speakT(say.askMonths()); } else setMonths(n);
            setKp(''); setFix(false);
          }} />
        </>
      )}
      {err && <div className="note" role="alert">{err}</div>}
      {pick.length > 0 && (
        <div role="group" aria-label={str('whichOne', lang)}>
          <div className="readback">❓ {str('whichOne', lang)}</div>
          <div className="picks">{pick.map((x) => <button key={x} className="pill" onClick={() => onResult([x])}>{x}</button>)}</div>
        </div>
      )}
      {pend && (
        <div className="readback" role="status">🔊 {confirmText(pend.decision)[lang]}</div>
      )}
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} onSample={stage === 'who' && !sampleName ? undefined : sample} label={stage === 'ask' ? quoted('loanAsk', lang) : stage === 'months' ? quoted('months', lang) : stage === 'decide'
        ? quoted('give', lang) : quoted('loanWho', lang)} />
      <StopSpeak lang={lang} />
      {stage === 'decide' && (
        <div className="row">
          <button className={'yes' + (pend?.decision === 'given' ? ' on' : '')} disabled={busy} onClick={() => ask('given', 'keypad', [], '')}>✓ {t('given', lang)}</button>
          <button className={'secondary' + (pend?.decision === 'next_month' ? ' on' : '')} disabled={busy} onClick={() => ask('next_month', 'keypad', [], '')}>📅 {t('nextMonth', lang)}</button>
          <button className={'no' + (pend?.decision === 'refused' ? ' on' : '')} disabled={busy} onClick={() => ask('refused', 'keypad', [], '')}>✕ {t('refuse', lang)}</button>
        </div>
      )}
      {stage === 'decide' && pend && (
        <div className="row">
          <button className="yes" disabled={busy} onClick={commit}>✓ {str('confirmSave', lang)}</button>
          <button className="secondary" disabled={busy} onClick={() => setPend(null)}>✎ {str('changeIt', lang)}</button>
        </div>
      )}
      {meeting!.loans.length > 0 && <ul className="plain">{meeting!.loans.map((l) => <li key={l.id}>
        {group.members.find((m) => m.id === l.member)?.name}: ₹{inr(Number(l.values.amount))}
        {' · '}{purposeName(String(l.values.purpose), lang)} · {decisionName(String(l.values.decision), lang)}</li>)}</ul>}
      <button className="primary" onClick={leave}>⏹ {t('close', lang)}</button>
    </section>
  );
}
