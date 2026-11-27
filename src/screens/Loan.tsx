import { useEffect, useState } from 'react';
import { loanOk, owedOf, round10 } from '../ledger';
import { hasCmd, matchName, parseLoanRequest, parseMonths, tokenize, PURPOSES } from '../parser';
import { t, say, inr, quoted, purposeName, decisionName } from '../i18n';
import { params, type Ctx } from '../app/ctx';
import { TalkButton, Keypad, Empty, buzz } from '../app/ui';
import { str } from './strings';
import type { Lang } from '../ledger';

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
  const present = group.members.filter((m) => meeting!.attendance[m.id] === 'present');
  const owed = who ? owedOf(ctx.members[who]) : 0;
  const stage = !who ? 'who' : amount == null ? 'ask' : months == null ? 'months' : 'decide';

  // a member who still owes can get another loan, but the secretary hears about it first
  const owesText = (): Record<Lang, string> => {
    const name = group.members.find((m) => m.id === who)?.name ?? '';
    return { te: str('loanOwes', 'te', { name, x: inr(owed) }), hi: str('loanOwes', 'hi', { name, x: inr(owed) }), en: str('loanOwes', 'en', { name, x: inr(owed) }) };
  };
  useEffect(() => { if (who && owed > 0) ctx.speakT(owesText()); }, [who]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => { setWho(null); setAmount(null); setPurpose(''); setMonths(null); setHeardText(''); setFix(false); setErr(''); };
  // "tarvati", "vaddu" or "kaadu" while a request is open drops it and asks who is next
  const dropsRequest = (a: string) => hasCmd(a, 'next') || hasCmd(a, 'refuse') || hasCmd(a, 'no') || hasCmd(a, 'absent');
  const badLoan = () => { setErr(str('loanBad', lang)); ctx.speakT({ te: str('loanBad', 'te'), hi: str('loanBad', 'hi'), en: str('loanBad', 'en') }); };
  const cancelRequest = () => { reset(); setErr(str('loanCancelled', lang)); ctx.speakT(say.loanWho()); };

  const onResult = (alts: string[]) => {
    const a = alts[0] ?? '';
    setHeardText(a); setErr('');
    if (hasCmd(a, 'close')) { ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); return; }
    if (stage === 'who') {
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
      if (hasCmd(a, 'given')) decide('given');
      else if (hasCmd(a, 'nextmonth')) decide('next_month');
      else if (hasCmd(a, 'refuse')) decide('refused');
      else ctx.speakT(say.again());
    }
  };
  const decide = async (decision: string) => {
    if (!loanOk(amount ?? 0, months ?? 0)) { badLoan(); return; }
    await ctx.append({ meetingId: meeting!.id, type: 'loan', member: who, values: { amount, purpose, months, decision, instalment: round10((amount ?? 0) / (months ?? 1)) },
      alternatives: [heardText], chosenText: heardText, mode: ctx.mode, corrects: null });
    reset();
    buzz();
  };
  const wm = group.members.find((m) => m.id === who);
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
      {wm && owed > 0 && <div className="note warn" role="status">⚠ {owesText()[lang]}</div>}
      {who && (
        <div className="grid2">
          <div className="card"><div className="lbl">💵 {t('amount', lang)}</div><div className="num">{amount == null ? '-' : '₹' + inr(amount)}</div></div>
          <div className="card"><div className="lbl">🐐 {t('purpose', lang)}</div><div className="num sm">{purpose ? purposeName(purpose, lang) : '-'}</div></div>
          <div className="card"><div className="lbl">📅 {t('months', lang)}</div><div className="num">{months ?? '-'}</div></div>
          <div className="card"><div className="lbl">📅 {t('instalment', lang)}</div><div className="num">{amount && months ? '₹' + inr(round10(amount / months)) : '-'}</div></div>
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
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={stage === 'ask' ? quoted('loanAsk', lang) : stage === 'months' ? quoted('months', lang) : stage === 'decide'
        ? quoted('give', lang) : quoted('loanWho', lang)} />
      {stage === 'decide' && (
        <div className="row">
          <button className="yes" onClick={() => decide('given')}>✓ {t('given', lang)}</button>
          <button className="secondary" onClick={() => decide('next_month')}>📅 {t('nextMonth', lang)}</button>
          <button className="no" onClick={() => decide('refused')}>✕ {t('refuse', lang)}</button>
        </div>
      )}
      {meeting!.loans.length > 0 && <ul className="plain">{meeting!.loans.map((l) => <li key={l.id}>
        {group.members.find((m) => m.id === l.member)?.name}: ₹{inr(Number(l.values.amount))}
        {' · '}{purposeName(String(l.values.purpose), lang)} · {decisionName(String(l.values.decision), lang)}</li>)}</ul>}
      <button className="primary" onClick={() => { ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); }}>⏹ {t('close', lang)}</button>
    </section>
  );
}
