import { useEffect, useMemo, useRef, useState } from 'react';
import { REPORT_TABS as TABS } from '../app/voiceNav';
import { cashView, inMeeting, type Expected, type Lang, type MeetingView, type TurnValues } from '../ledger';
import type { Ctx } from '../app/ctx';
import { Icon } from '../app/icons';
import { verifyBooks } from '../chain';
import { inr, shortfalls, t } from '../i18n';
import { groupHealth } from '../reports/health';
import { loanBook } from '../reports/loans';
import { shareOut } from '../reports/shareout';
import { sealCode } from '../reports/receipts';
import { minutes, shareText } from '../reports/minutes';
import { BackupError, MAX_BACKUP_BYTES, parseBackup, restoreBackup } from '../reports/restore';
import { rt } from '../reports/strings';
import { CountedNote } from '../reports/CashCount';
import '../reports/reports.css';
import TrialCard from '../reports/TrialCard';
import { str } from './strings';
import { BankReadinessCard } from '../features/BankReadinessCard';
import { BankView } from '../features/BankView';
import { GradeCard } from '../features/GradeCard';
import { fs, say } from '../features/strings';
import { localDate } from '../app/prefs';
import { ui } from '../app/uiStrings';
import { tab as tabName } from '../app/tabStrings';
import { savingsRegister } from '../reports/register';
import { printDoc } from '../features/PrintSheet';
import { ps } from '../features/printStrings';
import { lokosDoc, minutesDoc } from '../reports/printDocs';
import { lokosCSV } from '../reports/lokos';

const LANGS: [Lang, string][] = [['te', 'తెలుగు'], ['hi', 'हिंदी'], ['en', 'English']];

export default function Reports({ ctx, meetings, onBack }: { ctx: Ctx; meetings: MeetingView[]; onBack(): void }) {
  const { group, log, lang } = ctx;
  const health = useMemo(() => groupHealth(group, log), [group, log]);
  const book = useMemo(() => loanBook(group, log), [group, log]);
  const shares = useMemo(() => shareOut(group, log), [group, log]);
  const reg = useMemo(() => savingsRegister(group, log), [group, log]);
  // the register prints on its own, landscape; the minutes print on their own
  const printReg = () => {
    document.body.dataset.print = 'register';
    const done = () => { delete document.body.dataset.print; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };
  const [chainOk, setChainOk] = useState(true);
  useEffect(() => { verifyBooks(group, log).then((r) => setChainOk(r.ok)); }, [group, log]);

  const [sel, setSel] = useState(meetings.filter((m) => m.locked).at(-1)?.id ?? meetings.at(-1)?.id ?? null);
  const [mlang, setMlang] = useState<Lang>(lang);
  const [note, setNote] = useState('');
  const M = meetings.find((m) => m.id === sel);
  const text = M ? minutes(group, M, mlang, chainOk, M.locked ? sealCode(log, M.id) : '') : '';

  // members who paid short, missed an instalment, or were absent unpaid in the selected meeting
  const shortList = useMemo(() => {
    if (!M) return [];
    const out: { memberId: string; name: string; reason: string }[] = [];
    for (const m of group.members) {
      const turn = M.turns[m.id];
      const att = M.attendance[m.id];
      if (att === 'absent' && !turn) {
        out.push({ memberId: m.id, name: m.name, reason: t('absent', lang) });
        continue;
      }
      if (turn) {
        const v = turn.values as unknown as TurnValues & { expected?: Expected; flags?: string[] };
        if (v.expected) {
          const sf = shortfalls(v.expected, v)[lang];
          if (sf) out.push({ memberId: m.id, name: m.name, reason: sf });
        } else if (v.flags?.some((f) => f === 'savings_short' || f === 'instalment_short' || f === 'instalment_missed')) {
          out.push({ memberId: m.id, name: m.name, reason: rt('shortTag', lang) });
        }
      } else if (att === 'present') {
        out.push({ memberId: m.id, name: m.name, reason: str('stateWait', lang) });
      }
    }
    return out;
  }, [M, group.members, lang]);

  const activeLoans = useMemo(() => book.filter((r) => r.status === 'active'), [book]);
  const duePrincipal = activeLoans.reduce((s, r) => s + Math.min(r.instalment, r.balance), 0);
  const dueInterest = activeLoans.reduce((s, r) => s + r.interestDue, 0);

  const saveLokos = () => {
    if (!M) return;
    const no = meetings.findIndex((x) => x.id === M.id) + 1;
    const f = new File([lokosCSV(group, M, no, chainOk, M.locked ? sealCode(log, M.id) : '')], `${group.name.replace(/\s+/g, '_')}_${M.date}_lokos.csv`, { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); URL.revokeObjectURL(a.href);
  };
  const share = async () => {
    if (!M) return;
    const r = await shareText(`${group.name} ${M.date}`, text);
    setNote(r === 'copied' ? rt('copied', lang) : '');
  };

  // restore: pick a file, check it, ask, then replace
  const fileRef = useRef<HTMLInputElement>(null);
  const restoreBtnRef = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState<Awaited<ReturnType<typeof parseBackup>> | null>(null);
  const [err, setErr] = useState('');
  const pick = async (f: File | undefined) => {
    setPending(null); setErr('');
    if (!f) return;
    if (f.size > MAX_BACKUP_BYTES) { setErr(rt('errFile', lang)); if (fileRef.current) fileRef.current.value = ''; return; }
    try { setPending(await parseBackup(await f.text())); } catch (e) {
      if (e instanceof BackupError && e.kind === 'tamper') setErr(`${rt('errTamper', lang)} (${rt('errAt', lang)} ${e.brokenAt + 1})`);
      else if (e instanceof BackupError && e.kind === 'group') setErr(rt('errGroup', lang));
      else setErr(rt('errFile', lang));
    }
    if (fileRef.current) fileRef.current.value = '';
  };
  const replace = async () => {
    if (!pending) return;
    await restoreBackup(pending);
    location.assign(location.pathname);
  };

  const cash = cashView(health.cashTotal);
  const todayCash = M ? cashView(M.totals.cash) : null;
  // the file picker sits low on the page: bring the answer into view and focus it
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pending || err) {
      answer.current?.scrollIntoView({ block: 'center' });
      answer.current?.focus({ preventScroll: true });
    }
  }, [pending, err]);
  const repay = health.repaymentPct === null ? rt('repayNone', lang) : health.repaymentPct + '%';
  const [bank, setBank] = useState(false);
  // one part of the report at a time, picked from the tabs, so the page fits the screen; printing still shows every part
  const [picked, setTab] = useState<(typeof TABS)[number]>('today');
  useEffect(() => { const k = TABS.find((x) => x === ctx.wantTab?.tab); if (k) { setBank(false); setTab(k); } }, [ctx.wantTab]);
  ctx.subBack.current = bank ? () => { setBank(false); return true; } : null;
  const tab = picked === 'today' && !M ? 'loans' : picked;
  const sec = (k: string) => 'rp-sec' + (tab === k ? '' : ' off');
  if (bank) return <BankView group={group} log={log} chainOk={chainOk} lang={lang} date={localDate()} onBack={() => { setBank(false); window.scrollTo(0, 0); }} />;

  return (
    <section className="rp">
      <div className="innav">
        <button className="back" aria-label={rt('back', lang)} onClick={onBack}><Icon name="back" size={18} /> {rt('back', lang)}</button>
        <h1>{rt('title', lang)}</h1>
        <button className="mini" aria-label={t('records', lang)} onClick={() => ctx.go('records')}><Icon name="book" size={16} /> {t('records', lang)} <Icon name="fwd" size={16} /></button>
      </div>
      <button className="secondary bv-open" onClick={() => { setBank(true); window.scrollTo(0, 0); }}><Icon name="book" /> {say(fs.bv.title, lang)}</button>
      <div className="tabs" role="tablist" aria-label={rt('title', lang)}>
        {TABS.filter((k) => k !== 'today' || M).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{tabName(k, lang)}</button>)}
      </div>

      <div className={sec('today')}>
      {M && (
        <>
          <div className="row wrap">
            {meetings.map((x) => (
              <button key={x.id} className={'pill' + (x.id === sel ? ' on' : '')} aria-pressed={x.id === sel} onClick={() => setSel(x.id)}>
                {x.date}{x.locked ? <Icon name="lock" size={14} /> : ' …'}
              </button>
            ))}
          </div>
          <h2>{rt('todayTotals', lang)} <span className="nowrap">({M.date})</span></h2>
          {todayCash && (
            <div className={'cashbox' + (todayCash.withdraw ? ' out' : '')}>
              <div className="lbl">{t(todayCash.withdraw ? 'withdraw' : 'cash', lang)}</div>
              <div className="num">₹{inr(todayCash.amount)}</div>
            </div>
          )}
          <CountedNote M={M} lang={lang} />
          <div className="rp-tgrid">
            <div className="card"><div className="lbl">{t('presentCount', lang)}</div><div className="num sm">{M.totals.present}/{inMeeting(group, M).length}</div></div>
            <div className="card"><div className="lbl">{t('savings', lang)}</div><div className="num sm">₹{inr(M.totals.savings)}</div></div>
            <div className="card"><div className="lbl">{t('principal', lang)}</div><div className="num sm">₹{inr(M.totals.principal)}</div></div>
            <div className="card"><div className="lbl">% {t('interest', lang)}</div><div className="num sm">₹{inr(M.totals.interest)}</div></div>
            <div className="card"><div className="lbl">{t('fines', lang)}</div><div className="num sm">₹{inr(M.totals.fines)}</div></div>
            <div className="card"><div className="lbl">{t('loansGiven', lang)}</div><div className="num sm">₹{inr(M.totals.loansGiven)}</div></div>
          </div>

          <div className={'card rp-risk' + (shortList.length ? ' bad' : ' rp-good')}>
            <div className="lbl">{shortList.length ? <Icon name="alert" size={16} /> : <Icon name="check" size={16} />} {rt('whoShort', lang)}</div>
            {shortList.length === 0 ? (
              <div className="rp-ok">{rt('allPaidFull', lang)}</div>
            ) : (
              <div className="rp-shortlist">
                {shortList.map((r) => (
                  <button key={r.memberId} type="button" className="rp-shortitem" onClick={() => ctx.openPassbook(r.memberId)}>
                    <b>{r.name}</b>
                    <span>{r.reason}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      </div>
      <div className={sec('loans')}>
      <h2>{rt('loanBook', lang)}</h2>
      {activeLoans.length > 0 && (
        <div className="card rp-duebox">
          <div className="lbl">{rt('loansDueBox', lang)} ({activeLoans.length} {rt('activeLoans', lang)})</div>
          <div className="num sm">₹{inr(duePrincipal + dueInterest)}</div>
          <div className="muted">{t('principal', lang)} ₹{inr(duePrincipal)} + {t('interest', lang)} ₹{inr(dueInterest)}</div>
        </div>
      )}
      {book.length === 0 ? <div className="muted">{rt('noLoans', lang)}</div> : (
        <><div className="rp-scroll"><table className="mtable rp-loans">
          <thead><tr><th>{rt('colName', lang)}</th><th>{rt('colPrincipal', lang)}</th><th>{rt('colPaid', lang)}</th><th>{rt('colBalance', lang)}</th><th>{rt('colDueNext', lang)}</th><th>{rt('colMissed', lang)}</th></tr></thead>
          <tbody>{book.map((r) => {
            const dueNext = r.status === 'active' ? Math.min(r.instalment, r.balance) + r.interestDue : 0;
            return (
              <tr key={r.memberId}>
                <td>
                  <button type="button" className="rp-link" onClick={() => ctx.openPassbook(r.memberId)}>{r.name}</button>
                  {r.status !== 'active' && <em className="rp-chip">{rt(r.status === 'closed' ? 'statusClosed' : 'statusEarly', lang)}</em>}
                  {r.status === 'active' && (
                    <small>{r.months > 0 && `${r.months} ${rt('colMonths', lang)} · `}{rt('colInstalment', lang)} ₹{inr(r.instalment)} · {rt('colInterest', lang)} ₹{inr(r.interestDue)}</small>
                  )}
                </td>
                <td>{inr(r.principal)}</td><td>{inr(r.paid)}</td><td><b>{inr(r.balance)}</b></td>
                <td>{r.status === 'active' ? <b>₹{inr(dueNext)}</b> : '-'}</td>
                <td className={r.missed >= 2 ? 'rp-bad' : ''}>{r.missed}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <div className="rp-loancards">
          {book.map((r) => {
            const dueNext = r.status === 'active' ? Math.min(r.instalment, r.balance) + r.interestDue : 0;
            return (
              <div key={r.memberId} className="rp-lcard">
                <div className="rp-lhead">
                  <button type="button" className="rp-link" onClick={() => ctx.openPassbook(r.memberId)}>{r.name}</button>
                  {r.status !== 'active' && <em className="rp-chip">{rt(r.status === 'closed' ? 'statusClosed' : 'statusEarly', lang)}</em>}
                  {r.missed > 0 && <span className={r.missed >= 2 ? 'rp-bad' : 'muted'}>{rt('colMissed', lang)}: {r.missed}</span>}
                </div>
                {r.status === 'active' && (
                  <div className="rp-lmeta">{r.months > 0 && `${r.months} ${rt('colMonths', lang)} · `}{rt('colInstalment', lang)} ₹{inr(r.instalment)} · {rt('colInterest', lang)} ₹{inr(r.interestDue)}</div>
                )}
                <div className="rp-lgrid">
                  <div><span className="muted">{rt('colPrincipal', lang)}</span><b>₹{inr(r.principal)}</b></div>
                  <div><span className="muted">{rt('colPaid', lang)}</span><b>₹{inr(r.paid)}</b></div>
                  <div><span className="muted">{rt('colBalance', lang)}</span><b>₹{inr(r.balance)}</b></div>
                  <div><span className="muted">{rt('colDueNext', lang)}</span><b>{r.status === 'active' ? '₹' + inr(dueNext) : '-'}</b></div>
                </div>
              </div>
            );
          })}
        </div></>
      )}

      </div>
      <div className={sec('health')}>
      <h2>{rt('health', lang)}</h2>
      <div className="grid2">
        <div className="card"><div className="lbl">{rt('pool', lang)}</div><div className="num sm">₹{inr(health.savingsPool)}</div></div>
        <div className="card"><div className="lbl">{rt('outstanding', lang)}</div><div className="num sm">₹{inr(health.loansOutstanding)}</div></div>
        <div className="card">
          <div className="lbl">{rt('repay', lang)}</div>
          <div className="num sm">{repay}</div>
          {health.repaymentPct !== null && <span className="rp-track" aria-hidden="true"><i style={{ width: Math.min(100, health.repaymentPct) + '%' }} /></span>}
        </div>
        <div className="card"><div className="lbl">{rt(cash.withdraw ? 'cashOut' : 'cashIn', lang)}</div><div className="num sm">₹{inr(cash.amount)}</div></div>
      </div>
      <div className="card">
        <div className="lbl">{rt('attendance', lang)}</div>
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
        <div className="lbl">{rt('atRisk', lang)}</div>
        {health.atRisk.length === 0 ? <div className="muted">{rt('nobody', lang)}</div>
          : health.atRisk.map((r) => <div key={r.memberId}><b>{r.name}</b> · {r.missed} {rt('missedN', lang)}</div>)}
      </div>
      <GradeCard group={group} log={log} lang={lang} />
      <BankReadinessCard group={group} log={log} chainOk={chainOk} lang={lang} date={localDate()}
        onSpeak={(x) => ctx.speakT({ te: x, hi: x, en: x })} />

      </div>
      <div className={sec('share')}>
      <h2>{rt('shareTitle', lang)}</h2>
      <p className="muted">{rt('shareHint', lang)}</p>
      <div className="grid2">
        <div className="card"><div className="lbl">{rt('pool', lang)}</div><div className="num sm">₹{inr(shares.savings)}</div></div>
        <div className="card"><div className="lbl">% {rt('income', lang)}</div><div className="num sm">₹{inr(shares.income)}</div></div>
      </div>
      <div className="card rp-share">
        <div className="rp-prow muted"><span>{t('savings', lang)}</span><span>{rt('colShare', lang)}</span><span>{rt('colTotal', lang)}</span></div>
        {shares.rows.map((r) => (
          <div key={r.memberId} className="rp-srow">
            <b>{r.name}</b>
            <div className="rp-prow"><span>₹{inr(r.savings)}</span><span>+ ₹{inr(r.share)}</span><b>₹{inr(r.total)}</b></div>
          </div>
        ))}
      </div>

      </div>
      <div className={sec('reg')}>
      <div className="rp-reg">
        <h2>{ui('regTitle', lang)} <span className="printonly-inline">· {group.name}</span></h2>
        <p className="muted">{ui('regHint', lang)}</p>
        {reg.dates.length === 0 ? <div className="muted">{rt('noMeeting', lang)}</div> : (
          <div className="rp-scroll rp-regwrap"><table className="mtable rp-regt" data-register>
            <thead><tr><th>{rt('colName', lang)}</th>{reg.dates.map((d, i) => <th key={i}>{d.slice(8, 10)}/{d.slice(5, 7)}<small>{d.slice(0, 4)}</small></th>)}<th>{ui('regSaved', lang)}</th><th>{ui('regTotal', lang)}</th></tr></thead>
            <tbody>{reg.rows.map((r) => (
              <tr key={r.memberId}><th scope="row">{r.name}</th>
                {r.cells.map((c, i) => <td key={i} className={c.mark === '✕' ? 'rp-bad' : c.mark ? 'rp-pwarn' : ''}>{c.savings === null ? c.mark || '-' : inr(c.savings) + (c.mark ? ' ' + c.mark : '')}</td>)}
                <td>{r.saved}/{reg.dates.length}</td><td><b>₹{inr(r.total)}</b></td></tr>
            ))}</tbody>
            <tfoot><tr><th>{ui('regTotal', lang)}</th>{reg.totals.map((n, i) => <td key={i}><b>{inr(n)}</b></td>)}<td /><td><b>₹{inr(reg.rows.reduce((s, r) => s + r.total, 0))}</b></td></tr></tfoot>
          </table></div>
        )}
        {reg.dates.length > 0 && <button className="secondary noprint" onClick={printReg}><Icon name="print" /> {ui('regPrint', lang)}</button>}
      </div>

      </div>
      <div className={sec('minutes')}>
      <h2>{rt('minutes', lang)}</h2>
      {!M ? <div className="muted">{rt('noMeeting', lang)}</div> : (
        <>
          <div className="row" role="group" aria-label={t('language', lang)}>{LANGS.map(([l, name]) => <button key={l} className={'pill' + (l === mlang ? ' on' : '')} aria-pressed={l === mlang} onClick={() => setMlang(l)}>{name}</button>)}</div>
          <div className="rp-print">
            <div className="minutes rp-text">{text}</div>
          </div>
          <div className="row">
            <button className="secondary" aria-label={rt('print', lang)} onClick={() => printDoc(minutesDoc(group, log, M, mlang, chainOk), mlang)}><Icon name="print" /> {rt('print', lang)}</button>
            <button className="secondary" aria-label={rt('share', lang)} onClick={share}><Icon name="share" /> {rt('share', lang)}</button>
          </div>
          <div className="row wrap">
            <button className="secondary" onClick={() => printDoc(lokosDoc(group, log, M, mlang), mlang)}><Icon name="print" /> {ps('lokosSheet', lang)}</button>
            <button className="secondary" onClick={saveLokos}><Icon name="download" /> {ps('csvBtn', lang)}</button>
          </div>
          <p className="muted">{ps('lokosNote', lang)}</p>
          {note && <div className="note" role="status">{note}</div>}
          <TrialCard ctx={ctx} meetingId={M.id} />
        </>
      )}

      </div>
      <div className={sec('restore')}>
      <h2>{rt('restore', lang)}</h2>
      <p className="muted">{rt('restoreHint', lang)}</p>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="restore-file" />
      <button ref={restoreBtnRef} className="secondary" aria-label={rt('restore', lang)} onClick={() => fileRef.current?.click()}><Icon name="folder" /> {rt('restore', lang)}</button>
      {err && <div ref={answer} tabIndex={-1} className="banner red rp-err" role="alert">{err}</div>}
      {pending && (
        <div ref={answer} tabIndex={-1} className="card rp-confirm" role="alertdialog" aria-label={rt('restore', lang)}>
          <p><b>{pending.group.name}</b> · {pending.log.length} {rt('entries', lang)}</p>
          <p>{rt('restoreAsk', lang)}</p>
          <div className="row">
            <button className="no" onClick={() => { setPending(null); requestAnimationFrame(() => restoreBtnRef.current?.focus()); }}>{rt('cancel', lang)}</button>
            <button className="yes" onClick={replace}>{rt('restoreYes', lang)}</button>
          </div>
        </div>
      )}
      </div>
      <div className="muted rp-foot">{rt(chainOk ? 'chainOk' : 'chainBad', lang)}</div>
    </section>
  );
}
