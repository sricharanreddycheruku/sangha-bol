import { useState } from 'react';
import type { Group, Lang } from '../ledger';
import { hasCmd, parseNumber, parseRate } from '../parser';
import { speak } from '../speech';
import { t, inr, quoted } from '../i18n';
import { sampleGroup } from '../sample';
import type { Ctx } from '../app/ctx';
import { fmtPct, setupOk, moneyText } from '../app/setup';
import { str } from './strings';

export default function Setup(p: { lang: Lang; talkRef: Ctx['talkRef']; listen: Ctx['listen']; listening: boolean; canCancel: boolean; onCancel(): void; onDone(g: Group): void; replacing?: boolean }) {
  const [lang, setLang] = useState<Lang>(p.lang);
  const [name, setName] = useState('');
  const [members, setMembers] = useState<Group['members']>([]);
  const [heard, setHeard] = useState('');
  const [savings, setSavings] = useState(100);
  const [rate, setRate] = useState(0.01);
  const [confirm, setConfirm] = useState(false);
  const [bad, setBad] = useState(false);
  const [target, setTarget] = useState<'name' | 'savings' | 'rate'>('name');

  const addMember = (n: string) => {
    if (!n) return;
    setMembers((m) => [...m, { id: 'm' + (m.length + 1), name: n, code: 'M' + String(m.length + 1).padStart(2, '0'), openingSavings: 0, openingLoan: 0, instalment: 0 }]);
    setHeard('');
  };
  // each answer goes to the field whose mic was tapped (tg), not to whatever field is selected when the answer arrives
  const onResult = (tg: typeof target, alts: string[]) => {
    const a = alts[0] ?? '';
    if (tg === 'savings') { const n = parseNumber(a); if (n) setSavings(n); setTarget('name'); return; }
    if (tg === 'rate') { const r = parseRate(a); if (r) setRate(r); setTarget('name'); return; }
    if (hasCmd(a, 'yes') && heard) { addMember(heard); return; }
    setHeard(a.trim());
    speak({ te: a, hi: a, en: a }, lang);
  };
  const talk = (tg: typeof target) => { setTarget(tg); p.listen((a) => onResult(tg, a)); };
  p.talkRef.current = () => p.listen((a) => onResult(target, a));
  const upd = (i: number, k: 'openingSavings' | 'openingLoan' | 'instalment', v: string) =>
    setMembers((m) => m.map((x, j) => (j === i ? { ...x, [k]: moneyText(v) } : x)));

  return (
    <section>
      {p.canCancel && <button className="back" onClick={p.onCancel}>← {t('cancel', lang)}</button>}
      <h1>⚙ {t('newGroup', lang)}</h1>
      <label>{t('language', lang)}</label>
      <div className="row">
        {(['te', 'hi', 'en'] as Lang[]).map((l) => <button key={l} className={'pill' + (l === lang ? ' on' : '')} onClick={() => setLang(l)}>{{ te: 'తెలుగు', hi: 'हिंदी',
          en: 'English' }[l]}</button>)}
      </div>
      <label>{t('groupName', lang)}</label>
      <input className="field" aria-label={t('groupName', lang)} value={name} onChange={(e) => setName(e.target.value)} />
      <label>👥 {t('members', lang)} ({members.length})</label>
      <div className="row">
        <button className="mini" onClick={() => talk('name')}>🎤 {t('addName', lang)}</button>
      </div>
      {heard && <div className="heardname">"{heard}" <button className="pill on" onClick={() => addMember(heard)}>✓ {t('yes', lang)}</button></div>}
      {members.length > 0 && (
        <table className="mtable">
          <thead><tr><th></th><th title={t('savings', lang)}>💰</th><th title={t('loanLeft', lang)}>🏦</th><th title={str('principalCol', lang)}>📅</th></tr></thead>
          <tbody>{members.map((m, i) => (
            <tr key={m.id}><td>{m.name}</td>
              <td><input inputMode="numeric" aria-label={`${m.name} ${t('savings', lang)}`} value={m.openingSavings || ''} onChange={(e) => upd(i, 'openingSavings', e.target.value)} /></td>
              <td><input inputMode="numeric" aria-label={`${m.name} ${t('loanLeft', lang)}`} value={m.openingLoan || ''} onChange={(e) => upd(i, 'openingLoan', e.target.value)} /></td>
              <td><input inputMode="numeric" aria-label={`${m.name} ${str('principalCol', lang)}`} value={m.instalment || ''} onChange={(e) => upd(i, 'instalment', e.target.value)} /></td></tr>
          ))}</tbody>
        </table>
      )}
      <div className="grid2">
        <div className="card"><div className="lbl">💰 {t('savings', lang)}</div><div className="num">₹{inr(savings)}</div><button className="mini"
          onClick={() => talk('savings')}>🎤 {quoted('savingsAmt', lang)}</button></div>
        <div className="card"><div className="lbl">% {t('rate', lang)}</div><div className="num">{fmtPct(rate)}%</div><button className="mini"
          onClick={() => talk('rate')}>🎤 {quoted('rate', lang)}</button></div>
      </div>
      {bad && <div className="note bad" role="alert">{str('setupBad', lang)}</div>}
      {confirm && <div className="note warn" role="alert">{str('replaceWarn', lang)}</div>}
      <button className="primary" disabled={!name || !members.length} onClick={() => {
        const g: Group = { name, lang, savingsAmount: savings, rate, absenceFine: 0, members };
        if (!setupOk(g)) { setBad(true); return; }
        setBad(false);
        if (p.replacing && !confirm) { setConfirm(true); return; }
        p.onDone(g);
      }}>{confirm ? str('replaceYes', lang) : '✓ ' + t('done', lang)}</button>
      <button className="secondary" onClick={() => { if (p.replacing && !confirm) { setConfirm(true); return; } p.onDone({ ...sampleGroup(), lang }); }}>{confirm ? str('replaceYes', lang) + ': ' : ''}{t('sample', lang)}</button>
    </section>
  );
}
