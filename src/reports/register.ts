import { replay, type Entry, type Group } from '../ledger';

/** One cell of the register: savings paid at that meeting, or null; ✕ absent and unpaid, ! less than due. */
export interface RegCell { savings: number | null; mark: '' | '!' | '✕' }
export interface RegRow { memberId: string; name: string; cells: RegCell[]; saved: number; total: number }
export interface Register { dates: string[]; rows: RegRow[]; totals: number[]; due: number }

/**
 * The paper savings register a CRP audits: members down the side, meetings across the top, savings paid in each
 * cell, how many meetings she saved in, and her total for these meetings. Built from the same replay as every report.
 */
export function savingsRegister(g: Group, log: Entry[]): Register {
  const { meetings } = replay(g, log);
  const rows = g.members.map((m) => {
    const cells: RegCell[] = meetings.map((M) => {
      const v = M.turns[m.id]?.values;
      const savings = v ? Number(v.savings) || 0 : null;
      const mark = savings === null ? (M.attendance[m.id] === 'absent' ? '✕' : '') : savings < g.savingsAmount ? '!' : '';
      return { savings, mark };
    });
    return { memberId: m.id, name: m.name, cells, saved: cells.filter((c) => (c.savings ?? 0) > 0).length, total: cells.reduce((s, c) => s + (c.savings ?? 0), 0) };
  });
  return { dates: meetings.map((M) => M.date), rows, totals: meetings.map((M) => M.totals.savings), due: g.savingsAmount };
}
