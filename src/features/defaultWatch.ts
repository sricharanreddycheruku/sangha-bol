// Early default warning: members whose last two or more instalments in a row were missed or short.
import type { Entry, Group } from '../ledger';
import { loanWalk } from '../reports/loans';
import { more, moreAll } from './moreStrings';
import type { Texts } from '../lang';

export const WATCH_AT = 2;
export interface Watch { memberId: string; name: string; count: number }

/**
 * From the loan walk: a missed instalment is no principal in a closed meeting (absent included), a short one is a
 * saved turn flagged instalment_short. Only the run up to the last closed meeting counts, so a member who has
 * caught up is not flagged for old misses.
 */
export function defaultWatch(g: Group, log: Entry[]): Watch[] {
  const { rows, lateRun } = loanWalk(g, log);
  return rows.filter((r) => r.balance > 0)
    .map((r) => ({ memberId: r.memberId, name: r.name, count: lateRun[r.memberId] ?? 0 }))
    .filter((w) => w.count >= WATCH_AT)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Said once at close: the names, in every language. */
export const watchSpoken = (w: Watch[]): Texts | null => (w.length ? moreAll('warnSay', { names: w.map((x) => `${x.name} (${x.count})`).join(', ') }) : null);
export const watchLine = (w: Watch[], lang: string): string => more('warnSay', lang, { names: w.map((x) => `${x.name} (${x.count})`).join(', ') });
