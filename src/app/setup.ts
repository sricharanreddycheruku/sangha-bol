import { knownWord, normalise, parseUtterance } from '../parser';
import { isRollWord } from '../rollcall';
import { goodGroup } from '../validate';
import type { Group } from '../ledger';

/** Rate as shown to people: 0.015 gives "1.5", 0.01 gives "1" (no rounding to whole percent). */
export const fmtPct = (rate: number) => String(Math.round(rate * 10000) / 100);

/** The same check the restore uses, so setup cannot save books that restore would refuse. */
export const setupOk = (g: Group) => goodGroup(g);

/** Typed money field: digits only; anything else (a minus sign, letters) is dropped. */
export const moneyText = (v: string) => Number(v.replace(/[^0-9]/g, '')) || 0;

// words that join names in a list, besides commas and pauses
const JOIN = new Set(['and', 'aur', 'और', 'mariyu', 'మరియు', 'inka', 'ఇంకా', 'tatha', 'तथा']);

/**
 * Member names from one sentence: "Lakshmi, Sunitha and Padma". Commas, pauses (the recogniser joins them with a comma)
 * and "and", "మరియు", "और" separate names; a name of two words ("Lakshmi Devi") stays one name.
 */
export function splitNames(text: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  const end = () => { if (cur.length) out.push(cur.join(' ')); cur = []; };
  for (const w of normalise(text).split(' ').filter(Boolean)) {
    if (w === ',' || JOIN.has(w)) end(); else cur.push(w);
  }
  end();
  // "andaru vachharu Seetha tappa", "sare": a sentence or a command is not a name
  const isName = (n: string) => !/\d/.test(n) && n.split(' ').length <= 3 && !n.split(' ').some((w) => knownWord(w) || isRollWord(w));
  // a Latin name starts with a capital, as the recogniser writes it
  return out.filter(isName).map((n) => n.replace(/(^|\s)([a-z])/g, (_m, a, b) => a + b.toUpperCase()));
}

/** "savings 100 interest 1 percent": the savings amount and the monthly rate named in one sentence. */
export function setupFields(text: string): { savings?: number; rate?: number } {
  const p = parseUtterance(text);
  const out: { savings?: number; rate?: number } = {};
  if (p.fields.savings) out.savings = p.fields.savings;
  if (p.fields.interest) out.rate = p.fields.interest / 100;
  return out;
}
