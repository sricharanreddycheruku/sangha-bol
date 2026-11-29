import { useEffect, useRef, useState } from 'react';
import { canGiveLoan, instalmentFor, loanLeftGive, loanOk, owedOf } from '../ledger';
import { chooseAlternative, hasCmd, parseLoanRequest, parseLoanSentence, parseMonths, parseRate, withoutName, PURPOSES } from '../parser';
import { fmtPct } from '../app/setup';
import { t, say, inr, quoted, purposeName, decisionName } from '../i18n';
import { params, type Ctx } from '../app/ctx';
import { Dock, Keypad, Empty, buzz } from '../app/ui';
import { str, strT } from './strings';
import './loan.css';
import StopSpeak from './StopSpeak';
import { oneShot } from '../app/auto';
import type { Lang } from '../ledger';
import { makeLoanVote, voteAllowsLoan } from '../../meeting-rules.mjs';
import { isExplicitApproval, conflictingLoanReadings, conflictingLoanActions, loanDraftForBorrower } from '../confirmation.mjs';
import { sameLoanTerms, type LoanTerms } from '../loan-confirmation';
import { examples, type SampleStep } from '../app/samples';

export default function Loan({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang } = ctx;
  const [who, setWho] = useState<string | null>(params.get('member') ? group.members.find((m) => m.name.toLowerCase() === params.get('member')!.toLowerCase())?.id ?? null : null);
  const [amount, setAmount] = useState<number | null>(null);
  const [purpose, setPurpose] = useState('');
  const [months, setMonths] = useState<number | null>(null);
  // the monthly rate said for this loan; the group rate when none was said
  const [rate, setRate] = useState<number | null>(null);
  const [heardText, setHeardText] = useState('');
  const [close, setClose] = useState<string[]>([]);
  const [kp, setKp] = useState('');
  const [fix, setFix] = useState(false);
  const [err, setErr] = useState('');
  // the decision waits for a read-back and a confirm; where it came from is kept for the saved entry
  const [pend, setPend] = useState<{ decision: string; alts: string[]; text: string; mode: 'voice' | 'keypad'; terms: LoanTerms } | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [voteEnabled, setVoteEnabled] = useState(false);
  const [tally, setTally] = useState({ support: '', oppose: '', abstain: '' });
  const saveOnce = useRef(oneShot()).current;
  const onResRef = useRef<(a: string[]) => void>(() => {});
  const present = group.members.filter((m) => meeting!.attendance[m.id] === 'present');
  const vote = voteEnabled && Object.values(tally).every(s => /^\d{1,6}$/.test(s)) ? makeLoanVote(present.length, Number(tally.support), Number(tally.oppose), Number(tally.abstain)) : null;
  const selected = who ? ctx.members[who] : undefined;
  const owed = selected ? owedOf(selected) : 0;
  // one active loan per member: someone who still owes gets no new loan
  const blocked = !!who && (!selected || !present.some(m => m.id === who) || !canGiveLoan(selected));
  const stage = !who ? 'who' : blocked ? 'blocked' : amount == null ? 'ask' : months == null ? 'months' : 'decide';
  const blockText = () => strT('loanBlocked', { name: group.members.find((m) => m.id === who)?.name ?? '', x: inr(owed) });
  useEffect(() => { if (blocked) ctx.speakT(blockText()); }, [who]); // eslint-disable-line react-hooks/exhaustive-deps

  // closing with a loan waiting for confirm: the first try only warns, the second leaves
  const warned = useRef(false);
  const leave = () => {
    if (pend && !warned.current) { warned.current = true; setErr(str('loanPending', lang)); ctx.speakT(strT('loanPending')); return; }
    ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close');
  };
  const reset = () => { setVoteEnabled(false); setTally({ support: '', oppose: '', abstain: '' }); warned.current = false; setWho(null); setAmount(null); setPurpose(''); setMonths(null); setRate(null); setHeardText(''); setFix(false); setErr(''); setPend(null); setPick([]); };
  // "tarvati", "vaddu" or "kaadu" while a request is open drops it and asks who is next
  const dropsRequest = (a: string) => hasCmd(a, 'next') || hasCmd(a, 'refuse') || hasCmd(a, 'no') || hasCmd(a, 'absent');
  const badLoan = () => { setErr(str('loanBad', lang)); ctx.speakT({ te: str('loanBad', 'te'), hi: str('loanBad', 'hi'), en: str('loanBad', 'en') }); };
  const cancelRequest = () => { reset(); setErr(str('loanCancelled', lang)); ctx.speakT(say.loanWho()); };
  // amount, purpose and months from one sentence; anything missing is asked next
  const takeRequest = (text: string, haveMonths: boolean) => {
    const r = parseLoanRequest(text);
    if (!r.amount || r.amount <= 0) return false;
    setAmount(r.amount); setPurpose(r.purpose);
    if (r.months && r.months >= 1) setMonths(r.months); else if (!haveMonths) ctx.speakT(say.askMonths());
    return true;
  };
  const selectBorrower = (id: string, spoken: Parameters<typeof loanDraftForBorrower>[3] = {}) => {
    const draft = loanDraftForBorrower(who, id, { amount, months, purpose, rate }, spoken);
    setWho(id); setClose([]); setPend(null); setPick([]); setFix(false); setKp('');
    if (who !== id) { setVoteEnabled(false); setTally({ support: '', oppose: '', abstain: '' }); warned.current = false; }
    setAmount(draft.amount); setMonths(draft.months); setPurpose(draft.purpose); setRate(draft.rate);
    if (draft.amount != null && draft.months == null && canGiveLoan(ctx.members[id])) ctx.speakT(say.askMonths());
  };
  const choose = (id: string) => { ctx.stopMic(); selectBorrower(id); };

  // a request the rules could not read goes to the AI backup; what it reads fills the same steps, and the
  // decision word and the confirm still come from the secretary
  const tryAi = (alts: string[]) => ctx.rescue(alts, { mode: 'loan', member: group.members.find((m) => m.id === who)?.name ?? null }, (x) => onResRef.current(x));
  const onResult = (alts: string[]) => {
    if (busy) return;
    const best = chooseAlternative(alts, {});
    const a = stage === 'who' || stage === 'blocked' ? alts.find(text => text.trim()) ?? '' : best.text;
    setHeardText(a); setErr(''); setPick([]);
    const spokenAlts = alts.filter(text => text.trim());
    const actions = spokenAlts.map(text => {
      const cmds = (['close', 'next', 'given', 'refuse', 'nextmonth', 'no'] as const).filter(c => hasCmd(text, c));
      return isExplicitApproval([text]) ? ['approve'] : cmds;
    });
    const readings = spokenAlts.map(text => {
      const parsed = stage === 'who' || stage === 'blocked' ? parseLoanSentence(text, present.map(m => m.name)) : parseLoanRequest(text);
      return { ...parsed, member: 'name' in parsed ? parsed.name as string | null : null, months: stage === 'months' ? parseMonths(text) : parsed.months, rate: parseRate(text) };
    });
    if (best.ambiguous || conflictingLoanActions(actions) || conflictingLoanReadings(readings)) {
      setPick(best.ambiguous ? best.choices : [...new Set(alts)].slice(0, 3)); setPend(null); ctx.stopAuto(); ctx.speakT(strT('whichOne')); return;
    }
    // Never act on AI-generated control words.
    if (ctx.fromAi(alts) && actions.some(x => x.length)) { setPend(null); ctx.speakT(strT('voiceRouteRetry')); return; }
    if (hasCmd(a, 'close')) { leave(); return; }
    // "vaddi okka rupayi" at any step sets this loan's rate; said alone it is read back and the step stays
    const said = parseRate(a);
    if (said !== null) {
      setRate(said); setPend(null);
      if (pend) { ctx.speakT(strT('loanReviewAgain')); return; }
      const alone = !parseLoanRequest(a).amount && !(stage === 'months' && parseMonths(a));
      if (alone && stage !== 'who' && stage !== 'blocked') { ctx.speakT(strT('rateSet', { rate: fmtPct(said) })); return; }
    }
    if (stage === 'who' || stage === 'blocked') {
      // "tarvati" finishes the loans, "sare" or "appulu" asks who wants one
      if (hasCmd(a, 'next')) { ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); return; }
      // the member first ("సరస్వతికి", "Saraswathi ko"), then the rest of the same sentence is her request
      const r = parseLoanSentence(a, present.map((m) => m.name));
      const hit = present.find((m) => m.name === r.name);
      if (hit) { selectBorrower(hit.id, { amount: r.amount, months: r.months && r.months >= 1 ? r.months : null, purpose: r.purpose, rate: said }); return; }
      if (r.amount && r.amount > 0) {
        // A new unnamed request can never inherit the blocked borrower's rate or vote.
        if (who) { setWho(null); setRate(said); setVoteEnabled(false); setTally({ support: '', oppose: '', abstain: '' }); }
        setAmount(r.amount); setPurpose(r.purpose); setMonths(r.months && r.months >= 1 ? r.months : null);
      }
      // no name heard: keep what was said and ask who; close names only when a word sounded like one
      if (tryAi(alts)) return;
      setClose(r.close); ctx.speakT(r.close.length ? say.closest(r.close) : say.loanWho());
    } else if (stage === 'ask') {
      const wm = present.find((m) => m.id === who);
      const named = parseLoanSentence(a, group.members.map(m => m.name));
      if (named.name && named.name !== wm?.name) { setErr(str('loanOtherBorrower', lang)); ctx.speakT(strT('loanOtherBorrower')); return; }
      if (takeRequest(wm ? withoutName(a, wm.name) : a, months != null)) return;
      if (dropsRequest(a)) cancelRequest();
      else if (tryAi(alts)) return;
      else { setErr(say.again()[lang]); ctx.speakT(say.again()); }
    } else if (stage === 'months') {
      const n = parseMonths(a);
      if (n && n >= 1) setMonths(n);
      else if (dropsRequest(a)) cancelRequest();
      else if (tryAi(alts)) return;
      else ctx.speakT(say.askMonths());
    } else {
      // a refusal is checked before a give: "don't give" must never save a loan
      if (pend && !ctx.fromAi(alts) && isExplicitApproval(alts)) commit();
      else if (hasCmd(a, 'refuse')) ask('refused', 'voice', alts, a);
      else if (hasCmd(a, 'given')) ask('given', 'voice', alts, a);
      else if (hasCmd(a, 'nextmonth')) ask('next_month', 'voice', alts, a);
      else if (pend && hasCmd(a, 'no')) { setPend(null); ctx.speakT(say.again()); }
      // "sare" alone does not give a loan: say the word that does
      else if (!pend && hasCmd(a, 'yes')) { setErr(str('sayGive', lang)); ctx.speakT(strT('sayGive')); }
      else { setPend(null); setErr(say.again()[lang]); ctx.speakT(say.again()); }
    }
  };
  onResRef.current = onResult;
  const confirmText = (decision: string) => {
    const terms = pend?.decision === decision ? pend.terms : currentTerms();
    return textFor(decision, terms);
  };
  const currentTerms = (): LoanTerms => ({ member: who ?? '', amount: amount ?? 0, months: months ?? 0, rate: rate ?? group.rate, purpose, meetingId: meeting!.id, head: ctx.log.at(-1)?.hash ?? null, ...(vote ? { vote } : {}) });
  const textFor = (decision: string, terms: LoanTerms) => {
    const name = group.members.find((m) => m.id === terms.member)?.name ?? '';
    const f = (l: Lang) => str('loanConfirm', l, { name, amt: inr(terms.amount), months: terms.months, rate: fmtPct(terms.rate), purpose: terms.purpose ? purposeName(terms.purpose, l) : '—', dec: decisionName(decision, l) }) + (terms.vote ? ' ' + str('loanVoteReadback', l, { ...terms.vote }) : ' ' + str('loanVoteNone', l));
    return { te: f('te'), hi: f('hi'), en: f('en') };
  };
  // read member, amount, months and decision back; nothing is saved until the secretary confirms
  const ask = (decision: string, mode: 'voice' | 'keypad', alts: string[], text: string) => {
    if (busy || !who || blocked) return;
    if (voteEnabled && !vote) { setErr(str('loanVoteInvalid', lang)); ctx.speakT(strT('loanVoteInvalid')); return; }
    if (decision === 'given' && vote && !voteAllowsLoan(vote)) { setErr(str('loanVoteNoMajority', lang)); ctx.speakT(strT('loanVoteNoMajority')); return; }
    if (decision === 'given' && !meeting!.turns[who]) { setErr(str('loanPaymentFirst', lang)); ctx.speakT(strT('loanPaymentFirst')); return; }
    if (!loanOk(amount ?? 0, months ?? 0)) { badLoan(); return; }
    if (decision === 'given' && !canGiveLoan(ctx.members[who!])) { setErr(blockText()[lang]); ctx.speakT(blockText()); return; }
    const terms = currentTerms();
    setPend({ decision, alts: [...alts], text, mode, terms }); saveOnce.reset(); warned.current = false;
    ctx.speakT(textFor(decision, terms));
  };
  const commit = async () => {
    if (!pend || busy || pick.length || (voteEnabled && !vote)) return;
    if (blocked || !sameLoanTerms(pend.terms, currentTerms())) { setPend(null); setErr(str('loanReviewAgain', lang)); ctx.speakT(strT('loanReviewAgain')); return; }
    if (!saveOnce.take()) return;
    const terms = pend.terms;
    setBusy(true);
    try {
      await ctx.append({ meetingId: terms.meetingId, type: 'loan', member: terms.member, values: { amount: terms.amount, purpose: terms.purpose, months: terms.months, decision: pend.decision, instalment: instalmentFor(terms.amount, terms.months), rate: terms.rate, ...(terms.vote ? { vote: terms.vote } : {}) },
        alternatives: pend.alts, chosenText: pend.text, mode: pend.mode, corrects: null }, undefined, terms.head);
      reset();
      buzz();
    } catch { saveOnce.reset(); } finally { setBusy(false); }
  };
  const wm = group.members.find((m) => m.id === who);
  const step: SampleStep = stage === 'who' || stage === 'blocked' ? 'loan-who' : stage === 'ask' ? 'loan-ask' : stage === 'months' ? 'loan-months' : pend ? 'loan-confirm' : 'loan-decide';
  const hint = stage === 'ask' ? quoted('loanAsk', lang) : stage === 'months' ? quoted('months', lang) : stage === 'decide' ? quoted('give', lang) : quoted('loanWho', lang);
  return (
    <section className="screen two">
      <div className="pane">
        <h1>🏦 {t('loanReq', lang)}</h1>
        {stage === 'who' && (
          <>
            <div className="muted big">{t('loanPrompt', lang)}</div>
            {present.length === 0 && <Empty icon="🪑" text={str('emptyPresent', lang)} />}
            <div className="namegrid">{(close.length ? present.filter((m) => close.includes(m.name)) : present).map((m) => <button key={m.id} className="pill"
              onClick={() => choose(m.id)}>{m.name}</button>)}</div>
          </>
        )}
        {wm && <div className="who"><div className="bigname">{wm.name}</div></div>}
        {blocked && <div className="note warn" role="alert">⛔ {blockText()[lang]}</div>}
        {((who && !blocked) || (!who && amount != null)) && (
          <div className="grid2">
            <div className="card"><div className="lbl">💵 {t('amount', lang)}</div><div className="num">{amount == null ? '-' : '₹' + inr(amount)}</div></div>
            <div className="card"><div className="lbl">🐐 {t('purpose', lang)}</div><div className="num sm">{purpose ? purposeName(purpose, lang) : '-'}</div></div>
            <div className="card"><div className="lbl">📅 {t('months', lang)}</div><div className="num">{months ?? '-'}</div></div>
            <div className="card"><div className="lbl">📅 {t('instalment', lang)}</div><div className="num">{amount && months ? '₹' + inr(instalmentFor(amount, months)) : '-'}</div></div>
            <div className="card"><div className="lbl">% {t('rate', lang)}</div><div className="num">{fmtPct(rate ?? group.rate)}%</div></div>
          </div>
        )}
        {stage === 'months' && <div className="readback">🔊 {say.askMonths()[lang]}</div>}
        {heardText && (stage === 'ask' || stage === 'months')
          ? <button className="heard" onClick={() => setFix(true)}>🗣 {str('heard', lang)}: “{heardText}” <span>✎ {str('tapFix', lang)}</span></button>
          : heardText && <div className="heard">🗣 {str('heard', lang)}: “{heardText}”</div>}
        {(ctx.mode === 'keypad' || fix) && (stage === 'ask' || stage === 'months') && (
          <div className="kpwrap">
            {stage === 'ask' && <div className="row wrap">{[...new Set(Object.values(PURPOSES))].map((x) => <button key={x} className={'pill' + (purpose === x ? ' on' : '')}
              onClick={() => setPurpose(x)}>{purposeName(x, lang)}</button>)}</div>}
            <div className="lbl">⌨ {t(stage === 'ask' ? 'amount' : 'months', lang)}</div>
            <Keypad value={kp} onChange={setKp} onOk={() => {
              const n = Number(kp) || 0;
              if (stage === 'ask' ? n <= 0 : n < 1) { badLoan(); setKp(''); return; }
              setErr('');
              if (stage === 'ask') { setAmount(n); ctx.speakT(say.askMonths()); } else setMonths(n);
              setKp(''); setFix(false);
            }} />
          </div>
        )}
        {err && <div className="note warn" role="alert">{err}</div>}
        {who && !blocked && !meeting!.turns[who] && <div className="note">{str('loanPaymentFirst', lang)} <button className="mini" onClick={() => { ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: present.findIndex(m => m.id === who) }); ctx.go('turn'); }}>{str('reviewPayments', lang)}</button></div>}
        {pick.length > 0 && (
          <div role="group" aria-label={str('whichOne', lang)}>
            <div className="readback">❓ {str('whichOne', lang)}</div>
            <div className="choice">{pick.map((x) => <button key={x} className="pill" onClick={() => { ctx.stopMic(); onResult([x]); }}>{x}</button>)}</div>
          </div>
        )}
        {stage === 'decide' && <section className="card loan-vote">
          <label><input type="checkbox" checked={voteEnabled} disabled={busy} onChange={e => { ctx.stopAuto(true); ctx.stopMic(); setVoteEnabled(e.target.checked); setTally({ support: '', oppose: '', abstain: '' }); setPend(null); }} /> {str('loanVoteRecord', lang)}</label>
          <p className="muted">{str('loanVoteHint', lang, { n: present.length })}</p>
          {voteEnabled && <>
            <div className="grid2">{(['support', 'oppose', 'abstain'] as const).map(key => <label key={key}>{str(key === 'support' ? 'loanVoteSupport' : key === 'oppose' ? 'loanVoteOppose' : 'loanVoteAbstain', lang)}<input className="field" inputMode="numeric" maxLength={6} value={tally[key]} disabled={busy} onChange={e => { ctx.stopMic(); setPend(null); setTally(t => ({ ...t, [key]: e.target.value })); }} /></label>)}</div>
            <p role="status" className={vote && voteAllowsLoan(vote) ? 'note' : 'note warn'}>{str(!vote ? 'loanVoteInvalid' : voteAllowsLoan(vote) ? 'loanVoteMajority' : 'loanVoteNoMajority', lang)}</p>
          </>}
        </section>}
        {pend && <div className="readback" role="status">🔊 {confirmText(pend.decision)[lang]}</div>}
        {pend?.decision === 'given' && selected && (() => { const l = loanLeftGive(selected, pend.terms.amount, pend.terms.months);
          return <div className="loanleft" role="status">📈 {str('loanLeft', lang, { from: inr(l.from), to: inr(l.to) })}</div>; })()}
        {stage === 'decide' && (
          <div className="row decide">
            <button className={'yes' + (pend?.decision === 'given' ? ' on' : '')} disabled={busy || pick.length > 0 || !!(voteEnabled && (!vote || !voteAllowsLoan(vote)))} onClick={() => ask('given', 'keypad', [], '')}>✓ {t('given', lang)}</button>
            <button className={'secondary' + (pend?.decision === 'next_month' ? ' on' : '')} disabled={busy || pick.length > 0 || (voteEnabled && !vote)} onClick={() => ask('next_month', 'keypad', [], '')}>📅 {t('nextMonth', lang)}</button>
            <button className={'no' + (pend?.decision === 'refused' ? ' on' : '')} disabled={busy || pick.length > 0 || (voteEnabled && !vote)} onClick={() => ask('refused', 'keypad', [], '')}>✕ {t('refuse', lang)}</button>
          </div>
        )}
        <StopSpeak lang={lang} />
      </div>
      <aside className="side">
        <div className="sidehead"><span>🏦 {str('loansToday', lang)}</span></div>
        {meeting!.loans.length === 0 ? <div className="muted">{str('noLoans', lang)}</div> : <div className="mlist">{meeting!.loans.map((l) => (
          <div key={l.id} className="mrow done"><b>{l.values.decision === 'given' ? '✓' : l.values.decision === 'refused' ? '✕' : '📅'}</b>
            <span>{group.members.find((m) => m.id === l.member)?.name}</span>
            <small>₹{inr(Number(l.values.amount))} · {purposeName(String(l.values.purpose), lang)} · {decisionName(String(l.values.decision), lang)}</small></div>
        ))}</div>}
      </aside>
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)} hint={hint}
        examples={examples(lang, step, undefined, present.filter((m) => !meeting!.loans.some((l) => l.member === m.id)).map((m) => m.name))}>
        {pend && <>
          <button className="secondary" disabled={busy} onClick={() => setPend(null)}>✎ {str('changeIt', lang)}</button>
          <button className="yes primary" disabled={busy} onClick={commit}>✓ {str('confirmSave', lang)}</button>
        </>}
        {!pend && who && <button className="secondary" onClick={reset}>↩ {str('chooseOther', lang)}</button>}
        {!pend && !who && <button className="primary" onClick={leave}>🔒 {t('close', lang)} ▶</button>}
      </Dock>
    </section>
  );
}
