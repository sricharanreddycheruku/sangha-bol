import { useRef, useState } from 'react';
import type { Group, Lang } from '../ledger';
import { chooseAlternative, parseNumber } from '../parser';
import { speak } from '../speech';
import { t, quoted } from '../i18n';
import { sampleGroup } from '../sample';
import type { Ctx } from '../app/ctx';
import { fmtPct, setupOk, moneyText, splitNames, setupFields, rateAnswer, typedNames } from '../app/setup';
import { Dock } from '../app/ui';
import CloudConsent from '../app/CloudConsent';
import { isExplicitApproval } from '../confirmation.mjs';
import { str } from './strings';

export default function Setup(p: { lang: Lang; dock: Pick<Ctx, 'listening' | 'talkRef' | 'interim' | 'mode' | 'stopMic' | 'runSim'>; listen: Ctx['listen']; canCancel: boolean; onCancel(): void; onDone(g: Group): void | Promise<void>; replacing?: boolean }) {
  const [lang, setLang] = useState<Lang>(p.lang);
  const [name, setName] = useState('');
  const [members, setMembers] = useState<Group['members']>([]);
  const [typed, setTyped] = useState('');
  const nextId = useRef(1);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const labels = {
    te: { names: 'పేర్లు టైప్ చేయండి (కామాతో విడదీయండి)', add: 'పేర్లు జోడించండి', remove: 'తొలగించండి', saving: 'సేవ్ అవుతోంది…' },
    hi: { names: 'नाम टाइप करें (कॉमा से अलग करें)', add: 'नाम जोड़ें', remove: 'हटाएँ', saving: 'सहेज रहे हैं…' },
    en: { names: 'Type names (separated by commas)', add: 'Add names', remove: 'Remove', saving: 'Saving…' },
  }[lang];
  const finish = async (g: Group) => {
    if (saving.current) return;
    saving.current = true; setBusy(true);
    try { await p.onDone(g); } finally { saving.current = false; setBusy(false); }
  };
  const [heard, setHeard] = useState<string[]>([]);
  const [savings, setSavings] = useState(100);
  const [rate, setRate] = useState(0.01);
  const [confirm, setConfirm] = useState(false);
  const [bad, setBad] = useState(false);
  const [target, setTarget] = useState<'name' | 'savings' | 'rate'>('name');

  const addMembers = (names: string[]) => {
    if (!names.length) return;
    const first = nextId.current; nextId.current += names.length;
    setMembers((m) => [...m, ...names.map((n, i) => ({ id: 'm' + (first + i), name: n, code: 'M' + String(first + i).padStart(2, '0'), openingSavings: 0, openingLoan: 0, instalment: 0 }))]);
    setConfirm(false);
    setHeard([]);
  };
  // each answer goes to the field whose mic was tapped (tg), not to whatever field is selected when the answer arrives
  const onResult = (tg: typeof target, alts: string[]) => {
    const best = chooseAlternative(alts, {}).text;
    const f = setupFields(best);
    // one sentence can set both: "savings 100 interest 1 percent"
    if (f.savings !== undefined || f.rate !== undefined) {
      setConfirm(false);
      if (f.savings !== undefined) setSavings(f.savings);
      if (f.rate !== undefined) setRate(f.rate);
      setTarget('name'); return;
    }
    if (tg === 'savings') { const n = parseNumber(best); if (n !== null) { setSavings(n); setConfirm(false); } setTarget('name'); return; }
    if (tg === 'rate') { const r = rateAnswer(best); if (r !== null) { setRate(r); setConfirm(false); } setTarget('name'); return; }
    if (isExplicitApproval(alts) && heard.length) { addMembers(heard); return; }
    const a = alts[0] ?? '';
    const names = splitNames(a);
    setHeard(names);
    if (names.length) speak({ te: names.join(', '), hi: names.join(', '), en: names.join(', ') }, lang);
  };
  const talk = (tg: typeof target) => { setTarget(tg); p.listen((a) => onResult(tg, a), undefined, lang); };
  const upd = (i: number, k: 'openingSavings' | 'openingLoan' | 'instalment', v: string) =>
    { setConfirm(false); setMembers((m) => m.map((x, j) => (j === i ? { ...x, [k]: moneyText(v) } : x))); };

  const ready = !!name.trim() && members.length > 0;
  return (
    <section className="screen two">
      <div className="pane">
        {p.canCancel && <button className="back" onClick={p.onCancel}>← {t('cancel', lang)}</button>}
        <h1>⚙ {t('newGroup', lang)}</h1>
        <div className="row langsw">
          {(['te', 'hi', 'en'] as Lang[]).map((l) => <button key={l} className={'pill' + (l === lang ? ' on' : '')} aria-pressed={l === lang} onClick={() => { setLang(l); p.dock.stopMic(); setConfirm(false); }}>{{ te: 'తెలుగు', hi: 'हिंदी',
            en: 'English' }[l]}</button>)}
        </div>
        <CloudConsent lang={lang} />
        <label htmlFor="gname">{t('groupName', lang)}</label>
        <input id="gname" className="field" aria-label={t('groupName', lang)} value={name} onChange={(e) => { setName(e.target.value); setConfirm(false); }} />
        <label>👥 {t('members', lang)} ({members.length})</label>
        <p className="muted big">🎤 {str('setupSay', lang)}</p>
        <form onSubmit={(e) => { e.preventDefault(); addMembers(typedNames(typed)); setTyped(''); }}>
          <label htmlFor="member-names">{labels.names}</label>
          <div className="row"><input id="member-names" className="field" value={typed} onChange={(e) => setTyped(e.target.value)} /><button className="mini" disabled={!typed.trim()}>{labels.add}</button></div>
        </form>
        {heard.length > 0 && <div className="heardname">"{heard.join(', ')}" <button className="pill on" onClick={() => addMembers(heard)}>✓ {heard.length > 1 ? str('addAll', lang, { n: heard.length }) : t('yes', lang)}</button></div>}
        <div className="grid2">
          <div className="card"><div className="lbl">💰 {t('savings', lang)}</div><input className="field" type="number" min={0} step={1} aria-label={t('savings', lang)} value={savings} onChange={(e) => { setSavings(Number(e.target.value)); setConfirm(false); }} /><button className="mini"
            onClick={() => talk('savings')}>🎤 {quoted('savingsAmt', lang)}</button></div>
          <div className="card"><div className="lbl">% {t('rate', lang)}</div><input className="field" type="number" min={0} max={99} step="0.01" aria-label={t('rate', lang) + ' (%)'} value={fmtPct(rate)} onChange={(e) => { setRate(Number(e.target.value) / 100); setConfirm(false); }} /><button className="mini"
            onClick={() => talk('rate')}>🎤 {quoted('rate', lang)}</button></div>
        </div>
        <p className="muted">{str('setupMore', lang)}</p>
        {bad && <div className="note bad" role="alert">{str('setupBad', lang)}</div>}
        {confirm && <div className="note warn" role="alert">{str('replaceWarn', lang)}</div>}
        <button className="secondary" disabled={busy} onClick={() => { if (p.replacing && !confirm) { setConfirm(true); return; } void finish({ ...sampleGroup(), lang }); }}>{confirm ? str('replaceYes', lang) + ': ' : ''}{t('sample', lang)}</button>
      </div>
      {members.length > 0 && (
      <aside className="side always">
          <table className="mtable">
            <thead><tr><th></th><th title={t('savings', lang)}>💰</th><th title={t('loanLeft', lang)}>🏦</th><th title={str('principalCol', lang)}>📅</th></tr></thead>
            <tbody>{members.map((m, i) => (
              <tr key={m.id}><td>{m.name} <button className="mini" aria-label={labels.remove + ' ' + m.name} onClick={() => { setMembers((old) => old.filter((x) => x.id !== m.id)); setConfirm(false); }}>×</button></td>
                <td><input inputMode="numeric" aria-label={`${m.name} ${t('savings', lang)}`} value={m.openingSavings || ''} onChange={(e) => upd(i, 'openingSavings', e.target.value)} /></td>
                <td><input inputMode="numeric" aria-label={`${m.name} ${t('loanLeft', lang)}`} value={m.openingLoan || ''} onChange={(e) => upd(i, 'openingLoan', e.target.value)} /></td>
                <td><input inputMode="numeric" aria-label={`${m.name} ${str('principalCol', lang)}`} value={m.instalment || ''} onChange={(e) => upd(i, 'instalment', e.target.value)} /></td></tr>
            ))}</tbody>
          </table>
      </aside>
      )}
      <Dock ctx={{ ...p.dock, lang }} two onTalk={() => talk('name')} hint={ready ? undefined : str('setupNeed', lang)}>
        <button className="primary yes" disabled={!ready || busy} onClick={() => {
          const g: Group = { name: name.trim(), lang, savingsAmount: savings, rate, absenceFine: 0, members };
          if (!setupOk(g) || rate >= 1 || !Number.isSafeInteger(savings)) { setBad(true); return; }
          setBad(false);
          if (p.replacing && !confirm) { setConfirm(true); return; }
          void finish(g);
        }}>{busy ? labels.saving : confirm ? str('replaceYes', lang) : '✓ ' + t('done', lang)}</button>
      </Dock>
    </section>
  );
}
