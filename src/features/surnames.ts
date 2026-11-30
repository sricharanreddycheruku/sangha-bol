// P2-21: two members with the same first name are told apart by surname when the name is matched.
import { matchName } from '../parser';

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const firstOf = (s: string) => (words(s)[0] ?? '').toLowerCase();

/** First names (lower case) shared by two or more members. */
export function sharedFirstNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  for (const n of names) seen.set(firstOf(n), (seen.get(firstOf(n)) ?? 0) + 1);
  return [...seen].filter(([k, c]) => k && c > 1).map(([k]) => k);
}

export interface Pick { best: string | null; /** the candidates when she must say more */ ask: string[] }

/**
 * Member for what was heard. A shared first name alone is never guessed: it returns the members
 * with that name; with the surname said too it returns the one match.
 */
export function pickMember(heard: string, names: string[]): Pick {
  const r = matchName(heard, names);
  const shared = new Set(sharedFirstNames(names));
  const spoken = words(heard.toLowerCase().replace(/[.,?!]/g, ' '));
  if (r.best && !shared.has(firstOf(r.best))) return { best: r.best, ask: [] };
  // the surname part of each candidate with the same first name, matched against the extra words
  const first = r.best ? firstOf(r.best) : r.close.length ? firstOf(r.close[0]) : '';
  const same = names.filter((n) => firstOf(n) === first);
  if (!first || same.length < 2) return r.best ? { best: r.best, ask: [] } : { best: null, ask: r.close };
  const hit = same.filter((n) => words(n).slice(1).some((p) => spoken.includes(p.toLowerCase())));
  if (hit.length === 1) return { best: hit[0], ask: [] };
  return { best: null, ask: hit.length ? hit : same };
}
