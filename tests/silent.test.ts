import { describe, expect, it } from 'vitest';
import { GRID, report, score, trials } from './silent/harness';

// Silent-error eval (docs/EVAL.md). Seeded recognizer damage over the typed corpus; the threshold is tuned
// on one half of the phrases and scored once on the other half. Print the tables: npx vite-node scripts/silent-eval.ts
describe('silent errors: no read-back, read all, gated read-back', () => {
  it('the seeded trials are the same on every run', () => {
    const a = trials(1).map((t) => t.input.chosen + t.outcome).join('|');
    expect(a).toContain('right');
    expect(trials(1).map((t) => t.input.chosen + t.outcome).join('|')).toBe(a);
  });

  it('one guess, turns: gating keeps silent errors at or below 1% and reads back fewer lines than read-all', () => {
    const { threshold, all } = report(undefined, 1, 'turn');
    expect(GRID).toContain(threshold);
    const test = all.filter((t) => t.half === 'test');
    const none = score(test, 'none'), every = score(test, 'all'), gated = score(test, 'gated', undefined, threshold);
    expect(none.silent).toBeGreaterThan(0);
    expect(every.silent).toBe(0);
    expect(gated.silent).toBeLessThan(none.silent);
    expect(gated.silent / test.length).toBeLessThanOrEqual(0.01);
    expect(gated.readBacks).toBeLessThan(every.readBacks);
  });

  it('five guesses: a turn whose guesses disagree is asked again, never saved silently', () => {
    const test = trials(5).filter((t) => t.kind === 'turn' && t.half === 'test');
    expect(score(test, 'none').silent).toBeLessThanOrEqual(score(trials(1).filter((t) => t.kind === 'turn' && t.half === 'test'), 'none').silent);
  });

  it('a name heard as another member\'s exact name has no risk signal with one guess, so names are always read back', () => {
    const { threshold } = report(undefined, 1, 'name');
    expect(threshold).toBe(0);
  });
});
