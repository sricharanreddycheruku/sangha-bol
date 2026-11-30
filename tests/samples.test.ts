import { describe, expect, it } from 'vitest';
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseUtterance } from '../src/parser';
import { examples, samplePhrase } from '../src/app/samples';
import { parseBulkRoll } from '../src/rollcall';
import type { Lang } from '../src/ledger';

const exp = { savings: 100, instalment: 1000, interest: 70, fine: 0 };
const langs: Lang[] = ['te', 'hi', 'en', 'bn', 'mr', 'ta', 'kn', 'od', 'ml', 'gu'];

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
  for (const l of langs) {
    it(`${l}: the examples sheet phrases are understood too`, () => {
      const members = ['Lakshmi', 'Padma', 'Sita'].map((name, i) => ({ id: `m${i}`, name })) as never[];
      const roll = examples(l, 'rollcall', undefined, ['Padma']);
      expect(parseBulkRoll(roll[2], members)?.present).toHaveLength(3);
      expect(parseBulkRoll(roll[3], members)?.absent).toEqual(['m1']);
      expect(hasCmd(roll[4], 'repeat')).toBe(true);
      expect(hasCmd(examples(l, 'turn-saved')[2], 'balance')).toBe(true);
      const confirm = examples(l, 'turn-confirm');
      expect(hasCmd(confirm[1], 'no') && hasCmd(confirm[3], 'pause')).toBe(true);
      expect(parseLoanRequest(examples(l, 'loan-ask')[1])).toMatchObject({ amount: 5000, months: 6 });
      expect(parseLoanRequest(examples(l, 'loan-ask')[2]).amount).toBe(2000);
      expect(parseMonths(examples(l, 'loan-months')[1])).toBe(6);
      const decide = examples(l, 'loan-decide');
      expect(hasCmd(decide[1], 'nextmonth') && hasCmd(decide[2], 'refuse')).toBe(true);
    });
  }
  it('leaves out fields that are zero', () => {
    expect(samplePhrase('en', 'turn-idle', 0, { ...exp, instalment: 0, interest: 0 })).toBe('savings 100');
  });
  it('loan-who returns the member name, which matches', () => {
    expect(matchName(samplePhrase('en', 'loan-who', 0, undefined, 'Lakshmi'), ['Lakshmi', 'Padma']).best).toBe('Lakshmi');
  });
});
