import { useEffect, useRef, useState } from 'react';
import { encryptBackup, validPassphrase } from '../reports/backup-crypto.mjs';
import { validLoanVote } from '../../meeting-rules.mjs';
import { verifyBooks } from '../chain';
import { localDate } from '../app/prefs';
import { type MeetingView, toCSV, cashView } from '../ledger';
import { voiceRoute } from '../app/voice-route';
import { t, say, inr, quoted, decisionName } from '../i18n';
import { params, type Ctx } from '../app/ctx';
import { Dock, Empty, showAboveDock } from '../app/ui';
import Passbook from './Passbook';
import { SyncPanel } from '../app/SyncPanel';
import { minutes } from '../reports/minutes';
import { checkReceipt, receiptCode, type ReceiptResult } from '../reports/receipts';
import { useVerifiedBooks } from '../reports/use-verified-books';
import { sameExportSnapshot, type ExportSnapshot } from '../reports/export-safety.mjs';
import { str, strT, receiptKey } from './strings';

export default function Records({ ctx, meetings, chainOk, covered, verify }: { ctx: Ctx; meetings: MeetingView[]; chainOk: boolean; covered: boolean; verify(): Promise<boolean> }) {
  const { group, lang, members, log } = ctx;
  const forced = params.get('member');
  const [pb, setPb] = useState<string | null>(ctx.pbStart?.id ?? (forced ? group.members.find((m) => m.name.toLowerCase() === forced.toLowerCase())?.id ?? null : null));
  const [sel, setSel] = useState<string | null>(ctx.recSel ?? meetings.filter((m) => m.locked).at(-1)?.id ?? null);
  const [msg, setMsg] = useState(ctx.pbStart && !ctx.pbStart.id ? str('whoBalance', ctx.lang) : '');
  const M = meetings.find((m) => m.id === sel) ?? meetings.filter((m) => m.locked).at(-1) ?? meetings.at(-1);
  const verified = useVerifiedBooks(group, log);
  const snapshot = {group,log,meeting:pb ? 'member:'+pb : M?.id ?? null};
  const latest = useRef<ExportSnapshot|null>(snapshot);
  latest.current = snapshot;
  const [pendingShare,setPendingShare] = useState<ExportSnapshot|null>(null);
  const shareReady = verified.ok && chainOk && !!M?.locked;
  useEffect(()=>{setPendingShare(null);},[group,log,M?.id,pb]);
  useEffect(()=>()=>{latest.current=null;},[]);
  const [exporting, setExporting] = useState(false);
  const exportLock = useRef(false);
  const exportText = {
    te: { backup: 'అన్ని పుస్తకాల బ్యాకప్ (JSON)', failed: 'ఫైల్ తయారు కాలేదు. మళ్లీ ప్రయత్నించండి.', working: 'ఫైల్ తయారవుతోంది…', private: 'బ్యాకప్‌లో సభ్యుల ఆర్థిక వివరాలు ఉంటాయి. భద్రంగా ఉంచండి.' },
    hi: { backup: 'सभी खातों का बैकअप (JSON)', failed: 'फ़ाइल नहीं बनी। फिर कोशिश करें।', working: 'फ़ाइल तैयार हो रही है…', private: 'बैकअप में सदस्यों की वित्तीय जानकारी है। इसे सुरक्षित रखें।' },
    en: { backup: 'Back up all books (JSON)', failed: 'Could not prepare the file. Try again.', working: 'Preparing file…', private: 'Backups contain members’ financial details. Keep them private.' },
  }[lang];
  const [exportError, setExportError] = useState(false);
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const clearPassword = () => { setPassword(''); setRepeat(''); setProtect(false); };
  const exportingTask = async (fn: () => Promise<void>) => {
    if (exportLock.current) return;
    exportLock.current = true; setExporting(true); setExportError(false);
    try { await fn(); } catch { setExportError(true); }
    finally { exportLock.current = false; setExporting(false); }
  };
  const [code, setCode] = useState('');
  const [rc, setRc] = useState<ReceiptResult | null>(null);
  const receiptRequest = useRef(0);
  useEffect(() => { receiptRequest.current++; setRc(null); }, [group, log]);
  // the result sits low in the right column (laptop) or under the dock (phone): bring it into view
  const rcRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (rc && rcRef.current) { rcRef.current.scrollIntoView({ block: 'center' }); showAboveDock(rcRef.current); } }, [rc]);
  const nameOf = (id: string | null) => group.members.find((m) => m.id === id)?.name ?? '';

  useEffect(() => { if (ctx.pbStart && !ctx.pbStart.id) ctx.speakT({ te: str('whoBalance', 'te'), hi: str('whoBalance', 'hi'), en: str('whoBalance', 'en') }); }, []);
  const base = (date = M?.date ?? localDate()) => `${group.name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}${group.sample ? '_SAMPLE' : ''}_${date}`;
  const save = (f: File) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  // one file per tap, so the browser does not block a second download; saving to the phone needs no network
  const csvFile = async () => new File(['\uFEFF', toCSV(group, M!, (await verifyBooks(group, log)).ok)], base() + (!M!.locked ? '_DRAFT' : '') + '.csv', { type: 'text/csv;charset=utf-8' });
  const download = () => exportingTask(async () => { if (!M) return; const file=await csvFile(); if(sameExportSnapshot(snapshot,latest.current)) save(file); });
  const requestShare = () => {
    if (!shareReady) { setMsg(str('shareNeedsVerified',lang)); return; }
    setMsg(''); setPendingShare(snapshot); ctx.stopAuto(); ctx.stopMic();
  };
  const share = () => exportingTask(async () => {
    if (!M || !shareReady || !sameExportSnapshot(pendingShare, latest.current)) { setPendingShare(null); return; }
    const approved = pendingShare;
    setPendingShare(null);
    const csv = new File(['\uFEFF', toCSV(group, M, true)], base()+'.csv',{type:'text/csv;charset=utf-8'});
    if (!sameExportSnapshot(approved, latest.current)) return;
    try {
      if (navigator.canShare?.({ files: [csv] })) { await navigator.share({ files: [csv], title: base() }); return; }
    } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return; }
    if (sameExportSnapshot(approved, latest.current)) save(csv);
  });
  const backup = () => exportingTask(async () => {
    const ok = (await verifyBooks(group, log)).ok;
    save(new File([JSON.stringify({ group, log, chainOk: ok }, null, 1)], base(localDate()) + '_backup.json', { type: 'application/json' }));
  });

  const protectedBackup = () => exportingTask(async () => {
    if (!validPassphrase(password) || password !== repeat) return;
    const secret = password; clearPassword();
    const ok = (await verifyBooks(group, log)).ok;
    const payload = await encryptBackup(JSON.stringify({ group, log, chainOk: ok }), secret);
    save(new File([payload], 'sangha-protected-' + localDate() + '.json', { type: 'application/json' }));
  });

  const onResult = (alts: string[]) => {
    const route = voiceRoute(alts, group.members.map(m => m.name), 'records');
    if (route.kind === 'share') { requestShare(); ctx.speakT(strT(shareReady ? 'shareReview' : 'shareNeedsVerified')); return; }
    if (route.kind === 'member') {
      const id = group.members.find(m => m.name === route.names[0])?.id;
      if (id) { setMsg(''); setPb(id); }
      return;
    }
    setMsg(route.kind === 'choose' ? str('whoBalance', lang) + (route.names.length ? ': ' + route.names.join(', ') : '') : str('voiceRouteRetry', lang));
    ctx.speakT(route.kind === 'choose' && route.names.length ? say.closest(route.names) : say.again());
  };

  if (pb && group.members.some((m) => m.id === pb) && members[pb]) return <Passbook ctx={ctx} meetings={meetings} id={pb} chainOk={chainOk && verified.ok} checking={!verified.current} onBack={() => setPb(null)} />;

  return (
    <section className="screen two">
      <div className="pane">
        <button className="back" onClick={() => ctx.go('home')}>← {t('home', lang)}</button>
        <h1>📒 {t('records', lang)}</h1>
        {meetings.length === 0 && <Empty icon="📒" text={str('emptyPast', lang)} />}
        <div className="row wrap">{meetings.map((x) => <button key={x.id} className={'pill' + (x.id === M?.id ? ' on' : '')} aria-pressed={x.id === M?.id} onClick={() => setSel(x.id)}>{x.date} {x.locked ? '🔒' : '…'}</button>)}</div>
        {M && (
          <>
            <div className={'cashbox' + (cashView(M.totals.cash).withdraw ? ' out' : '')}><div className="lbl">🏧 {t(cashView(M.totals.cash).withdraw ? 'withdraw' : 'cash',
              lang)}</div><div className="num">₹{inr(cashView(M.totals.cash).amount)}</div></div>
            <div className="row wrap">
              <button className="primary" disabled={exporting} onClick={download}>⬇ {str('downloadCsv', lang)}</button>
              <button className="secondary" disabled={exporting || !shareReady} onClick={requestShare}>📤 {t('sendFile', lang)} (CSV)</button>
            </div>
            {!shareReady && <p className="muted">{verified.current ? str('shareNeedsVerified',lang) : str('shareChecking',lang)}</p>}
            {pendingShare && sameExportSnapshot(pendingShare,snapshot) && shareReady && <div className="card" role="group" aria-label={str('shareReview',lang)}>
              <p>{str('shareReview',lang)}</p><b>{M.date} · {group.name}</b>
              <p className="muted">{str('sharePrivate',lang)}</p>
              <div className="row wrap"><button className="secondary" onClick={()=>setPendingShare(null)}>{t('cancel',lang)}</button>
              <button className="primary" disabled={exporting} onClick={share}>{str('shareConfirm',lang)}</button></div>
            </div>}
            <h2>📝 {t('minutes', lang)}</h2>
            <p className="minutes">{verified.current ? minutes(group, M, lang, chainOk && verified.ok) : str('shareChecking',lang)}</p>
            {lang !== 'en' && verified.current && <p className="minutes">{minutes(group, M, 'en', chainOk && verified.ok)}</p>}
          </>
        )}
        <div className="card">
          <button className="secondary" disabled={exporting} onClick={backup}>💾 {exportText.backup}</button>
          <p className="muted">{exportText.private}</p>
          <button className="primary" disabled={exporting} onClick={() => setProtect(true)}>🔐 {str('backupProtected', lang)}</button>
          {protect && <form onSubmit={e => { e.preventDefault(); void protectedBackup(); }}>
            <p>{str('backupPasswordHint', lang)}</p>
            <label>{str('backupPassword', lang)}<input className="field" type="password" autoComplete="new-password" value={password} maxLength={512} onChange={e => setPassword(e.target.value)} /></label>
            <label>{str('backupRepeat', lang)}<input className="field" type="password" autoComplete="new-password" value={repeat} maxLength={512} onChange={e => setRepeat(e.target.value)} /></label>
            <div className="row"><button type="button" className="secondary" onClick={clearPassword}>{t('cancel', lang)}</button><button className="primary" disabled={exporting || !validPassphrase(password) || password !== repeat}>{str('backupEncrypt', lang)}</button></div>
          </form>}
          {exporting && <div role="status">{exportText.working}</div>}
          {exportError && <div className="note bad" role="alert">{exportText.failed}</div>}
        </div>
      </div>
      <aside className="side always">
        {msg && <div className="note">{msg}</div>}
        <SyncPanel lang={lang} />
        <h2>📗 {t('passbook', lang)}</h2>
        <div className="namegrid">{group.members.map((m) => <button key={m.id} className="pill" onClick={() => setPb(m.id)}>{m.name}</button>)}</div>
        <h2>🧾 {str('receiptTitle', lang)}</h2>
        <form className="rccheck" onSubmit={async (e) => { e.preventDefault(); const request = ++receiptRequest.current; const result = await checkReceipt(log, code, group); if (request === receiptRequest.current) setRc(result); }}>
          <input aria-label={str('receiptTitle', lang)} placeholder={str('receiptHolder', lang)} value={code} maxLength={12} autoCapitalize="characters" autoComplete="off"
            onFocus={(e) => e.target.scrollIntoView({ block: 'center' })} onChange={(e) => { receiptRequest.current++; setCode(e.target.value); setRc(null); }} />
          <button className="mini">{str('checkIt', lang)}</button>
        </form>
        {rc && <div ref={rcRef}><ReceiptNote r={rc} lang={lang} openNot={!covered && log.some((e) => e.type === 'start')} name={nameOf('entry' in rc ? rc.entry.member : null)} /></div>}
      </aside>
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)} hint={quoted('passbook', lang)} />
    </section>
  );
}

function ReceiptNote({ r, lang, name, openNot }: { r: ReceiptResult; lang: Ctx['lang']; name: string; openNot: boolean }) {
  if (r.status === 'ambiguous') return <div className="note warn" role="alert">{str('receiptAmbiguous', lang)}</div>;
  if (r.status === 'unknown') return <div className="note bad" role="alert">❌ {str('receiptUnknown', lang)}</div>;
  if (r.status === 'changed') return <div className="note bad" role="alert">{str('receiptChanged', lang)}</div>;
  if (r.status === 'replaced') return <div className={r.chainIntact ? 'note' : 'note warn'} role="status">↻ {str('receiptReplaced', lang, { name, date: r.date, code: receiptCode(r.by) })}{!r.chainIntact && <div>{str('receiptBooksUnverified', lang)}</div>}</div>;
  if (r.entry.type === 'loan') return <div className={r.chainIntact ? 'note' : 'note warn'} role="status">
    {str('receiptLoan', lang, { name, date: r.date, amt: inr(Number(r.entry.values.amount)), months: Number(r.entry.values.months), decision: decisionName(String(r.entry.values.decision), lang) })}
    {validLoanVote(r.entry.values.vote) && <div>{str('loanVoteSummary', lang, { ...r.entry.values.vote })}</div>}
    <div>{str(r.chainIntact ? 'receiptLoanIntact' : 'receiptBooksUnverified', lang)}</div>
    {r.chainIntact && openNot && <div className="muted">{str('receiptOpenNot', lang)}</div>}
  </div>;
  const v = r.entry.values as Record<string, number>;
  return (
    <div className={r.chainIntact ? 'note' : 'note warn'} role="status">
      {str(receiptKey(r.chainIntact), lang, { name, date: r.date, s: inr(v.savings), p: inr(v.principal), i: inr(v.interest), f: inr(v.fine) })}
      {!r.chainIntact && <div className="bad">{str('receiptBooksUnverified', lang)}</div>}
      {r.chainIntact && openNot && <div className="muted">{str('receiptOpenNot', lang)}</div>}
    </div>
  );
}
