import { useState } from 'react';
import type { Group, Lang } from '../ledger';
import { hasCmd, parseNumber, parseRate } from '../parser';
import { speak } from '../speech';
import { t, inr, quoted } from '../i18n';
import { sampleGroup } from '../sample';
import type { Ctx } from '../app/ctx';

export default function Setup(p: { lang: Lang; talkRef: Ctx['talkRef']; listen: Ctx['listen']; listening: boolean; canCancel: boolean; onCancel(): void; onDone(g: Group): void }) {
  const [lang, setLang] = useState<Lang>(p.lang);
  const [name, setName] = useState('');
  const [members, setMembers] = useState<Group['members']>([]);
  const [heard, setHeard] = useState('');
  const [savings, setSavings] = useState(100);
  const [rate, setRate] = useState(0.01);
  const [fine, setFine] = useState(0);
  const [target, setTarget] = useState<'name' | 'savings' | 'rate'>('name');

  const addMember = (n: string) => {
    if (!n) return;
    setMembers((m) => [...m, { id: 'm' + (m.length + 1), name: n, code: 'M' + String(m.length + 1).padStart(2, '0'), openingSavings: 0, openingLoan: 0, instalment: 0 }]);
    setHeard('');
  };
  const onResult = (alts: string[]) => {
    const a = alts[0] ?? '';
    if (target === 'savings') { const n = parseNumber(a); if (n) setSavings(n); return; }
    if (target === 'rate') { const r = parseRate(a); if (r) setRate(r); return; }
    if (hasCmd(a, 'yes') && heard) { addMember(heard); return; }
    setHeard(a.trim());
    speak({ te: a, hi: a, en: a }, lang);
  };
  const talk = (tg: typeof target) => { setTarget(tg); p.listen(onResult); };
  p.talkRef.current = () => p.listen(onResult);
  const upd = (i: number, k: 'openingSavings' | 'openingLoan' | 'instalment', v: string) =>
    setMembers((m) => m.map((x, j) => (j === i ? { ...x, [k]: Number(v) || 0 } : x)));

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
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
      <label>👥 {t('members', lang)} ({members.length})</label>
      <div className="row">
        <button className="mini" onClick={() => talk('name')}>🎤 {t('addName', lang)}</button>
      </div>
      {heard && <div className="heardname">"{heard}" <button className="pill on" onClick={() => addMember(heard)}>✓ {t('yes', lang)}</button></div>}
      {members.length > 0 && (
        <table className="mtable">
          <thead><tr><th></th><th>💰</th><th>🏦</th><th>📅</th></tr></thead>
          <tbody>{members.map((m, i) => (
            <tr key={m.id}><td>{m.name}</td>
              <td><input inputMode="numeric" value={m.openingSavings || ''} onChange={(e) => upd(i, 'openingSavings', e.target.value)} /></td>
              <td><input inputMode="numeric" value={m.openingLoan || ''} onChange={(e) => upd(i, 'openingLoan', e.target.value)} /></td>
              <td><input inputMode="numeric" value={m.instalment || ''} onChange={(e) => upd(i, 'instalment', e.target.value)} /></td></tr>
          ))}</tbody>
        </table>
      )}
      <div className="grid2">
        <div className="card"><div className="lbl">💰 {t('savings', lang)}</div><div className="num">₹{inr(savings)}</div><button className="mini"
          onClick={() => talk('savings')}>🎤 {quoted('savingsAmt', lang)}</button></div>
        <div className="card"><div className="lbl">% {t('rate', lang)}</div><div className="num">{(rate * 100).toFixed(0)}%</div><button className="mini"
          onClick={() => talk('rate')}>🎤 {quoted('rate', lang)}</button></div>
        <div className="card"><div className="lbl">⚠ {t('absenceFine', lang)}</div><input className="field" inputMode="numeric" value={fine || ''}
          onChange={(e) => setFine(Number(e.target.value) || 0)} /></div>
      </div>
      <button className="primary" disabled={!name || !members.length} onClick={() => p.onDone({ name, lang, savingsAmount: savings, rate, absenceFine: fine, members })}>✓ {t('done', lang)}</button>
      <button className="secondary" onClick={() => p.onDone({ ...sampleGroup(), lang })}>{t('sample', lang)}</button>
    </section>
  );
}
