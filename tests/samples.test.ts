import { describe, expect, it } from 'vitest';
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseUtterance } from '../src/parser';
import { samplePhrase } from '../src/app/samples';
import type { Lang } from '../src/ledger';

const exp = { savings: 100, instalment: 1000, interest: 70, fine: 0 };
const langs: Lang[] = ['te', 'hi', 'en'];

describe('sample phrases', () => {
  for (const l of langs) {
    it(`${l}: every step is understood by the parser`, () => {
      expect(hasCmd(samplePhrase(l, 'rollcall', 0), 'present')).toBe(true);
      expect(hasCmd(samplePhrase(l, 'rollcall', 3), 'absent')).toBe(true);
      expect(parseUtterance(samplePhrase(l, 'turn-idle', 0, exp)).fields).toMatchObject({ savings: 100, instalment: 1000, interest: 70 });
      expect(hasCmd(samplePhrase(l, 'turn-idle', 1, exp), 'yes')).toBe(true);
      expect(hasCmd(samplePhrase(l, 'turn-confirm'), 'yes')).toBe(true);
      expect(hasCmd(samplePhrase(l, 'turn-saved'), 'next')).toBe(true);
      expect(parseLoanRequest(samplePhrase(l, 'loan-ask')).amount).toBe(10000);
      expect(parseMonths(samplePhrase(l, 'loan-months'))).toBe(10);
      expect(hasCmd(samplePhrase(l, 'loan-decide'), 'given')).toBe(true);
    });
  }
  it('leaves out fields that are zero', () => {
    expect(samplePhrase('en', 'turn-idle', 0, { ...exp, instalment: 0, interest: 0 })).toBe('savings 100');
  });
  it('loan-who returns the member name, which matches', () => {
    expect(matchName(samplePhrase('en', 'loan-who', 0, undefined, 'Lakshmi'), ['Lakshmi', 'Padma']).best).toBe('Lakshmi');
  });
});
