import { replay, type Entry, type Group } from '../ledger';

export interface ShareRow { memberId: string; name: string; savings: number; share: number; total: number }
export interface ShareOut { income: number; savings: number; rows: ShareRow[] }

/**
 * Year-end share-out: interest and fines the group earned (as recorded here) are split in
 * proportion to each member's savings. Whole rupees; the leftover rupees go to the largest
 * fractions so the shares add up to the income exactly.
 */
export function shareOut(g: Group, log: Entry[]): ShareOut {
  const { members, meetings } = replay(g, log);
  const income = meetings.reduce((s, M) => s + M.totals.interest + M.totals.fines, 0);
  const list = g.members.map((m) => ({ memberId: m.id, name: m.name, savings: Math.max(0, members[m.id]?.savingsTotal ?? 0) }));
  const savings = list.reduce((s, r) => s + r.savings, 0);
  const exact = list.map((r) => (savings > 0 ? (income * r.savings) / savings : 0));
  const share = exact.map(Math.floor);
  let left = savings > 0 ? income - share.reduce((s, x) => s + x, 0) : 0;
  for (const i of exact.map((x, i) => i).sort((a, b) => (exact[b] - share[b]) - (exact[a] - share[a]))) {
    if (left <= 0) break;
    share[i]++; left--;
  }
  return { income, savings, rows: list.map((r, i) => ({ ...r, share: share[i], total: r.savings + share[i] })) };
}
