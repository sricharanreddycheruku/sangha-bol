import { describe, expect, it } from 'vitest';
import { ABOUT_FACTS } from '../src/about';
import { ABOUT } from '../src/screens/aboutText';

// The About screen quotes numbers; they must match the files they describe.
const corpusFiles = import.meta.glob('./corpus/*.json', { eager: true, import: 'default' }) as Record<string, unknown[]>;
const held2 = import.meta.glob('./heldout2/heldout2.json', { eager: true, import: 'default' }) as Record<string, unknown[]>;
const sources = import.meta.glob('./*.test.ts', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const raw = (path: string) => sources[path];

describe('About screen numbers', () => {
  it('corpus size is the number of phrases in tests/corpus', () => {
    const total = Object.values(corpusFiles).reduce((n: number, list) => n + list.length, 0);
    expect(ABOUT_FACTS.corpus).toBe(total);
  });
  it('the live check on About runs every evalStep-th phrase of each corpus file', () => {
    const slice = Object.values(corpusFiles).reduce((n: number, list) => n + Math.ceil(list.length / ABOUT_FACTS.evalStep), 0);
    expect(Number.isInteger(ABOUT_FACTS.evalStep) && ABOUT_FACTS.evalStep > 1).toBe(true);
    expect(slice).toBeGreaterThan(100);
  });
  it('held-out 2 size is the number of phrases in tests/heldout2', () => {
    expect(Object.values(held2)[0]).toHaveLength(ABOUT_FACTS.heldout2.total);
  });
  it('tamper test count is the number of tests in the tamper block', () => {
    const src = raw('./receipts.test.ts');
    const start = src.indexOf("describe('tamper tests'");
    expect(start).toBeGreaterThan(-1);
    const rest = src.slice(start + 1);
    const end = rest.search(/\ndescribe\(/);
    const block = end < 0 ? rest : rest.slice(0, end);
    expect(block.match(/^\s+it\(/gm)?.length).toBe(ABOUT_FACTS.tamperTests);
  });
  it('the accuracy floor quoted is the one the corpus test enforces', () => {
    expect(raw('./corpus.test.ts')).toContain(`toBeGreaterThanOrEqual(${ABOUT_FACTS.corpusFloor / 100})`);
  });
  it('every language shows the numbers and the same sections', () => {
    for (const l of ['te', 'hi', 'en'] as const) {
      const text = ABOUT[l].sections.flatMap((s) => s.body).join(' ');
      expect(text).toContain(String(ABOUT_FACTS.corpus));
      expect(text).toContain(`${ABOUT_FACTS.heldout2.first}/${ABOUT_FACTS.heldout2.total}`);
      expect(text).toContain(`${ABOUT_FACTS.heldout2.after}/${ABOUT_FACTS.heldout2.total}`);
      expect(text).toContain(`${ABOUT_FACTS.heldout2.now}/${ABOUT_FACTS.heldout2.total}`);
      expect(ABOUT[l].sections).toHaveLength(ABOUT.en.sections.length);
      expect(ABOUT[l].sections.filter((s) => s.unchecked)).toHaveLength(1);
    }
  });
  it('says which voice service gets the audio, with and without the Sarvam key', () => {
    for (const l of ['te', 'hi', 'en'] as const) {
      const text = ABOUT[l].sections[1].body.join(' ');
      expect(text).toContain('Sarvam');
      expect(text).toContain('Google');
      expect(text).toContain('Microsoft');
    }
    expect(ABOUT.en.sections[1].body.join(' ')).not.toMatch(/no keys|no network calls/i);
  });
});
