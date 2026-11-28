import { tokenize, sumNumber } from '../parser';
import { countDigits } from './cash-count.mjs';

/** Accept one numeric phrase; never strip unrelated words, signs or a second
 * explicit amount to manufacture a value. All output is read back separately. */
export function parseCountAmount(text: string): number | null {
  const digits = countDigits(text);
  if (digits !== null) return digits;
  if (!text || /[-−–+%/]/.test(text)) return null;
  // If a raw digit transcript did not match the grouping grammar, do not let
  // fuzzy number parsing reinterpret it (including decimals and two amounts).
  if (/^[₹\s\d.,]+$/.test(text)) return null;
  const runs = text.match(/\d+/g) ?? [];
  if (runs.length > 1) return null;
  const tokens = tokenize(text);
  if (tokens.at(-1)?.t === 'cmd' && (tokens.at(-1) as { c: string }).c === 'rupee') tokens.pop();
  if (!tokens.length || tokens.some(k => k.t !== 'num' && k.t !== 'mult')) return null;
  const n = sumNumber(tokens);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
