import './grade.css';
import { useMemo } from 'react';
import type { Entry, Group } from '../ledger';
import { groupGrade } from './grade';
import { defaultWatch, watchLine } from './defaultWatch';
import { more } from './moreStrings';

/** The indicative group grade with its three factors, and members with two or more missed or short instalments. */
export function GradeCard({ group, log, lang }: { group: Group; log: Entry[]; lang: string }) {
  const g = useMemo(() => groupGrade(group, log), [group, log]);
  const w = useMemo(() => defaultWatch(group, log), [group, log]);
  if (!g && !w.length) return null;
  const f = (v: number | null) => (v === null ? '–' : v + '%');
  return (
    <div className="card gradecard">
      {g && (
        <>
          <div className="lbl">{more('gradeTitle', lang)}</div>
          <p className="gradeline"><b className="gradeletter" data-grade={g.grade}>{more('gradeWord', lang)} {g.grade}</b></p>
          <ul className="gradefactors">
            <li><span>{more('facAtt', lang)}</span> <b>{f(g.attendance)}</b></li>
            <li><span>{more('facRepay', lang)}</span> <b>{g.repayment === null ? more('noData', lang) : f(g.repayment)}</b></li>
            <li><span>{more('facSave', lang)}</span> <b>{f(g.savings)}</b></li>
          </ul>
          <p className="muted">{more('gradeNote', lang)}</p>
        </>
      )}
      {w.length > 0 && <div className="note warn" role="alert" data-watch><b>{more('warnTitle', lang)}</b><div>{watchLine(w, lang)}</div></div>}
    </div>
  );
}
