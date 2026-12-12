import { useEffect, useRef, useState } from 'react';
import { LANGS, pickText } from '../lang';
import { activeMembers, canGiveLoan, isFlat, isHere, instalmentFor, loanLeftGive, loanOk, owedOf, totalRepayable } from '../ledger';
import { chooseAlternative, hasCmd, parseLoanRequest, parseLoanSentence, parseMonths, parseRate, withoutName, PURPOSES } from '../parser';
import { fmtPct } from '../app/setup';
import { t, say, inr, quoted, purposeName, decisionName } from '../i18n';
import { params, type Ctx, type Texts } from '../app/ctx';
import { hasQuorum, loanSay, loanWarnings, APPROVERS, isLeader, canApprove, saysObject, OBJECT_MS, voteCount } from '../loanRules';
import { nameSaid } from '../sarvam';
import { Dock, Keypad, Empty, buzz, showAboveDock } from '../app/ui';
import { Icon } from '../app/icons';
import { str, strT } from './strings';
import './loan.css';
import StopSpeak from './StopSpeak';
import { oneShot } from '../app/auto';
import type { Lang } from '../ledger';
import { examples, type SampleStep } from '../app/samples';
import { awayKind, saysNo, dropsPick, missCount, loanEdit, switchReply, focusLost, whileOn, plainCmd, withAlias, loadAliases, rememberAlias } from './turnLogic';
import { speechIn } from '../speech';
import { loadWarning, monthlyLoad, otherLoansQuestion, parseOtherLoans } from '../features/loanGuards';
import { loanVoteCarried, votesNeeded } from '../features/reask';
import { teachHear, teachStart, type TeachBack } from '../features/teachBack';
import { fs } from '../features/strings';
import { joinT } from '../features/join';
import { ui } from '../app/uiStrings';
import { ev, evT, hhmm } from '../features/eventStrings';
import { gs } from '../features/groupStrings';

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
  const [pend, setPend] = useState<{ decision: string; alts: string[]; text: string; mode: 'voice' | 'keypad' } | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // what she pays on loans outside the group each month, as she says it; null until asked and answered
  const [otherPay, setOtherPay] = useState<number | null>(null);
  // yes votes counted by the group; null means not counted, and the loan is not held back
  const [votes, setVotes] = useState<number | null>(null);
  // objections said or tapped while this request is open; kept on the loan entry and in the minutes
  const [objections, setObjections] = useState(0);
  // after a loan is given she says the amount, months and instalment back
  const [teach, setTeach] = useState<{ state: TeachBack; line: Texts } | null>(null);
  const saving = useRef(false);
  // the last answer was heard but not understood
  const [retry, setRetry] = useState(false);
  // "Changed: ..." after a spoken edit or "staying with" after a no to a switch, shown as well as spoken
  const [changed, setChanged] = useState<Texts | null>(null);
  // another member's request at the decision waits for a yes before the loan on screen is dropped
  const [sw, setSw] = useState<{ id: string; name: string; text: string } | null>(null);
  const changedRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (changed) showAboveDock(changedRef.current); }, [changed]);
  const swRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sw) showAboveDock(swRef.current); }, [sw]);
  // a member named who is not here: marked absent (a yes marks her present), gone home early, or left the group
  const [away, setAway] = useState<{ id: string; name: string; kind: 'absent' | 'left' | 'gone'; text: string } | null>(null);
  const awayRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (away) showAboveDock(awayRef.current); }, [away]);
  const saveOnce = useRef(oneShot()).current;
  const onResRef = useRef<(a: string[]) => void>(() => {});
  // the read-back waiting for a yes sits under the dock on a small phone: bring it into view
  const pendRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pend) showAboveDock(pendRef.current); }, [pend]);
  // misses in a row; steer: stop asking again and point to the keypad or the buttons
  const misses = useRef(0);
  const [steer, setSteer] = useState(false);
  const kpRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (steer && fix) showAboveDock(kpRef.current); }, [steer, fix]);
  const miss = (prior = misses.current, again: () => void = () => ctx.speakT(say.again())) => {
    const r = missCount(prior, false);
    misses.current = r.n;
    if (!r.steer) { again(); return; }
    ctx.stopAuto(); setSteer(true);
    if (stage === 'ask' || stage === 'months') { setFix(true); ctx.speakT(say.keypad()); } else ctx.speakT(strT('tapSay'));
  };
  // a member who went home early has no vote and does not count for the quorum after she left
  const present = group.members.filter((m) => isHere(meeting!, m.id) && !ctx.members[m.id]?.exited);
  const groupSize = activeMembers(group, ctx.members).length;
  // a loan to a leader: two other present members, not leaders, say yes by name before it can be given
  const [okBy, setOkBy] = useState<string[]>([]);
  useEffect(() => setOkBy([]), [who]);
  const leaderLoan = isLeader(group.leaders, who);
  const okFrom = leaderLoan ? present.filter((m) => canApprove(group.leaders, who!, m.id)) : [];
  const needOk = leaderLoan && okBy.length < APPROVERS;
  const nameOfId = (id: string) => group.members.find((m) => m.id === id)?.name ?? id;
  // every member is matched, so an absent name is never taken for a present one that sounds like it
  const allNames = group.members.map((m) => m.name);
  const notHere = (name: string | null | undefined, text: string) => {
    const x = name ? group.members.find((m) => m.name === name) : undefined;
    const kind = x ? awayKind(meeting!, x.id, !!ctx.members[x.id]?.exited) : 'here';
    return x && kind !== 'here' ? { id: x.id, name: x.name, kind, text } : null;
  };
  // absent and still owing: marking her present would not help, so both are said and nothing is offered
  const owesToo = (x: NonNullable<typeof away>) => x.kind === 'absent' && !canGiveLoan(ctx.members[x.id]);
  const awayLine = (x: NonNullable<typeof away>): Texts => owesToo(x)
    ? joinT(evT('leftNotHere', { name: x.name }), strT('loanBlocked', { name: x.name, x: inr(owedOf(ctx.members[x.id])) }))
    : evT(x.kind === 'absent' ? 'absentAsk' : x.kind === 'gone' ? 'goneAsk' : 'leftAway', { name: x.name });
  const sayAway = (x: NonNullable<typeof away>) => { setAway(x); ctx.speakT(awayLine(x)); };
  const leaderLine = (l: Lang) => ui('leaderNeed', l, { name: nameOfId(who ?? ''), n: okBy.length });
  const leaderSay = (): Texts => Object.fromEntries(LANGS.map((l) => [l, leaderLine(l)])) as Texts;
  const owed = who ? owedOf(ctx.members[who]) : 0;
  // one active loan per member: someone who still owes gets no new loan
  const blocked = !!who && !canGiveLoan(ctx.members[who]);
  const stage = !who ? 'who' : blocked ? 'blocked' : amount == null ? 'ask' : months == null ? 'months' : 'decide';
  useEffect(() => { misses.current = 0; setSteer(false); setRetry(false); }, [stage]);
  const blockText = () => strT('loanBlocked', { name: group.members.find((m) => m.id === who)?.name ?? '', x: inr(owed) });
  // a loan is given only with the group's quorum present (two thirds unless the group set its own rule)
  const quorum = hasQuorum(present.length, groupSize, group.quorum);
  const noQuorum = () => loanSay.noQuorum(present.length, groupSize, group.quorum);
  // said before the vote; they inform and do not block. An open loan is already blocked above
  const warnsFor = (amt: number): Texts | null => {
    if (!who) return null;
    const o = { amount: amt, savings: ctx.members[who].savingsTotal, owed, cash: meeting!.totals.cash };
    const w = loanWarnings(o).filter((x) => x !== 'openLoan');
    return w.length ? loanSay.warn(w, o) : null;
  };
  const warn = stage === 'decide' ? warnsFor(amount ?? 0) : null;
  const whoName = group.members.find((m) => m.id === who)?.name;
  const otherQ = whoName ? otherLoansQuestion(whoName) : null;
  const load = stage === 'decide' && who && otherPay !== null && amount && months ? monthlyLoad({
    otherMonthly: otherPay, groupInstalment: owed > 0 ? ctx.members[who].instalment : 0,
    newInstalment: instalmentFor(amount, months), savings: ctx.members[who].savingsTotal,
  }) : null;
  const heavy = load ? loadWarning(load) : null;
  const need = votesNeeded(present.length);
  const voteShort = votes !== null && !loanVoteCarried(votes, present.length);
  const shortVote = (): Texts => ({ te: ui('voteShort', 'te'), hi: ui('voteShort', 'hi'), en: ui('voteShort', 'en') });
  const join = (a: Texts, b: Texts | null): Texts => (b ? { te: a.te + ' ' + b.te, hi: a.hi + ' ' + b.hi, en: a.en + ' ' + b.en } : a);
  // the whole amount she will pay back, said before the vote so nobody votes on the loan amount alone
  const repayLine = (l: Lang) => {
    const a = amount ?? 0, mo = months ?? 1, total = totalRepayable(a, mo, rate ?? group.rate, isFlat(group));
    return ui('repayTotal', l, { name: whoName ?? '', total: inr(total), amt: inr(a), int: inr(total - a), months: mo });
  };
  const repayT = (): Texts => Object.fromEntries(LANGS.map((l) => [l, repayLine(l) + ' ' + ui('objectAsk', l)])) as Texts;
  const object = () => { const n = objections + 1; setObjections(n); ctx.speakT(Object.fromEntries(LANGS.map((l) => [l, ui('objectNoted', l, { n })])) as Texts); };
  useEffect(() => {
    if (stage !== 'decide') return;
    if (!quorum) ctx.speakT(noQuorum()); else if (otherQ && otherPay === null) ctx.speakT(joinT(repayT(), warn ? joinT(warn, otherQ) : otherQ)); else ctx.speakT(warn ? joinT(repayT(), warn) : repayT());
  }, [stage, who]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (blocked && !saving.current) { setPend(null); ctx.speakT(blockText()); }
  }, [who, blocked]); // eslint-disable-line react-hooks/exhaustive-deps
  // a mic opened for one request closes when another member is chosen or the screen is left, so a later
  // "give" or "yes" never acts on the request that is gone; leaving also stops the read-back
  useEffect(() => () => ctx.stopMic(), [who]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  // back to the member list (pick someone else, saved, cancelled): the tapped button is gone, so focus the first name
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (who) return;
    const t = setTimeout(() => { if (focusLost(document.activeElement, document.body)) gridRef.current?.querySelector('button')?.focus({ preventScroll: true }); });
    return () => clearTimeout(t);
  }, [who]);

  // closing with a loan waiting for confirm: the first try only warns, the second leaves
  const warned = useRef(false);
  // a spoken "close meeting" means the meeting, even when the loan was asked in the middle of the payments
  const leave = (closeMeeting = false) => {
    if (saving.current) return;
    if (pend && !warned.current) { warned.current = true; setErr(str('loanPending', lang)); ctx.speakT(strT('loanPending')); return; }
    if (ctx.loanFrom && !(closeMeeting && meeting)) { ctx.loanBack(); return; }
    ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close');
  };
  const reset = () => { warned.current = false; setOtherPay(null); setVotes(null); setObjections(0); setWho(null); setAmount(null); setPurpose(''); setMonths(null); setRate(null); setHeardText(''); setKp(''); setFix(false); setErr(''); setPend(null); setPick([]); setChanged(null); setSw(null); setLearnt(''); setAway(null); };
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
  const keepLine = () => strT('loanKeep', { name: wm?.name ?? '' });
  const keep = () => { const line = keepLine(); setChanged(line); ctx.speakT(line); };
  // her name first, then the rest of the same sentence is her request; the old request is dropped
  const switchTo = (id: string, text: string) => {
    const r = parseLoanSentence(text, present.map((m) => m.name));
    reset(); setWho(id);
    if (r.amount && r.amount > 0) { setAmount(r.amount); setPurpose(r.purpose); setMonths(r.months && r.months >= 1 ? r.months : null); }
    if (r.amount && !(r.months && r.months >= 1) && canGiveLoan(ctx.members[id])) ctx.speakT(say.askMonths());
  };
  // she came after the roll call: marked present as a late arrival, then her request goes on with what was said
  const markHere = async (x: NonNullable<typeof away>, mode: 'voice' | 'keypad') => {
    setAway(null);
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'attendance', member: x.id, values: { status: 'present', event: 'late' },
        alternatives: x.text ? [x.text] : [], chosenText: x.text, mode, corrects: null });
    } catch { return; }
    // opened from a turn: the turn to go back to keeps its member when she joins the queue ahead of it
    const f = ctx.loanFrom, b = f?.back;
    if (f && b?.step === 'turns') {
      const inQ = (id: string) => meeting!.attendance[id] === 'present' && !ctx.members[id]?.exited;
      const cur = group.members.filter((m) => inQ(m.id))[b.index];
      const i = cur ? group.members.filter((m) => inQ(m.id) || m.id === x.id).indexOf(cur) : -1;
      if (i >= 0) f.back = { ...b, index: i };
    }
    const r = parseLoanSentence(x.text, allNames);
    const amt = r.amount && r.amount > 0 ? r.amount : who ? null : amount;
    const mo = r.amount && r.amount > 0 ? (r.months && r.months >= 1 ? r.months : null) : who ? null : months;
    const pur = r.amount && r.amount > 0 ? r.purpose : who ? '' : purpose;
    reset(); setWho(x.id); setAmount(amt); setMonths(mo); setPurpose(pur);
    const done = evT('lateDone', { name: x.name, time: hhmm(new Date().toISOString()) });
    setChanged(done);
    // with amount and months both said, the vote step speaks next on its own
    if (canGiveLoan(ctx.members[x.id])) ctx.speakT(amt == null ? joinT(done, strT('loanHowMuch')) : mo == null ? joinT(done, say.askMonths()) : done);
  };
  // what was said when no member was heard; the one tapped next is remembered for that word on this phone
  const unmatched = useRef('');
  const [learnt, setLearnt] = useState('');
  const choose = (id: string) => {
    const w = unmatched.current ? rememberAlias(group.name, unmatched.current, present, id) : null;
    unmatched.current = '';
    setLearnt(w ? str('nameLearnt', lang, { word: w, name: present.find((m) => m.id === id)!.name }) : '');
    setWho(id); setClose([]); setTeach(null); setAway(null);
    if (amount != null && months == null && canGiveLoan(ctx.members[id])) ctx.speakT(say.askMonths());
  };

  // a request the rules could not read goes to the AI backup; what it reads fills the same steps, and the
  // decision word and the confirm still come from the secretary
  const curWho = useRef(who);
  curWho.current = who;
  const tryAi = (alts: string[]) => ctx.rescue(alts, { mode: 'loan', member: group.members.find((m) => m.id === who)?.name ?? null }, whileOn(curWho, who, (x) => onResRef.current(x)));
  const wm = group.members.find((m) => m.id === who);
  const onResult = (alts: string[]) => {
    if (saving.current) return;
    const best = chooseAlternative(alts, {});
    // the phone heard its own question or read-back: nothing changes and the mic listens again
    if (speechIn.echoOf(best.text, plainCmd(best.text, best.parsed))) { setTimeout(() => ctx.talkRef.current?.(), 0); return; }
    // "close meeting" or "next" ends the teach-back and is taken as said
    if (teach?.state.status === 'asking' && !hasCmd(alts[0] ?? '', 'close') && !hasCmd(alts[0] ?? '', 'next')) {
      const r = teachHear(teach.state, alts[0] ?? '');
      setTeach({ state: r.state, line: r.say }); setHeardText(alts[0] ?? ''); ctx.speakT(r.say); return;
    }
    if (teach) setTeach(null);
    const a = stage === 'who' || stage === 'blocked' ? alts[0] ?? '' : best.text;
    setHeardText(ctx.heardOf(a)); setErr(''); setLearnt(''); setPick([]); setRetry(false); setSteer(false); setChanged(null);
    // the answer to "Switch to Lakshmi?": yes takes her request, no keeps this loan, other words go on as usual
    const asked = sw; setSw(null);
    if (asked) {
      const y = switchReply(a);
      if (y === 'yes') { switchTo(asked.id, asked.text); return; }
      if (y === 'no') { keep(); return; }
    }
    // the answer to "she was marked absent, has she come?": yes marks her present, no asks who again
    const aw = away; setAway(null);
    if (aw?.kind === 'absent' && !owesToo(aw)) {
      const y = switchReply(a);
      if (y === 'yes') { void markHere(aw, 'voice'); return; }
      if (y === 'no') { ctx.speakT(who ? keepLine() : say.loanWho()); return; }
    }
    // anything understood starts the miss count again
    const prior = misses.current; misses.current = 0;
    // "kaadu" to "which one is right?" over guesses that disagree: the question goes, the request stays
    if (dropsPick(best.text, best.parsed, pick)) { setErr(str('pickNo', lang)); ctx.speakT(strT('pickNo')); return; }
    if (hasCmd(a, 'close')) { leave(true); return; }
    if (stage === 'decide' && !pend && saysObject(a)) { object(); return; }
    // "vaddi okka rupayi" at any step sets this loan's rate; said alone it is read back and the step stays
    const said = parseRate(a);
    if (said !== null) {
      setRate(said); setPend(null);
      const alone = !parseLoanRequest(a).amount && !(stage === 'months' && parseMonths(a));
      if (alone && stage !== 'who' && stage !== 'blocked') { ctx.speakT(strT('rateSet', { rate: fmtPct(said) })); return; }
    }
    // guesses that disagree on money or on yes/no are never settled by the phone
    if ((best.ambiguous === 'amount' && (stage === 'ask' || stage === 'months')) || (best.ambiguous === 'consent' && stage === 'decide')) {
      setPick(best.choices); ctx.speakT(strT('whichOne')); return;
    }
    if (stage === 'who' || stage === 'blocked') {
      // "tarvati" finishes the loans, "sare" or "appulu" asks who wants one
      if (hasCmd(a, 'next')) { if (ctx.loanFrom) { ctx.loanBack(); return; } ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); return; }
      // the member first ("సరస్వతికి", "Saraswathi ko"), then the rest of the same sentence is her request
      const r = parseLoanSentence(withAlias(a, group.members, loadAliases(group.name)), allNames);
      unmatched.current = '';
      if (r.amount && r.amount > 0) { setAmount(r.amount); setPurpose(r.purpose); setMonths(r.months && r.months >= 1 ? r.months : null); }
      const nh = notHere(r.name, a);
      if (nh) { sayAway(nh); return; }
      const hit = present.find((m) => m.name === r.name);
      if (hit) {
        setWho(hit.id); setClose([]);
        if ((r.amount || amount != null) && !(r.amount ? r.months : months) && canGiveLoan(ctx.members[hit.id])) ctx.speakT(say.askMonths());
        return;
      }
      // no name heard: keep what was said and ask who; close names only when a word sounded like one
      if (tryAi(alts)) return;
      unmatched.current = a;
      const near = r.close.filter((n) => present.some((m) => m.name === n));
      setClose(near); ctx.speakT(near.length ? say.closest(near) : say.loanWho());
    } else if (stage === 'ask') {
      const wm = present.find((m) => m.id === who);
      if (takeRequest(wm ? withoutName(a, wm.name) : a, months != null)) return;
      if (dropsRequest(a)) cancelRequest();
      else if (tryAi(alts)) return;
      else { setErr(say.again()[lang]); setRetry(true); miss(prior); }
    } else if (stage === 'months') {
      const n = parseMonths(a);
      if (n && n >= 1) setMonths(n);
      else if (dropsRequest(a)) cancelRequest();
      else if (tryAi(alts)) return;
      else miss(prior, () => ctx.speakT(say.askMonths()));
    } else {
      // "vere appu ledu" to the other-loans question; amounts are typed, since a number here edits the loan
      if (!pend && otherPay === null && parseOtherLoans(a)?.has === false && !parseLoanRequest(a).amount) {
        setOtherPay(0); ctx.speakT(strT('sayGive')); return;
      }
      // a leader's loan: members naming themselves to agree are counted, not taken as a switch to their own loan
      if (needOk && !pend) {
        const said = okFrom.filter((m) => !okBy.includes(m.id) && nameSaid(a, m.name, present.map((x) => x.name)));
        if (said.length) {
          const next = [...okBy, ...said.map((m) => m.id)].slice(0, APPROVERS);
          setOkBy(next);
          const names = next.map(nameOfId).join(', ');
          ctx.speakT(Object.fromEntries(LANGS.map((l) => [l, ui('leaderOk', l, { names }) + ' ' + (next.length >= APPROVERS ? pickText(strT('sayGive'), l) : ui('leaderNeed', l, { name: nameOfId(who ?? ''), n: next.length }))])) as Texts);
          return;
        }
      }
      // "ఎనిమిది మంది అవును": the yes votes counted by the group go on the counter, never into the amount
      const vc = !pend ? voteCount(a) : null;
      if (vc !== null) {
        const n = Math.min(present.length, vc); setVotes(n);
        const ok = loanVoteCarried(n, present.length);
        ctx.speakT(Object.fromEntries(LANGS.map((l) => [l, ui('voteYes', l) + ': ' + n + '. ' + (ok ? pickText(strT('sayGive'), l) : ui('voteShort', l))])) as Texts);
        return;
      }
      // "12 months" or "make it 6000" before the decision changes that field; another member's name does not
      const other = parseLoanSentence(a, allNames).name;
      const nh = other && other !== wm?.name ? notHere(other, a) : null;
      if (nh) { sayAway(nh); return; }
      const edit = !(pend && hasCmd(a, 'yes')) && (!other || other === wm?.name) ? loanEdit(wm ? withoutName(a, wm.name) : a) : null;
      if (edit) {
        const amt = edit.amount ?? amount ?? 0, mo = edit.months ?? months ?? 0;
        setAmount(amt); setMonths(mo); if (edit.purpose) setPurpose(edit.purpose); setPend(null);
        const line = strT('loanChanged', { amt: inr(amt), months: mo });
        setChanged(line); ctx.speakT(quorum ? join(line, warnsFor(amt)) : line);
        return;
      }
      const om = other && other !== wm?.name ? present.find((m) => m.name === other) : undefined;
      if (om) { setSw({ id: om.id, name: om.name, text: a }); ctx.speakT(strT('loanSwitch', { name: om.name })); return; }
      // a refusal is checked before a give: "don't give" must never save a loan
      if (hasCmd(a, 'refuse')) ask('refused', 'voice', alts, a);
      else if (hasCmd(a, 'nextmonth')) ask('next_month', 'voice', alts, a);
      else if (hasCmd(a, 'given')) ask('given', 'voice', alts, a);
      else if (pend && saysNo(a)) { setPend(null); ctx.speakT(say.again()); }
      else if (pend && hasCmd(a, 'yes')) commit();
      // "sare" alone does not give a loan: say the word that does
      else if (!pend && hasCmd(a, 'yes')) { setErr(str('sayGive', lang)); ctx.speakT(strT('sayGive')); }
      else { setErr(say.again()[lang]); setRetry(true); miss(prior); }
    }
  };
  onResRef.current = onResult;
  // opened from a turn or Home with the request already said: it fills this screen as if said here
  useEffect(() => {
    const f = ctx.loanFrom, x = f?.text;
    // asked by the member on screen: she is the borrower, and what she said fills amount, purpose and months
    // another member named in the words takes the request, even when it was said on someone else's turn
    const named = x ? group.members.find((m) => m.name === parseLoanSentence(x, allNames).name) : undefined;
    if (f?.who && present.some((m) => m.id === f.who) && (!named || named.id === f.who)) {
      const r = parseLoanRequest(x ?? '');
      setWho(f.who);
      if (r.amount && r.amount > 0) { setAmount(r.amount); setPurpose(r.purpose); if (r.months && r.months >= 1) setMonths(r.months); }
      if (!canGiveLoan(ctx.members[f.who])) return;
      ctx.speakT(!r.amount ? strT('loanHowMuch') : !(r.months && r.months >= 1) ? say.askMonths() : strT('sayGive'));
      return;
    }
    if (x) onResRef.current([x]); else if (f) ctx.speakT(say.loanWho());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const confirmText = (decision: string) => {
    const name = group.members.find((m) => m.id === who)?.name ?? '';
    const f = (l: Lang) => str('loanConfirm', l, { name, amt: inr(amount ?? 0), months: months ?? 0, rate: fmtPct(rate ?? group.rate), dec: (isFlat(group) ? gs('flatTag', l) + ', ' : '') + decisionName(decision, l) });
    return { te: f('te'), hi: f('hi'), en: f('en') };
  };
  // read member, amount, months and decision back; nothing is saved until the secretary confirms
  const ask = (decision: string, mode: 'voice' | 'keypad', alts: string[], text: string) => {
    if (busy) return;
    if (!loanOk(amount ?? 0, months ?? 0)) { badLoan(); return; }
    if (decision === 'given' && !canGiveLoan(ctx.members[who!])) { setErr(blockText()[lang]); ctx.speakT(blockText()); return; }
    // the no-quorum note is already on screen; the phone says it again
    if (decision === 'given' && !quorum) { setPend(null); ctx.speakT(noQuorum()); return; }
    if (decision === 'given' && voteShort) { setPend(null); setErr(ui('voteShort', lang)); ctx.speakT(shortVote()); return; }
    if (decision === 'given' && needOk) { setPend(null); setErr(leaderLine(lang)); ctx.speakT(leaderSay()); return; }
    setPend({ decision, alts, text, mode }); saveOnce.reset(); warned.current = false;
    ctx.speakT(decision === 'given' ? join(confirmText(decision), warn) : confirmText(decision));
  };
  const commit = async () => {
    if (!pend || saving.current) return;
    if (pend.decision === 'given' && blocked) { setPend(null); ctx.speakT(blockText()); return; }
    if (pend.decision === 'given' && !quorum) { setPend(null); ctx.speakT(noQuorum()); return; }
    if (pend.decision === 'given' && voteShort) { setPend(null); ctx.speakT(shortVote()); return; }
    if (pend.decision === 'given' && needOk) { setPend(null); ctx.speakT(leaderSay()); return; }
    if (!saveOnce.take()) return;
    saving.current = true; ctx.stopMic();
    setBusy(true);
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'loan', member: who, values: { amount, purpose, months, decision: pend.decision, instalment: instalmentFor(amount ?? 0, months ?? 1), rate: rate ?? group.rate, quorum: { pct: group.quorum ?? Math.round(20000 / 3) / 100, present: present.length, of: groupSize }, ...(leaderLoan ? { approvedBy: okBy } : {}), ...(objections ? { objections } : {}) },
        alternatives: pend.alts, chosenText: pend.text, mode: pend.mode, corrects: null });
      const given = pend.decision === 'given';
      reset();
      buzz();
      // a loan asked in the middle of the turns: back to the member whose turn was open
      // a loan opened in the middle of the turns returns at once; the teach-back runs on the loan step
      if (ctx.loanFrom) ctx.loanBack();
      else if (given) {
        const tb = teachStart({ amount: amount ?? 0, months: months ?? 1, instalment: instalmentFor(amount ?? 0, months ?? 1) });
        setTeach({ state: tb.state, line: tb.say }); ctx.speakT(tb.say);
      }
    } catch { saveOnce.reset(); } // The save-failed banner explains; keep the request ready for a retry.
    finally { saving.current = false; setBusy(false); }
  };
  const step: SampleStep = stage === 'who' || stage === 'blocked' ? 'loan-who' : stage === 'ask' ? 'loan-ask' : stage === 'months' ? 'loan-months' : pend ? 'loan-confirm' : 'loan-decide';
  const steerHint = stage === 'ask' || stage === 'months' ? <span className="dwarn" role="alert"><Icon name="keyboard" size={16} /> {str('useKeypad', lang)}</span>
    : <span className="dwarn" role="alert">{str('tapAnswer', lang)}</span>;
  const hint = teach?.state.status === 'asking' ? <span>{ui('teachTitle', lang)}</span> : sw || (away?.kind === 'absent' && !owesToo(away)) ? <span>"{t('yes', lang)}" / "{t('no', lang)}"</span> : steer && stage !== 'who' && stage !== 'blocked' ? steerHint : retry ? <span className="dwarn" role="alert"><Icon name="alert" size={16} /> {str('tryAgain', lang)}</span> : stage === 'ask' ? quoted('loanAsk', lang) : stage === 'months' ? quoted('months', lang) : stage === 'decide' ? quoted('give', lang) : quoted('loanWho', lang);
  return (
    <section className="screen two">
      <div className="pane">
        <h1>{t('loanReq', lang)}</h1>
        {stage === 'who' && (
          <>
            <div className="muted big">{t('loanPrompt', lang)}</div>
            {present.length === 0 && <Empty icon="users" text={str('emptyPresent', lang)} />}
            {meeting!.loans.length > 0 && (() => { const l = meeting!.loans[meeting!.loans.length - 1];
              // the list of today's loans is a side panel that phones hide, so the last one decided shows here too
              return <div className="mlist lastloan" role="status"><div className="mrow done"><b>{l.values.decision === 'given' ? <Icon name="check" size={16} /> : l.values.decision === 'refused' ? <Icon name="x" size={16} /> : <Icon name="calendar" size={16} />}</b>
                <span>{group.members.find((m) => m.id === l.member)?.name}</span>
                <small>₹{inr(Number(l.values.amount))} · {purposeName(String(l.values.purpose), lang)} · {decisionName(String(l.values.decision), lang)}</small></div></div>; })()}
            <div className="namegrid" ref={gridRef}>{(close.length ? present.filter((m) => close.includes(m.name)) : present).map((m) => <button key={m.id} className="pill"
              onClick={() => choose(m.id)}>{m.name}</button>)}</div>
          </>
        )}
        {wm && <div className="who"><div className="bigname">{wm.name}</div></div>}
        {learnt && <div className="note learnt" role="status">{learnt}</div>}
        {away && <div ref={awayRef} className="note warn away" role="alert"><Icon name="alert" size={16} /> {pickText(awayLine(away), lang)}
          {away.kind === 'absent' && !owesToo(away) && <button className="mini" onClick={() => void markHere(away, 'keypad')}><Icon name="check" size={16} /> {ev('markHere', lang)}</button>}</div>}
        {blocked && <div className="note warn" role="alert"><Icon name="alert" size={16} /> {blockText()[lang]}</div>}
        {stage === 'decide' && !quorum && <div className="note warn" role="alert"><Icon name="users" size={16} /> {noQuorum()[lang]}</div>}
        {quorum && warn && <div className="note warn" role="status"><Icon name="alert" size={16} /> {warn[lang]}</div>}
        {((who && !blocked) || (!who && amount != null)) && (
          <div className="grid2">
            <div className="card"><div className="lbl">{t('amount', lang)}</div><div className="num">{amount == null ? '-' : '₹' + inr(amount)}</div></div>
            <div className="card"><div className="lbl">{t('purpose', lang)}</div><div className="num sm">{purpose ? purposeName(purpose, lang) : '-'}</div></div>
            <div className="card"><div className="lbl">{t('months', lang)}</div><div className="num">{months ?? '-'}</div></div>
            <div className="card"><div className="lbl">{t('instalment', lang)}</div><div className="num">{amount && months ? '₹' + inr(instalmentFor(amount, months)) : '-'}</div></div>
            <div className="card"><div className="lbl">% {t('rate', lang)}</div><div className="num">{fmtPct(rate ?? group.rate)}%</div>{isFlat(group) && <div className="muted">{gs('flatTag', lang)}</div>}</div>
          </div>
        )}
        {stage === 'months' && <div className="readback" aria-live="polite">{say.askMonths()[lang]}</div>}
        {/* the words themselves show once, in the bottom panel; here only the way to fix them */}
        {heardText && (stage === 'ask' || stage === 'months') && <button className="heard" onClick={() => setFix(true)}><Icon name="edit" /> <span>{str('tapFix', lang)}</span></button>}
        {(ctx.mode === 'keypad' || fix) && (stage === 'ask' || stage === 'months') && (
          <div className="kpwrap" ref={kpRef}>
            {stage === 'ask' && <div className="row wrap">{[...new Set(Object.values(PURPOSES))].map((x) => <button key={x} className={'pill' + (purpose === x ? ' on' : '')}
              onClick={() => setPurpose(x)}>{purposeName(x, lang)}</button>)}</div>}
            <div className="lbl">{t(stage === 'ask' ? 'amount' : 'months', lang)}</div>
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
        {pick.length > 0 && (
          <div role="group" aria-label={str('whichOne', lang)}>
            <div className="readback">{str('whichOne', lang)}</div>
            <div className="choice">{pick.map((x) => <button key={x} className="pill" onClick={() => onResult([x])}>{x}</button>)}</div>
          </div>
        )}
        {changed && <div ref={changedRef} className="readback" role="status">{changed[lang]}</div>}
        {sw && (
          <div ref={swRef} role="group" aria-label={str('loanSwitch', lang, { name: sw.name })}>
            <div className="readback">{str('loanSwitch', lang, { name: sw.name })}</div>
            <div className="choice">
              <button className="pill" onClick={() => { setSw(null); switchTo(sw.id, sw.text); }}><Icon name="check" /> {t('yes', lang)}</button>
              <button className="pill" onClick={() => { setSw(null); keep(); }}><Icon name="x" size={16} /> {t('no', lang)}</button>
            </div>
          </div>
        )}
        {pend && <div ref={pendRef} className="readback" role="status">{pickText(confirmText(pend.decision), lang)}</div>}
        {pend?.decision === 'given' && who && (() => { const l = loanLeftGive(ctx.members[who], amount ?? 0, months ?? 0);
          return <div className="loanleft" role="status">{str('loanLeft', lang, { from: inr(l.from), to: inr(l.to) })}</div>; })()}
        {stage === 'decide' && quorum && otherQ && (
          <div className="card guard" role="group" aria-label={ui('otherTitle', lang)}>
            <div className="lbl">{ui('otherTitle', lang)}</div>
            <p>{pickText(otherQ, lang)}</p>
            <div className="row wrap">
              <button type="button" className={'pill' + (otherPay === 0 ? ' on' : '')} aria-pressed={otherPay === 0} onClick={() => setOtherPay(0)}>{ui('otherNone', lang)}</button>
              <label className="xfield"><span>{ui('otherMonthly', lang)} (₹)</span>
                <input inputMode="numeric" className="field" value={otherPay ? String(otherPay) : ''} onChange={(e) => setOtherPay(Number(e.target.value.replace(/\D/g, '')) || (e.target.value ? 0 : null))} /></label>
            </div>
            {heavy && <div className="note warn" role="status"><Icon name="alert" size={16} /> {pickText(heavy, lang)}</div>}
          </div>
        )}
        {stage === 'decide' && quorum && (
          <div className="card vote" role="group" aria-label={ui('voteYes', lang)}>
            <p className="repay" role="status"><b>{repayLine(lang)}</b></p>
            <div className="objectrow">
              <span>{ui('objectAsk', lang)}</span>
              <button type="button" className="mini" onClick={object}>{ui('objectBtn', lang)}{objections > 0 ? ` (${objections})` : ''}</button>
              <i key={who + ':' + amount + ':' + months} className="undobar" aria-hidden="true" style={{ animationDuration: OBJECT_MS + 'ms' }} />
            </div>
            <p>{pickText(fs.voteNeed(present.length, need), lang)}</p>
            <div className="row">
              <span className="lbl">{ui('voteYes', lang)}</span>
              <button type="button" className="mini" aria-label="-1" onClick={() => setVotes(Math.max(0, (votes ?? need) - 1))}>−</button>
              <b className="num sm" aria-live="polite">{votes ?? '-'}</b>
              <button type="button" className="mini" aria-label="+1" onClick={() => setVotes(Math.min(present.length, (votes ?? need - 1) + 1))}>+</button>
            </div>
            {voteShort && <div className="note warn" role="alert">{ui('voteShort', lang)}</div>}
          </div>
        )}
        {stage === 'decide' && leaderLoan && (
          <div className={'card guard' + (needOk ? ' need' : '')} role="group" aria-label={ui('leadersLbl', lang)} data-leaderloan>
            <p>{needOk ? leaderLine(lang) : ui('leaderOk', lang, { names: okBy.map(nameOfId).join(', ') })}</p>
            <div className="row wrap">{okFrom.map((m) => {
              const on = okBy.includes(m.id);
              return <button key={m.id} type="button" className={'pill' + (on ? ' on' : '')} aria-pressed={on} disabled={!on && !needOk}
                onClick={() => setOkBy(on ? okBy.filter((x) => x !== m.id) : [...okBy, m.id])}>{on && <Icon name="check" size={14} />} {m.name}</button>;
            })}</div>
          </div>
        )}
        {stage === 'decide' && (
          <div className="row decide">
            <button className={'yes' + (pend?.decision === 'given' ? ' on' : '')} disabled={busy} onClick={() => ask('given', 'keypad', [], '')}><Icon name="check" /> {t('given', lang)}</button>
            <button className={'secondary' + (pend?.decision === 'next_month' ? ' on' : '')} disabled={busy} onClick={() => ask('next_month', 'keypad', [], '')}><Icon name="calendar" /> {t('nextMonth', lang)}</button>
            <button className={'no' + (pend?.decision === 'refused' ? ' on' : '')} disabled={busy} onClick={() => ask('refused', 'keypad', [], '')}><Icon name="x" /> {t('refuse', lang)}</button>
          </div>
        )}
        {teach && (
          <div className={'card teach' + (teach.state.status === 'done' ? ' ok' : '')} role="status" aria-live="polite">
            <div className="lbl">{ui('teachTitle', lang)}</div>
            <p>{pickText(teach.line, lang)}</p>
            {teach.state.status === 'asking' && <button type="button" className="mini" onClick={() => setTeach(null)}>{ui('teachSkip', lang)}</button>}
          </div>
        )}
        <StopSpeak lang={lang} />
      </div>
      <aside className="side">
        <div className="sidehead"><span>{str('loansToday', lang)}</span></div>
        {meeting!.loans.length === 0 ? <div className="muted">{str('noLoans', lang)}</div> : <div className="mlist">{meeting!.loans.map((l) => (
          <div key={l.id} className="mrow done"><b>{l.values.decision === 'given' ? <Icon name="check" size={16} /> : l.values.decision === 'refused' ? <Icon name="x" size={16} /> : <Icon name="calendar" size={16} />}</b>
            <span>{group.members.find((m) => m.id === l.member)?.name}</span>
            <small>₹{inr(Number(l.values.amount))} · {purposeName(String(l.values.purpose), lang)} · {decisionName(String(l.values.decision), lang)}</small></div>
        ))}</div>}
      </aside>
      <Dock ctx={ctx} two phase={pend ? 'confirm' : undefined} onTalk={() => { setRetry(false); ctx.listen(onResult, () => { if (stage !== 'who' && stage !== 'blocked') miss(); }); }} hint={hint}
        examples={examples(lang, step, undefined, present.filter((m) => !meeting!.loans.some((l) => l.member === m.id)).map((m) => m.name))}>
        {pend && <>
          <button className="secondary" disabled={busy} onClick={() => setPend(null)}><Icon name="edit" /> {str('changeIt', lang)}</button>
          <button className="yes primary" disabled={busy} onClick={commit}><Icon name="check" /> {str('confirmSave', lang)}</button>
        </>}
        {!pend && who && <button className="secondary" onClick={reset}><Icon name="undo" /> {str('chooseOther', lang)}</button>}
        {!pend && !who && (ctx.loanFrom ? <button className="primary" onClick={() => leave()}><Icon name="undo" /> {t(ctx.loanFrom.from === 'turn' ? 'backToTurns' : 'home', lang)}</button>
          : <button className="primary" onClick={() => leave()}><Icon name="lock" /> {t('close', lang)}</button>)}
      </Dock>
    </section>
  );
}
