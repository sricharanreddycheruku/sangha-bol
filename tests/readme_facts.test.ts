import { describe, expect, it } from 'vitest';
import readme from '../README.md?raw';
import evalDoc from '../docs/EVAL.md?raw';
import facts from '../docs/FACTS.md?raw';
import { ABOUT_FACTS } from '../src/about';
import { report, score } from './silent/harness';

// Numbers in README.md and docs/EVAL.md that come from the code, the corpus or docs/FACTS.md.
const corpus = import.meta.glob('./corpus/*.json', { eager: true, import: 'default' }) as Record<string, unknown[]>;
const pct = (a: number, b: number) => (100 * a / b).toFixed(1) + '%';

describe('README and EVAL numbers', () => {
  it('corpus size matches the corpus files', () => {
    const n = Object.values(corpus).reduce((s, l) => s + l.length, 0);
    expect(n).toBe(ABOUT_FACTS.corpus);
    expect(readme).toContain(`${n} of ${n} typed corpus phrases`);
  });

  it('held-out set 2 first run matches src/about.ts', () => {
    const h = ABOUT_FACTS.heldout2;
    expect(readme).toContain(`${h.first} of ${h.total} (${pct(h.first, h.total)}) on its first run`);
    expect(readme).toContain(`\`${h.first}/${h.total}\` (\`${pct(h.first, h.total)}\`)`);
  });

  it('silent-error numbers match the harness', () => {
    const { threshold, all } = report(undefined, 1, 'turn');
    const test = all.filter((t) => t.half === 'test');
    const none = score(test, 'none'), gated = score(test, 'gated', undefined, threshold);
    expect(gated.silent).toBe(0);
    expect(readme).toContain(`against ${none.silent} of ${test.length} with no read-back`);
    expect(evalDoc).toContain(`| all | ${test.length} |`);
    expect(evalDoc).toContain(`${none.silent} (${pct(none.silent, test.length)})`);
  });

  it('amount round-trip count matches tests/amounts_all.test.ts', () => {
    const n = new Set([...Array.from({ length: 1000 }, (_, i) => i + 1), ...Array.from({ length: Math.ceil(99000 / 211) }, (_, i) => 1001 + i * 211),
      1001, 1010, 1100, 9999, 10000, 10001, 11111, 25000, 50000, 99999, 100000]).size.toLocaleString('en-IN');
    for (const doc of [readme, evalDoc, facts]) expect(doc).toContain(`${n} amounts from Rs 1 to Rs 1,00,000`);
  });

  it('every sourced number in the README is in docs/FACTS.md', () => {
    for (const n of ['94.16 lakh', '10.03 crore', '4,36,372', '46,84,429', '64.1%', '57.5%', '15,229.40', '15%']) {
      expect(readme, n).toContain(n);
      expect(facts, n).toContain(n);
    }
  });

  it('each claim table row carries a label', () => {
    const rows = readme.split('\n## What problem it solves')[1].split('\n## Screenshots')[0]
      .split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Claim') && !l.startsWith('| Part') && !l.startsWith('| What goes') && !l.startsWith('| Step'));
    expect(rows.length).toBeGreaterThan(10);
    for (const r of rows) expect(r, r).toMatch(/Measured|Design \(not measured|Pilot target \(not yet run\)|Source \(/);
  });

  it('real use stays marked as not verified', () => {
    expect(readme).toContain('Real SHG use and real-phone accuracy: NOT VERIFIED YET');
    expect(readme).not.toMatch(/offline (Telugu )?speech recognition works/i);
  });
});
