import { describe, expect, it } from 'vitest';
import { hasCmd, isLoanRequest, matchName, parseLoanRequest, parseMonths, parseUtterance } from '../src/parser';

const names = ['Saraswathi', 'Lakshmi', 'Fathima', 'Padma'];

describe('card phrases said during a turn', () => {
  it('close words are commands with no amount and no name', () => {
    for (const x of ['meeting mugimpu', 'meeting mugiddam', 'close the meeting', 'meeting band karo', 'मीटिंग खत्म करो', 'మీటింగ్ ముగింపు', 'మీటింగ్ ముగిద్దాం']) {
      const p = parseUtterance(x);
      expect(hasCmd(x, 'close'), x).toBe(true);
      expect(Object.keys(p.fields).length + p.loose.length + p.corrections.length, x).toBe(0);
    }
  });

  it('send the file is the export command, never a member', () => {
    for (const x of ['send the file', 'send file', 'फाइल भेजो', 'फ़ाइल भेजो', 'file pampu', 'file pampandi']) {
      expect(hasCmd(x, 'sendfile'), x).toBe(true);
      expect(matchName(parseUtterance(x).words.join(' '), names).best, x).toBeNull();
    }
  });

  it('a loan for the member on screen keeps amount and purpose, and months are never money', () => {
    for (const x of ['naaku padi vela appu kavali, mekala kosam', 'నాకు పది వేలు అప్పు కావాలి మేకల కోసం', 'मुझे दस हज़ार कर्ज चाहिए, बकरियों के लिए', 'I need a loan of 10,000 for goats']) {
      expect(isLoanRequest(x), x).toBe(true);
      expect(parseLoanRequest(x), x).toMatchObject({ amount: 10000, purpose: 'goats' });
    }
    expect(isLoanRequest('mujhe das hazaar karz chahiye')).toBe(true);
    for (const x of ['padi nelalu', 'दस महीने', '10 months', 'ten months']) expect(parseMonths(x), x).toBe(10);
  });
});
