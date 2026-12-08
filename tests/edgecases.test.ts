import { describe, expect, it } from 'vitest';
import { awayKind, namedIn } from '../src/screens/turnLogic';
import { parseLoanRequest, parseLoanSentence, parseMonths, parseNumber } from '../src/parser';
import { loanFor } from '../src/loanIntent';
import { evT } from '../src/features/eventStrings';
import { LANGS } from '../src/lang';
import { sampleGroup } from '../src/sample';

const NAMES = sampleGroup().members.map((m) => m.name);
const without = (...x: string[]) => NAMES.filter((n) => !x.includes(n));

describe('a member who is not here is named', () => {
  const loanAsks = ['Padma needs a loan of 5000', 'पद्मा को पाँच हज़ार का कर्ज़ चाहिए', 'పద్మకి ఐదు వేలు అప్పు కావాలి', 'Padma ko paanch hazaar ka karz chahiye', 'padma ki aidu velu appu kavali'];
  it('a loan for an absent member names her, not a present member who sounds alike', () => {
    for (const s of loanAsks) {
      expect(parseLoanSentence(s, NAMES).name, s).toBe('Padma');
      expect(loanFor(s, NAMES), s).toBe('Padma');
      expect(parseLoanSentence(s, NAMES).amount, s).toBe(5000);
    }
  });
  it('where she is: here, absent, gone home early or out of the group', () => {
    const M = { attendance: { a: 'present', b: 'absent', c: 'present' } as Record<string, string>, left: { c: '10:00' } };
    expect(awayKind(M, 'a', false)).toBe('here');
    expect(awayKind(M, 'b', false)).toBe('absent');
    expect(awayKind(M, 'c', false)).toBe('left');
    expect(awayKind(M, 'a', true)).toBe('gone');
    // not on today's roll at all counts as absent
    expect(awayKind(M, 'z', false)).toBe('absent');
  });
  it('a payment line names a member who left the group instead of a present one', () => {
    expect(namedIn('Padma savings 100', without('Padma'), [], ['Padma'])).toEqual({ kind: 'gone', name: 'Padma' });
    expect(namedIn('Padma savings 100', without('Padma'), ['Padma'])).toEqual({ kind: 'absent', name: 'Padma' });
    expect(namedIn('Fathima savings 100', without('Padma'), ['Padma'])).toEqual({ kind: 'present', name: 'Fathima' });
  });
  it('the absent, gone and gone-home lines name her in every language', () => {
    for (const k of ['absentAsk', 'goneAsk', 'leftAway'] as const) {
      const t = evT(k, { name: 'Padma' });
      for (const l of LANGS) expect(t[l], `${k} ${l}`).toContain('Padma');
    }
  });
});

describe('numbers, terms and purposes agree across te, hi and en', () => {
  it('the same amount in words, digits and mixed scripts', () => {
    for (const s of ['two thousand five hundred', 'రెండు వేల ఐదు వందలు', 'दो हज़ार पाँच सौ', 'rendu vela aidu vandalu', 'do hazaar paanch sau', 'ढाई हज़ार', 'రెండున్నర వేలు', '2 వేల 500', 'दो हजार 500', '२५००'])
      expect(parseNumber(s), s).toBe(2500);
  });
  it('the amount said again with the months is not part of the term', () => {
    for (const s of ['పది వేలు పది నెలలకు', 'दस हज़ार दस महीने', 'ten thousand for ten months', 'padi vela padi nelalu'])
      expect(parseMonths(s), s).toBe(10);
    // a bare number still answers "how many months?"
    expect(parseMonths('పన్నెండు')).toBe(12);
    expect(parseMonths('बारह')).toBe(12);
    expect(parseMonths('6 months 2 percent')).toBe(6);
    expect(parseMonths('10, 12 months')).toBeNull();
  });
  it('school fees is education in every language', () => {
    for (const s of ['Lakshmi requires 5000 for school fees', 'लक्ष्मी को स्कूल फीस के लिए पाँच हज़ार चाहिए', 'లక్ష్మికి స్కూల్ ఫీజు కోసం ఐదు వేలు కావాలి'])
      expect(parseLoanRequest(s).purpose, s).toBe('education');
  });
  it('a verb before "for" is not taken as the purpose', () => {
    expect(parseLoanRequest('Lakshmi needs 10000 for 10 months')).toEqual({ amount: 10000, purpose: '', months: 10 });
  });
  it('a year and a half as one Telugu word is 18 months', () => {
    expect(parseMonths('ఏడాదిన్నర')).toBe(18);
    expect(parseMonths('పది వేలు ఏడాదిన్నర')).toBe(18);
    expect(parseMonths('डेढ़ साल')).toBe(18);
    expect(parseLoanSentence('లక్ష్మి కి పది వేలు ఏడాదిన్నర', ['Lakshmi']).months).toBe(18);
  });
});
