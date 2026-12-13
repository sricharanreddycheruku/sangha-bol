import { useEffect, useMemo, useState } from 'react';
import type { Ctx } from '../app/ctx';
import { Icon } from '../app/icons';
import { aloud } from '../app/prefs';
import { askLoanCheck, LOAN_AMOUNTS, LOAN_MONTHS, memberStats, newMonthly, phoneCheck, type LoanCheck, type Sign } from '../features/memberStats';
import { mw, type MemberWord } from '../features/memberWords';
import { gs } from '../features/groupStrings';
import { inr, t } from '../i18n';
import { LANGS } from '../lang';
import { activeMembers, type Lang } from '../ledger';
import type { Texts } from '../lang';
import { rt } from '../reports/strings';
import { str } from './strings';

const signWord = (s: Sign): MemberWord => (s === 'ontime' ? 'onTimeWhy' : s);

/** The members of the selected group; a name that is said, typed or tapped opens her figures and the loan check. */
export default function MembersBox({ ctx, pick, setPick, amount, setAmount, readRef }: {
  ctx: Ctx; pick: string | null; setPick(id: string | null): void; amount: number; setAmount(n: number): void;
  readRef: { current: (() => void) | null };
}) {
  const { group, lang, log, members } = ctx;
  const list = activeMembers(group, members);
  const s = useMemo(() => (pick ? memberStats(group, log, pick) : null), [group, log, pick]);
  const phone = useMemo(() => (s ? phoneCheck(group, s, amount) : null), [group, s, amount]);
  const [online, setOnline] = useState<LoanCheck | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setOnline(null); setBusy(false);
    if (!s) return;
    let live = true;
    setBusy(true);
    void askLoanCheck(group, s, amount).then((x) => { if (live) { setOnline(x); setBusy(false); } });
    return () => { live = false; };
  }, [group, s, amount]);
  useEffect(() => { if (pick) document.querySelector('.mem')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [pick]);

  const check = online ?? phone;
  const read = () => {
    if (!s || !check) return;
    const line = (l: Lang) => `${s.name}. ${gs('savings', l)} ${inr(s.saved)}. ${mw('taken', l)} ${inr(s.taken)}. ${t('loanLeft', l)} ${inr(s.owed)}. ₹${inr(amount)}: ${mw(check.level, l)}. ${check.why.map((w) => mw(signWord(w), l)).join('. ')}.`;
    ctx.speakT(aloud(Object.fromEntries(LANGS.map((l) => [l, line(l)])) as Texts));
  };
  readRef.current = s ? read : null;

  if (!s || !check) return <section className="mem" aria-label={gs('members', lang)}>
    <div className="mem-head"><Icon name="users" size={22} /><h2>{gs('members', lang)} · {list.length}</h2><span>{mw('hint', lang)}</span></div>
    <ul className="mem-list">
      {list.map((m) => <li key={m.id}><button onClick={() => setPick(m.id)}>{m.name}</button></li>)}
    </ul>
  </section>;

  const tiles: [string, string][] = [
    [gs('savings', lang), '₹' + inr(s.saved)], [`${mw('taken', lang)} (${s.loans})`, '₹' + inr(s.taken)], [t('loanLeft', lang), '₹' + inr(s.owed)],
    [mw('repaid', lang), '₹' + inr(s.repaid)], [mw('interest', lang), '₹' + inr(s.interest)], [mw('fines', lang), '₹' + inr(s.fines)],
    [mw('came', lang), s.meetings ? `${s.present}/${s.meetings}` : '-'], [mw('ontime', lang), s.dues ? `${s.dues - s.lates}/${s.dues}` : '-'], [mw('run', lang), s.dues ? String(s.lateRun) : '-'],
    [mw('usual', lang), s.usual ? '₹' + inr(s.usual) : '-'], [rt('dueNext', lang), '₹' + inr(s.nextDue)],
  ];
  return <section className="mem" aria-label={s.name}>
    <div className="mem-head">
      <button className="mem-back" aria-label={str('back', lang)} onClick={() => setPick(null)}><Icon name="back" size={20} /></button>
      <h2>{s.name}</h2>
      <button className="mem-read" onClick={read}><Icon name="speaker" size={18} /> {mw('read', lang)}</button>
    </div>
    <dl className="mem-tiles">{tiles.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <div className={'mem-loan is-' + check.level}>
      <p className="mem-ask">{mw('ask', lang)}</p>
      <div className="mem-amts" role="group">
        {[...new Set([...LOAN_AMOUNTS, amount])].sort((a, b) => a - b).map((n) => <button key={n} className={n === amount ? 'on' : ''} aria-pressed={n === amount} onClick={() => setAmount(n)}>₹{inr(n)}</button>)}
      </div>
      <p className="mem-level" role="status">{mw(check.level, lang)}{busy && <i aria-hidden="true"> …</i>}</p>
      <ul>{check.why.map((w) => <li key={w}>{mw(signWord(w), lang)}</li>)}</ul>
      <p className="mem-note">₹{inr(newMonthly(group, s, amount))} × {LOAN_MONTHS} · {mw(check.ai ? 'byAi' : 'byPhone', lang)}</p>
    </div>
  </section>;
}
