import { useMemo, useState } from 'react';
import type { Ctx } from '../app/ctx';
import { csvCell, type MeetingView } from '../ledger';
import { inr } from '../i18n';
import { cashbookRows } from './cashbook.mjs';
import { closedEvidence, evidenceRows, evidenceText } from './evidence-report';
import { shareText } from './minutes';
import { rt } from './strings';

export default function EvidenceReport({ ctx, meetings, checked, onPrint }: { ctx: Ctx; meetings: MeetingView[]; checked: boolean; onPrint(text: string): void }) {
  const { group, log, lang } = ctx;
  const report = useMemo(() => checked ? closedEvidence(group, log) : null, [checked, group, log]);
  const cashbook = useMemo(() => checked ? cashbookRows(group, meetings, log) : null, [checked, group, meetings, log]);
  const [notice, setNotice] = useState('');
  if (!checked) return <p className="muted">{rt('evidenceNeedsCheck', lang)}</p>;
  if (!report) return <p className="muted">{rt('evidenceEmpty', lang)}</p>;
  const text = evidenceText(group, report, lang);
  const downloadCashbook = () => {
    if (!cashbook) return;
    const rows = [
      ['group', cashbook.groupName], ['data_class', cashbook.sample ? 'SAMPLE DATA — NOT REAL' : 'RECORDED GROUP DATA'],
      ['source_ledger_head', cashbook.sourceHead ?? ''], ['ledger_entries', cashbook.entryCount], [],
      ['meeting_date','meeting_id','attendance_present','attendance_absent','attendance_unmarked','savings','principal','interest','fines','loans_disbursed','expected_net_cash','cash_count_status','counted_net_cash','cash_difference','cash_count_note','meeting_entries','start_hash','close_hash'],
      ...cashbook.rows.map(row => [row.date,row.id,row.present,row.absent,row.unmarked,row.savings,row.principal,row.interest,row.fines,row.loansGiven,row.expectedNetCash,row.countStatus,row.countedNetCash,row.difference,row.note,row.entryCount,row.startHash,row.closeHash])
    ];
    const file = new File(['\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')],
      (group.name + (group.sample ? '_SAMPLE' : '') + '_cashbook.csv').replace(/[^\p{L}\p{N}_-]+/gu, '_'),
      { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return <section className="card evidence-report">
    <div className="row wrap"><b>{report.summary.firstDate} – {report.summary.lastDate}</b></div>
    {group.sample && <p className="note warn">{rt('evidenceSample', lang)}</p>}
    <p>{rt('evidenceDisclaimer', lang)}</p>
    <p className="muted">{rt('cashbookPrivacy', lang)}</p>
    <dl>{evidenceRows(report.summary, lang).map(([key, value]) => <div key={key}><dt>{rt(key, lang)}</dt><dd>{value}</dd></div>)}</dl>
    <section className="panchasutra">
      <h3>{rt('panchasutraTitle', lang)}</h3>
      <p className="muted">{rt('panchasutraIntro', lang)}</p>
      <dl>
        <div><dt>{rt('panchasutraMeetings', lang)}</dt><dd>{report.summary.closedMeetings} · {report.summary.firstDate} – {report.summary.lastDate}<small>{rt('panchasutraGap', lang)}: {report.summary.meetingGapDays ? report.summary.meetingGapDays.min + '–' + report.summary.meetingGapDays.max + ' ' + rt('panchasutraDays', lang) : rt('panchasutraNotEnough', lang)}</small></dd></div>
        <div><dt>{rt('panchasutraSavings', lang)}</dt><dd>₹{inr(report.summary.flow.savings)} · {report.summary.counts.paidPresent}/{report.summary.counts.present}<small>{rt('panchasutraVoluntaryLimit', lang)}</small></dd></div>
        <div><dt>{rt('panchasutraLending', lang)}</dt><dd>{report.summary.loansDisbursedCount} · ₹{inr(report.summary.flow.loansGiven)}<small>{rt('outstanding', lang)}: ₹{inr(report.summary.loanBalance)}</small></dd></div>
        <div><dt>{rt('panchasutraRepayment', lang)}</dt><dd>₹{inr(report.summary.principalCollectedAgainstDue)} / ₹{inr(report.summary.principalDue)}<small>{rt('panchasutraMissed', lang)}: {report.summary.missedInstallments} · {rt('panchasutraAtRisk', lang)}: {report.summary.membersAtRisk}</small></dd></div>
        <div><dt>{rt('panchasutraBooks', lang)}</dt><dd>{rt('panchasutraVerified', lang)}<small>{rt(report.setupCovered ? 'panchasutraSetupCovered' : 'panchasutraLegacy', lang)} · {rt('evidenceAttendanceMarked', lang)}: {report.summary.counts.present + report.summary.counts.absent}/{report.summary.counts.present + report.summary.counts.absent + report.summary.counts.unmarked} · {rt('evidenceCashCounted', lang)}: {report.summary.cash.counted}/{report.summary.closedMeetings}</small></dd></div>
      </dl>
      <p className="muted">{rt('panchasutraNoScore', lang)} <a href="https://m.rbi.org.in/FinancialEducation/content/04SELFHELP20042018.pdf" target="_blank" rel="noreferrer">{rt('panchasutraSource', lang)}</a></p>
    </section>
    <p className="muted">{rt('evidenceNotes', lang)}</p>
    <p>{rt(report.setupCovered ? 'evidenceSetupCovered' : 'evidenceSetupLegacy', lang)}</p>
    <p className="muted evidence-head">{rt('evidenceHead', lang)}: <code>{report.head}</code></p>
    <div className="row wrap">
      <button type="button" className="secondary" onClick={() => onPrint(text)}>🖨 {rt('print', lang)}</button>
      <button type="button" className="secondary" disabled={!cashbook} onClick={downloadCashbook}>⬇ {rt('cashbookDownload', lang)}</button>
      <button type="button" className="secondary" onClick={async () => {
        const r = await shareText(rt('evidenceTitle', lang), text);
        setNotice(r === 'copied' ? rt('copied', lang) : '');
      }}>📤 {rt('share', lang)}</button>
    </div>
    {!cashbook && <p className="muted">{rt('cashbookOpen', lang)}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
