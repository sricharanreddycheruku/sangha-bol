// Writes docs/EVAL_HEADLINE.md: how often the rules parser gives a wrong value instead of asking again,
// over the typed turn, loan and number phrases of the four held-out sets, with a 95% Wilson interval.
// Run: npx vite-node scripts/eval-headline.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { parseLoanRequest, parseNumber, parseUtterance, setMemberNames, type Field } from '../src/parser';
import { sampleGroup } from '../src/sample';
import { wilson } from '../src/features/wilson';

type Row = { cat: string; l: string; say: string; [k: string]: any };
const sets = ['heldout/heldout.json', 'heldout2/heldout2.json', 'heldout3/heldout3.json', 'heldout4/heldout4.json'];
setMemberNames(sampleGroup().members.map((m) => m.name));
const sorted = (o: Record<string, number>) => JSON.stringify(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

type Verdict = 'right' | 'asked' | 'wrong';
function judge(r: Row): Verdict | null {
  if (r.cat === 'number') {
    const n = parseNumber(r.say);
    return n === null ? 'asked' : n === r.n ? 'right' : 'wrong';
  }
  if (r.cat === 'turn') {
    const p = parseUtterance(r.say, r.asked as Field | undefined);
    const f = { ...p.fields } as Record<string, number>;
    for (const c of p.corrections) if (c.field) f[c.field] = c.to;
    if (!Object.keys(f).length) return 'asked';
    return sorted(f) === sorted(r.fields) ? 'right' : 'wrong';
  }
  if (r.cat === 'loan') {
    const x = parseLoanRequest(r.say);
    if (x.amount === null) return 'asked';
    const ok = x.amount === r.amount && (r.months === undefined || x.months === r.months) && (r.purpose === undefined || x.purpose === r.purpose);
    return ok ? 'right' : 'wrong';
  }
  return null;
}

const tally: Record<Verdict, number> = { right: 0, asked: 0, wrong: 0 };
const per: Record<string, Record<Verdict, number>> = {};
for (const s of sets) {
  const rows = JSON.parse(readFileSync(new URL('../tests/' + s, import.meta.url), 'utf8')) as Row[];
  for (const r of rows) {
    const v = judge(r);
    if (!v) continue;
    tally[v]++;
    (per[r.cat] ??= { right: 0, asked: 0, wrong: 0 })[v]++;
  }
}
const n = tally.right + tally.asked + tally.wrong;
const pc = (x: number) => (100 * x).toFixed(1) + '%';
const w = wilson(tally.wrong, n);
const line = (k: string, t: Record<Verdict, number>) => `| ${k} | ${t.right + t.asked + t.wrong} | ${t.right} | ${t.asked} | ${t.wrong} |`;
const md = `# Headline: wrong value instead of asking

Source: the typed turn, loan and number phrases of the four held-out sets in \`tests/heldout*/\` (${n} phrases),
scored by the rules parser alone with the AI backup off. Regenerate with \`npx vite-node scripts/eval-headline.ts\`.

**${tally.wrong} of ${n} phrases (${pc(tally.wrong / n)}) gave a wrong value instead of asking again; 95% Wilson interval ${pc(w.lo)} to ${pc(w.hi)}.**

| Phrase kind | Phrases | Right | Asked again | Wrong value |
|---|---|---|---|---|
${Object.entries(per).map(([k, t]) => line(k, t)).join('\n')}
${line('all', tally)}

What this does and does not show:
- "Wrong value" is what the parser offers before the read-back. In the app every value is read back and the secretary
  confirms it, so a wrong value is saved only if she misses it; that second step is not measured here.
- Typed text, not speech. Parts of these sets were used to find parser bugs (see docs/EVAL.md), so the numbers are not all blind.
- The synthetic-voice audio test in docs/EVAL.md (160 clips) is separate. Real speakers and phone microphones are NOT VERIFIED YET.
`;
writeFileSync(new URL('../docs/EVAL_HEADLINE.md', import.meta.url), md);
console.log(md.split('\n').slice(5, 7).join('\n'));
