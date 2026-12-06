// An indicative A/B/C grade for the group, in the style of the NABARD SHG rating: attendance, repayment on time and
// savings regularity over the closed meetings. Every number comes from replay() and the loan walk; this is not an official rating.
import { replay, type Entry, type Group, type TurnValues } from '../ledger';
import { loanWalk } from '../reports/loans';

export type Grade = 'A' | 'B' | 'C';
export interface GroupGrade {
  grade: Grade;
  /** closed meetings the grade is drawn from */
  meetings: number;
  /** whole percents; repayment is null while no instalment has fallen due */
  attendance: number;
  repayment: number | null;
  savings: number;
}

/** The lowest factor sets the grade: 90 and above is A, 75 and above is B, below that C. */
export const GRADE_A = 90, GRADE_B = 75;

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

export const gradeOf = (factors: number[]): Grade => {
  const low = Math.min(...factors);
  return low >= GRADE_A ? 'A' : low >= GRADE_B ? 'B' : 'C';
};

/** Null until a meeting has been closed. */
export function groupGrade(g: Group, log: Entry[]): GroupGrade | null {
  const closed = replay(g, log).meetings.filter((m) => m.locked);
  if (!closed.length || !g.members.length) return null;
  // a member counts from the meetings where she was marked, so one who joined later does not pull the grade down
  let slots = 0, present = 0, regular = 0;
  for (const M of closed) {
    present += M.totals.present;
    for (const m of g.members) {
      if (!M.attendance[m.id]) continue;
      slots++;
      const t = M.turns[m.id];
      if (t && (t.values as unknown as TurnValues).savings >= g.savingsAmount) regular++;
    }
  }
  if (!slots) return null;
  const { due, got } = loanWalk(g, log);
  const attendance = pct(present, slots), savings = pct(regular, slots), repayment = due > 0 ? pct(got, due) : null;
  return { grade: gradeOf(repayment === null ? [attendance, savings] : [attendance, repayment, savings]), meetings: closed.length, attendance, repayment, savings };
}
