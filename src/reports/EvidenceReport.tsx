import { useMemo, useState } from 'react';
import type { Ctx } from '../app/ctx';
import { closedEvidence, evidenceRows, evidenceText } from './evidence-report';
import { shareText } from './minutes';
import { rt } from './strings';

export default function EvidenceReport({ ctx, checked, onPrint }: { ctx: Ctx; checked: boolean; onPrint(text: string): void }) {
  const { group, log, lang } = ctx;
  const report = useMemo(() => checked ? closedEvidence(group, log) : null, [checked, group, log]);
  const [notice, setNotice] = useState('');
  if (!checked) return <p className="muted">{rt('evidenceNeedsCheck', lang)}</p>;
  if (!report) return <p className="muted">{rt('evidenceEmpty', lang)}</p>;
  const text = evidenceText(group, report, lang);
  return <section className="card evidence-report">
    <div className="row wrap"><b>{report.summary.firstDate} – {report.summary.lastDate}</b></div>
    {group.sample && <p className="note warn">{rt('evidenceSample', lang)}</p>}
    <p>{rt('evidenceDisclaimer', lang)}</p>
    <dl>{evidenceRows(report.summary, lang).map(([key, value]) => <div key={key}><dt>{rt(key, lang)}</dt><dd>{value}</dd></div>)}</dl>
    <p className="muted">{rt('evidenceNotes', lang)}</p>
    <p>{rt(report.setupCovered ? 'evidenceSetupCovered' : 'evidenceSetupLegacy', lang)}</p>
    <p className="muted evidence-head">{rt('evidenceHead', lang)}: <code>{report.head}</code></p>
    <div className="row wrap">
      <button type="button" className="secondary" onClick={() => onPrint(text)}>🖨 {rt('print', lang)}</button>
      <button type="button" className="secondary" onClick={async () => {
        const r = await shareText(rt('evidenceTitle', lang), text);
        setNotice(r === 'copied' ? rt('copied', lang) : '');
      }}>📤 {rt('share', lang)}</button>
    </div>
    {notice && <p role="status">{notice}</p>}
  </section>;
}
