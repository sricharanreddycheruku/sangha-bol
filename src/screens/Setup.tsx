import { useEffect, useRef, useState } from 'react';
import type { Group, Lang } from '../ledger';
import { chooseAlternative, hasCmd, parseNumber } from '../parser';
import { speak } from '../speech';
import { t, quoted, inr } from '../i18n';
import { sampleGroup } from '../sample';
import type { Ctx } from '../app/ctx';
import { fmtPct, setupOk, moneyText, splitNames, setupFields, rateAnswer } from '../app/setup';
import { Dock, LangByEar, showAboveDock } from '../app/ui';
import { Icon } from '../app/icons';
import { rt } from '../reports/strings';
import { str } from './strings';
import { GroupExtras, cleanExtras, type Extras } from '../features/GroupExtras';
import { QuorumPick } from './QuorumPick';
import { InterestPick } from './InterestPick';

export default function Setup(p: { lang: Lang; dock: Pick<Ctx, 'listening' | 'talkRef' | 'interim' | 'mode' | 'stopMic' | 'runSim'>; listen: Ctx['listen']; canCancel: boolean; onCancel(): void; onDone(g: Group): void; replacing?: boolean }) {
  const [lang, setLang] = useState<Lang>(p.lang);
  const [name, setName] = useState('');
  const [members, setMembers] = useState<Group['members']>([]);
  const [memInput, setMemInput] = useState('');
  const [heard, setHeard] = useState<string[]>([]);
  const [savings, setSavings] = useState(100);
  const [rate, setRate] = useState(0.01);
  const [rateInput, setRateInput] = useState(fmtPct(0.01));
  // the group's own loan quorum, percent of members; unset keeps two thirds
  const [quorum, setQuorum] = useState<number | undefined>(undefined);
  const [interest, setInterest] = useState<Group['interest']>(undefined);
  const [confirm, setConfirm] = useState(false);
  const [extras, setExtras] = useState<Extras>({ phones: {}, bankDue: null });
  const [bad, setBad] = useState(false);
  const [target, setTarget] = useState<'name' | 'savings' | 'rate'>('name');
  const memRef = useRef<HTMLInputElement>(null);
  const warnRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const setRateVal = (r: number) => { setRate(r); setRateInput(fmtPct(r)); };
  useEffect(() => {
    if (confirm || bad) {
      showAboveDock(warnRef.current);
      warnRef.current?.focus({ preventScroll: true });
    }
  }, [confirm, bad]);

  const addMembers = (names: string[]) => {
    if (!names.length) return;
    setMembers((m) => {
      const base = m.reduce((mx, x) => Math.max(mx, Number(x.id.slice(1)) || 0), 0);
      return [...m, ...names.map((n, i) => ({
        id: 'm' + (base + i + 1), name: n, code: 'M' + String(base + i + 1).padStart(2, '0'),
        openingSavings: 0, openingLoan: 0, instalment: 0,
      }))];
    });
    setHeard([]);
  };
  const addTypedMembers = () => {
    const parsed = splitNames(memInput);
    const names = parsed.length ? parsed : memInput.split(',').map((x) => x.trim()).filter(Boolean);
    if (!names.length) return;
    addMembers(names);
    setMemInput('');
    memRef.current?.focus();
  };
  // each answer goes to the field whose mic was tapped (tg), not to whatever field is selected when the answer arrives
  const onResult = (tg: typeof target, alts: string[]) => {
    const best = chooseAlternative(alts, {}).text;
    const f = setupFields(best);
    // one sentence can set both: "savings 100 interest 1 percent"
    if (f.savings !== undefined || f.rate !== undefined) {
      if (f.savings !== undefined) setSavings(f.savings);
      if (f.rate !== undefined) setRateVal(f.rate);
      setTarget('name'); return;
    }
    if (tg === 'savings') { const n = parseNumber(best); if (n) setSavings(n); setTarget('name'); return; }
    if (tg === 'rate') { const r = rateAnswer(best); if (r) setRateVal(r); setTarget('name'); return; }
    if (hasCmd(alts[0] ?? '', 'yes') && heard.length) { addMembers(heard); return; }
    const a = alts[0] ?? '';
    const names = splitNames(a);
    setHeard(names);
    if (names.length) speak({ te: names.join(', '), hi: names.join(', '), en: names.join(', ') }, lang);
  };
  const talk = (tg: typeof target) => { setTarget(tg); p.listen((a) => onResult(tg, a)); };
  const upd = (i: number, k: 'openingSavings' | 'openingLoan' | 'instalment', v: string) =>
    setMembers((m) => m.map((x, j) => (j === i ? { ...x, [k]: moneyText(v) } : x)));

  const ready = !!name.trim() && members.length > 0;
  return (
    <section className="screen two">
      <div className="pane">
        {p.canCancel && <button className="back" aria-label={t('cancel', lang)} onClick={p.onCancel}><Icon name="back" size={18} /> {t('cancel', lang)}</button>}
        <h1>{t('newGroup', lang)}</h1>
        <LangByEar lang={lang} onPick={setLang} />
        <label htmlFor="gname">{t('groupName', lang)}</label>
        <input id="gname" className="field" aria-label={t('groupName', lang)} value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="madd">{t('members', lang)} ({members.length})</label>
        <p className="muted big">{str('setupSay', lang)}</p>
        <form className="setupadd" onSubmit={(e) => { e.preventDefault(); addTypedMembers(); }}>
          <input ref={memRef} id="madd" className="field" aria-label={t('addName', lang)} placeholder={rt('addMemberPh', lang)} value={memInput} onChange={(e) => setMemInput(e.target.value)} />
          <button type="submit" className="mini" aria-label={rt('addMemberBtn', lang)}>+ {rt('addMemberBtn', lang)}</button>
        </form>
        {heard.length > 0 && <div className="heardname">"{heard.join(', ')}" <button className="pill on" onClick={() => addMembers(heard)}><Icon name="check" size={16} /> {heard.length > 1 ? str('addAll', lang, { n: heard.length }) : t('yes', lang)}</button></div>}
        <div className="grid2">
          <div className="card">
            <label className="lbl setuplbl" htmlFor="savnum"><span>{t('savings', lang)}</span><b className="setupcur">₹{inr(savings)}</b></label>
            <div className="setupval">
              <span className="num">₹</span>
              <input id="savnum" type="number" min={0} step={10} inputMode="numeric" className="setupnum" aria-label={t('savings', lang)}
                value={savings || ''} onChange={(e) => setSavings(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
            </div>
            <div className="presetchips" role="group" aria-label={t('savings', lang)}>
              {[50, 100, 200].map((v) => (
                <button key={v} type="button" className={'mini' + (savings === v ? ' on' : '')} aria-pressed={savings === v} onClick={() => setSavings(v)}>₹{v}</button>
              ))}
            </div>
            <button type="button" className="mini"
              onClick={() => talk('savings')}><span className="sr-only">{t('talk', lang)}: {t('savings', lang)}, </span>{quoted('savingsAmt', lang)}</button>
          </div>
          <div className="card">
            <label className="lbl setuplbl" htmlFor="ratenum"><span>% {t('rate', lang)}</span><b className="setupcur">{fmtPct(rate)}%</b></label>
            <div className="setupval">
              <input id="ratenum" type="number" min={0} max={20} step="any" inputMode="decimal" className="setupnum" aria-label={t('rate', lang)}
                value={rateInput} onChange={(e) => {
                  const s = e.target.value;
                  setRateInput(s);
                  const n = parseFloat(s);
                  if (Number.isFinite(n) && n >= 0) setRate(Math.round(n * 100) / 10000);
                }} />
              <span className="num">%</span>
            </div>
            <div className="presetchips" role="group" aria-label={t('rate', lang)}>
              {[[0.01, '1%'], [0.02, '2%']].map(([rv, lbl]) => (
                <button key={lbl} type="button" className={'mini' + (Math.abs(rate - Number(rv)) < 0.001 ? ' on' : '')} aria-pressed={Math.abs(rate - Number(rv)) < 0.001} onClick={() => setRateVal(Number(rv))}>{lbl}</button>
              ))}
            </div>
            <button type="button" className="mini"
              onClick={() => talk('rate')}><span className="sr-only">{t('talk', lang)}: {t('rate', lang)}, </span>{quoted('rate', lang)}</button>
          </div>
        </div>
        <InterestPick value={interest} onChange={setInterest} lang={lang} />
        <QuorumPick value={quorum} onChange={setQuorum} lang={lang} />
        <p className="muted">{str('setupMore', lang)}</p>
        {bad && <div ref={warnRef} tabIndex={-1} className="note bad" role="alert">{str('setupBad', lang)}</div>}
        {confirm && <div ref={warnRef} tabIndex={-1} className="note warn" role="alert">{str('replaceWarn', lang)}</div>}
        <button className="secondary" onClick={() => { if (p.replacing && !confirm) { setConfirm(true); return; } p.onDone({ ...sampleGroup(), lang }); }}>{confirm ? str('replaceYes', lang) + ': ' : ''}{t('sample', lang)}</button>
      </div>
      {members.length > 0 && (() => {
        const totSav = members.reduce((a, x) => a + x.openingSavings, 0);
        const totLoan = members.reduce((a, x) => a + x.openingLoan, 0);
        return (
      <aside className="side always">
          <div className="muted">{rt('openBalHint', lang)}</div>
          <div className="vstat" role="status">{members.length} · {t('savings', lang)} ₹{inr(totSav)} · {t('loanLeft', lang)} ₹{inr(totLoan)}</div>
          <div ref={listRef} className="setupmems">{members.map((m, i) => (
            <div key={m.id} className="setupmem">
              <div className="smhead">
                <b>{m.name}</b>
                <button type="button" className="mini" aria-label={`${rt('removeMember', lang)} ${m.name}`} onClick={() => {
                  const next = members.filter((y) => y.id !== m.id);
                  setMembers(next);
                  requestAnimationFrame(() => {
                    const btns = listRef.current?.querySelectorAll<HTMLButtonElement>('.smhead .mini');
                    (btns && btns.length > 0 ? btns[Math.min(i, btns.length - 1)] : memRef.current)?.focus();
                  });
                }}><Icon name="x" size={18} /></button>
              </div>
              <div className="smcols">
                <label><span>{t('savings', lang)}</span><input inputMode="numeric" aria-label={`${m.name} ${t('savings', lang)}`} value={m.openingSavings || ''} onChange={(e) => upd(i, 'openingSavings', e.target.value)} /></label>
                <label><span>{t('loanLeft', lang)}</span><input inputMode="numeric" aria-label={`${m.name} ${t('loanLeft', lang)}`} value={m.openingLoan || ''} onChange={(e) => upd(i, 'openingLoan', e.target.value)} /></label>
                <label><span>{t('instalment', lang)}</span><input inputMode="numeric" aria-label={`${m.name} ${t('instalment', lang)}`} value={m.instalment || ''} onChange={(e) => upd(i, 'instalment', e.target.value)} /></label>
              </div>
            </div>
          ))}</div>
          <GroupExtras members={members} value={extras} onChange={setExtras} lang={lang} />
      </aside>
        );
      })()}
      <Dock ctx={{ ...p.dock, lang }} two onTalk={() => talk('name')} hint={ready ? undefined : str('setupNeed', lang)}>
        <button className="primary yes" disabled={!ready} aria-label={confirm ? str('replaceYes', lang) : t('done', lang)} onClick={() => {
          const g: Group = { name: name.trim(), lang, savingsAmount: savings, rate, absenceFine: 0, members, ...cleanExtras(extras), ...(quorum !== undefined ? { quorum } : {}), ...(interest ? { interest } : {}) };
          if (!setupOk(g)) { setBad(true); return; }
          setBad(false);
          if (p.replacing && !confirm) { setConfirm(true); return; }
          p.onDone(g);
        }}>{confirm ? str('replaceYes', lang) : <><Icon name="check" /> {t('done', lang)}</>}</button>
      </Dock>
    </section>
  );
}
