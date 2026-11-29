import { useEffect, useMemo, useRef, useState } from 'react';
import { cashView, type Lang, type MeetingView } from '../ledger';
import type { Ctx } from '../app/ctx';
import { loadAll } from '../store';
import { useVerifiedBooks } from '../reports/use-verified-books';
import { inr } from '../i18n';
import { groupHealth } from '../reports/health';
import { loanBook } from '../reports/loans';
import { minutes, aggregateMinutes, exactWaLink, openWa, shareText } from '../reports/minutes';
import { encryptedEnvelope, decryptBackup, MAX_ENCRYPTED_BACKUP, validPassphrase, type EncryptedBackup } from '../reports/backup-crypto.mjs';
import { BackupError, parseBackup, restoreBackup } from '../reports/restore';
import { rt } from '../reports/strings';
import { str } from './strings';
import '../reports/reports.css';
import TrialCard from '../reports/TrialCard';
import EvidenceReport from '../reports/EvidenceReport';
import SettlementPreview from '../reports/SettlementPreview';

const LANGS: [Lang, string][] = [['te', 'తెలుగు'], ['hi', 'हिंदी'], ['en', 'English']];

export default function Reports({ ctx, meetings, onBack }: { ctx: Ctx; meetings: MeetingView[]; onBack(): void }) {
  const { group, log, lang } = ctx;
  const health = useMemo(() => groupHealth(group, log), [group, log]);
  const book = useMemo(() => loanBook(group, log), [group, log]);
  const {current:checkCurrent,ok:chainOk}=useVerifiedBooks(group,log);

  const [sel, setSel] = useState(meetings.filter((m) => m.locked).at(-1)?.id ?? meetings.at(-1)?.id ?? null);
  const [mlang, setMlang] = useState<Lang>(lang);
  const [note, setNote] = useState('');
  const [includeNames,setIncludeNames]=useState(false);
  const [printEvidence, setPrintEvidence] = useState<string | null>(null);
  const printRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!printEvidence) return; window.print(); setPrintEvidence(null); }, [printEvidence]);
  const M = meetings.find((m) => m.id === sel) ?? meetings.filter((m) => m.locked).at(-1) ?? meetings.at(-1);
  const text = M ? minutes(group, M, mlang, chainOk) : '';

  const outbound=M?(includeNames?text:aggregateMinutes(group,M,mlang,chainOk)):'';
  const waUrl=exactWaLink(outbound);
  useEffect(()=>{setIncludeNames(false);setNote('');},[group,log,M?.id,mlang]);
  const share=async(viaWa=false)=>{
    if(!M?.locked || !chainOk)return;
    if(viaWa && waUrl){openWa(waUrl);return;}
    const r=await shareText(`${group.name} ${M.date}`,outbound);
    setNote(r==='copied'?rt('copied',lang):'');
  };

  // restore: pick a file, check it, ask, then replace
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Awaited<ReturnType<typeof parseBackup>> | null>(null);
  const [err, setErr] = useState('');
  const [encrypted, setEncrypted] = useState<EncryptedBackup | null>(null);
  const [secret, setSecret] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const unlockBusy = useRef(false);
  const restoreState = useRef<Awaited<ReturnType<typeof loadAll>> | null>(null);
  const pickGeneration = useRef(0);
  const restoreBusy = useRef(false);
  const [restoring, setRestoring] = useState(false);
  const pick = async (f: File | undefined) => {
    const generation = ++pickGeneration.current;
    restoreState.current = null; setPending(null); setEncrypted(null); setSecret(''); setErr('');
    if (!f) return;
    if (f.size > MAX_ENCRYPTED_BACKUP) { setErr(rt('errFile', lang)); if (fileRef.current) fileRef.current.value = ''; return; }
    try {
      const before = await loadAll();
      const text = await f.text();
      const envelope = encryptedEnvelope(text);
      if (generation !== pickGeneration.current) return;
      if (envelope) { restoreState.current = before; setEncrypted(envelope); }
      else {
        const parsed = await parseBackup(text);
        if (generation !== pickGeneration.current) return;
        restoreState.current = before; setPending(parsed);
      }
    } catch (e) {
      if (generation !== pickGeneration.current) return;
      if (e instanceof BackupError && e.kind === 'tamper') setErr(`${rt('errTamper', lang)} (${rt('errAt', lang)} ${e.brokenAt + 1})`);
      else if (e instanceof BackupError && e.kind === 'group') setErr(rt('errGroup', lang));
      else setErr(rt('errFile', lang));
    }
    if (fileRef.current) fileRef.current.value = '';
  };
  const unlock = async () => {
    if (!encrypted || !restoreState.current || !validPassphrase(secret) || unlockBusy.current) return;
    const generation = pickGeneration.current, password = secret;
    setSecret(''); setErr(''); setUnlocking(true); unlockBusy.current = true;
    try {
      const parsed = await parseBackup(await decryptBackup(encrypted, password));
      if (generation !== pickGeneration.current) return;
      setPending(parsed); setEncrypted(null);
    } catch { if (generation === pickGeneration.current) setErr(rt('errUnlock', lang)); }
    finally { unlockBusy.current = false; setUnlocking(false); }
  };
  const cancelUnlock = () => { pickGeneration.current++; restoreState.current = null; setEncrypted(null); setSecret(''); setErr(''); };
  const replace = async () => {
    if (!pending || !restoreState.current || restoreBusy.current) return;
    restoreBusy.current = true; setRestoring(true);
    try { await restoreBackup(pending, restoreState.current); location.assign(location.pathname); }
    catch { setErr(rt('errRestore', lang)); setPending(null); }
    finally { restoreBusy.current = false; setRestoring(false); }
  };

  const cash = cashView(health.cashTotal);
  // the file picker sits low on the page: bring the answer into view
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pending || encrypted || err) answer.current?.scrollIntoView({ block: 'center' }); }, [pending, encrypted, err]);
  const repay = health.repaymentPct === null ? rt('repayNone', lang) : health.repaymentPct + '%';

  return (
    <section className={'rp' + (printEvidence ? ' printing-evidence' : '')}>
      <button className="back" onClick={onBack}>← {rt('back', lang)}</button>
      <h1>📊 {rt('title', lang)}</h1>

      <h2>{rt('health', lang)}</h2>
      <div className="grid2">
        <div className="card"><div className="lbl">💰 {rt('pool', lang)}</div><div className="num sm">₹{inr(health.savingsPool)}</div></div>
        <div className="card"><div className="lbl">🏦 {rt('outstanding', lang)}</div><div className="num sm">₹{inr(health.loansOutstanding)}</div></div>
        <div className="card"><div className="lbl">↩ {rt('repay', lang)}</div><div className="num sm">{repay}</div></div>
        <div className="card"><div className="lbl">🏧 {rt(cash.withdraw ? 'cashOut' : 'cashIn', lang)}</div><div className="num sm">₹{inr(cash.amount)}</div></div>
      </div>
      <div className="card">
        <div className="lbl">👥 {rt('attendance', lang)}</div>
        {health.meetings.length === 0 && <div className="muted">{rt('noMeeting', lang)}</div>}
        {health.meetings.map((m) => (
          <div key={m.id} className="rp-bar">
            <span>{m.date}</span>
            <span className="rp-track"><i style={{ width: m.attendancePct + '%' }} /></span>
            <b>{m.attendancePct}%</b>
          </div>
        ))}
      </div>
      <div className={'card rp-risk' + (health.atRisk.length ? ' bad' : '')}>
        <div className="lbl">⚠ {rt('atRisk', lang)}</div>
        {health.atRisk.length === 0 ? <div className="muted">{rt('nobody', lang)}</div>
          : health.atRisk.map((r) => <div key={r.memberId}><b>{r.name}</b> · {r.missed} {rt('missedN', lang)}</div>)}
      </div>

      <h2>{rt('evidenceTitle', lang)}</h2>
      <EvidenceReport ctx={ctx} meetings={meetings} checked={chainOk} onPrint={setPrintEvidence} />
      <SettlementPreview key={log.at(-1)?.hash ?? 'empty'} ctx={ctx} meetings={meetings} checked={chainOk} onPrint={setPrintEvidence} />
      {printEvidence && <div ref={printRef} className="evidence-print rp-print"><div className="rp-text">{printEvidence}</div></div>}

      <h2>📒 {rt('loanBook', lang)}</h2>
      {book.length === 0 ? <div className="muted">{rt('noLoans', lang)}</div> : (
        <div className="rp-scroll"><table className="mtable rp-loans">
          <thead><tr><th>{rt('colName', lang)}</th><th>{rt('colPrincipal', lang)}</th><th>{rt('colPaid', lang)}</th><th>{rt('colBalance', lang)}</th><th>{rt('colMissed', lang)}</th></tr></thead>
          <tbody>{book.map((r) => (
            <tr key={r.memberId}>
              <td>
                <b>{r.name}</b>
                {r.status !== 'active' && <em className="rp-chip">{rt(r.status === 'closed' ? 'statusClosed' : 'statusEarly', lang)}</em>}
                <small>{r.months > 0 && `${r.months} ${rt('colMonths', lang)} · `}{rt('colInstalment', lang)} {inr(r.instalment)} · {rt('colInterest', lang)} {inr(r.interestDue)}</small>
              </td>
              <td>{inr(r.principal)}</td><td>{inr(r.paid)}</td><td><b>{inr(r.balance)}</b></td>
              <td className={r.missed >= 2 ? 'rp-bad' : ''}>{r.missed}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}

      <h2>📝 {rt('minutes', lang)}</h2>
      {!M ? <div className="muted">{rt('noMeeting', lang)}</div> : (
        <>
          <div className="row wrap">{meetings.map((x) => <button key={x.id} className={'pill' + (x.id === M.id ? ' on' : '')} aria-pressed={x.id === M.id} onClick={() => setSel(x.id)}>{x.date}</button>)}</div>
          <div className="row">{LANGS.map(([l, name]) => <button key={l} className={'pill' + (l === mlang ? ' on' : '')} aria-pressed={l === mlang} onClick={() => setMlang(l)}>{name}</button>)}</div>
          <div className="rp-print minutes-print">
            <div className="minutes rp-text">{checkCurrent ? text : rt('checkingBooks', mlang)}</div>
          </div>
          <div className="card">
            <label><input type="checkbox" checked={includeNames} disabled={!chainOk || !M.locked} onChange={e=>setIncludeNames(e.target.checked)} /> {str('shareIncludeNames',lang)}</label>
            <p className="muted">{str(includeNames?'sharePrivate':'shareAggregate',lang)}</p>
            {chainOk && M.locked && <details><summary>{str('sharePreview',lang)}</summary><p className="minutes">{outbound}</p></details>}
            <div className="row wrap">
              <button className="secondary" disabled={!checkCurrent} onClick={()=>window.print()}>🖨 {rt('print',lang)}</button>
              <button className="secondary" disabled={!chainOk || !M.locked} onClick={()=>void share()}>📤 {rt('share',lang)}</button>
              {waUrl && <button className="secondary" disabled={!chainOk || !M.locked} onClick={()=>void share(true)}>💬 {str('whatsapp',lang)}</button>}
            </div>
          </div>
          {note && <div className="note" role="status">{note}</div>}
          <TrialCard ctx={ctx} meetingId={M.id} />
        </>
      )}

      <h2>💾 {rt('restore', lang)}</h2>
      <p className="muted">{rt('restoreHint', lang)}</p>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="restore-file" />
      <button className="secondary" disabled={restoring || unlocking} onClick={() => fileRef.current?.click()}>📂 {rt('restore', lang)}</button>
      {err && <div ref={answer} className="banner red rp-err" role="alert">{err}</div>}
      {encrypted && <form className="card rp-confirm" onSubmit={e => { e.preventDefault(); void unlock(); }}>
        <h3>🔐 {rt('unlockBackup', lang)}</h3><label>{rt('backupPassword', lang)}<input className="field" type="password" autoComplete="current-password" value={secret} maxLength={512} disabled={unlocking} onChange={e => setSecret(e.target.value)} /></label>
        <div className="row"><button type="button" className="secondary" onClick={cancelUnlock}>{rt('cancel', lang)}</button><button className="primary" disabled={unlocking || !validPassphrase(secret)}>{unlocking ? rt('checkingBooks', lang) : rt('unlockBackup', lang)}</button></div>
      </form>}
      {pending && (
        <div ref={answer} className="card rp-confirm" role="alertdialog">
          <p><b>{pending.group.name}</b> · {pending.log.length} {rt('entries', lang)}</p>
          <p>{rt('restoreAsk', lang)}</p>
          <div className="row">
            <button className="no" onClick={() => setPending(null)}>{rt('cancel', lang)}</button>
            <button className="yes" disabled={restoring} onClick={replace}>{rt('restoreYes', lang)}</button>
          </div>
        </div>
      )}
      <div className="muted rp-foot">{rt(!checkCurrent ? 'checkingBooks' : chainOk ? 'chainOk' : 'chainBad', lang)}</div>
    </section>
  );
}
