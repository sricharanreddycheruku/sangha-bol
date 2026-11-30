// Writes docs/wispr-dictionary.csv: member names of the sample group and the Telugu and Hindi number and money
// words from the parser's table, in script and in English letters, for a secretary's Wispr Flow dictionary.
// Only the main spelling of each word is kept; the table's misheard spellings are left out.
// Run: npx vite-node scripts/wispr-pack.ts
import { writeFileSync } from 'node:fs';
import { DEFAULT_SYNONYMS } from '../src/parser';
import { sampleGroup } from '../src/sample';

const TELUGU = /[ఀ-౿]/;
const DEVANAGARI = /[ऀ-ॿ]/;
const LATIN = /^[a-z]+$/;

/** The Latin word that goes with words[i]. The table puts romanised Telugu after the script and romanised Hindi before it. */
function roman(words: string[], i: number, first: 'after' | 'before'): string {
  const after = words.slice(i + 1).find((w) => LATIN.test(w));
  const before = words.slice(0, i).reverse().find((w) => LATIN.test(w));
  return (first === 'after' ? after ?? before : before ?? after) ?? '';
}

const MEANING: Record<string, string> = { savings: 'savings', instalment: 'loan instalment', interest: 'interest', loan: 'loan', fine: 'fine' };

function rows(): string[][] {
  const out: string[][] = [['term', 'in English letters', 'meaning', 'language', 'kind']];
  for (const m of sampleGroup().members) out.push([m.name, m.name, 'member name', 'name', 'name']);
  for (const s of DEFAULT_SYNONYMS) {
    if (s.kind === 'cmd') continue;
    const meaning = s.kind === 'field' ? MEANING[s.key] ?? s.key : s.key;
    const kind = s.kind === 'field' ? 'money word' : 'number word';
    const te = s.words.findIndex((w) => TELUGU.test(w));
    if (te >= 0) out.push([s.words[te], roman(s.words, te, 'after'), meaning, 'te', kind]);
    const hi = s.words.findIndex((w) => DEVANAGARI.test(w));
    if (hi >= 0) out.push([s.words[hi], roman(s.words, hi, 'before'), meaning, 'hi', kind]);
  }
  return out;
}

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv = () => rows().map((r) => r.map(cell).join(',')).join('\n') + '\n';

writeFileSync(new URL('../docs/wispr-dictionary.csv', import.meta.url), csv());
console.log(`docs/wispr-dictionary.csv: ${rows().length - 1} terms`);
