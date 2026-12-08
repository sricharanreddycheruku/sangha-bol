import { describe, expect, it } from 'vitest';
import { hasCmd, parseLoanRequest, parseUtterance } from '../src/parser';
import { closesLoan, saysNo } from '../src/screens/turnLogic';

describe('the loan term is never added to the amount', () => {
  for (const [t, loan] of [['loan 20000 12 months', 20000], ['padma loan 10000 10 nelalu', 10000], ['appu padi vela padi nelalu', 10000], ['appu 5000 oka samvatsaram', 5000], ['appu 20000 lo 12 nelalu vaddi okka rupayi', 20000]] as const) {
    it(t, () => { expect(parseUtterance(t).fields.loan).toBe(loan); });
  }
  it('the request still keeps the term', () => { expect(parseLoanRequest('loan 20000 12 months')).toMatchObject({ amount: 20000, months: 12 }); });
  it('a loan with no term is unchanged', () => { expect(parseUtterance('appu 500 nela').fields.loan).toBe(500); });
  it('a part payment is still a part payment', () => { expect(parseUtterance('savings 1000 lo 500').fields.savings).toBe(500); });
});

describe('a harmless no-word on its own', () => {
  it('"savings 200 no change" is not a yes', () => { expect(hasCmd('savings 200 no change', 'yes')).toBe(false); });
  it('"marpu ledu kaani savings 300" is a correction', () => { expect(parseUtterance('marpu ledu kaani savings 300').fields.savings).toBe(300); expect(hasCmd('marpu ledu kaani savings 300', 'yes')).toBe(false); });
  it('a plain no is still a no', () => { for (const t of ['no', 'nahi', 'కాదు', 'kaadu']) expect(saysNo(t)).toBe(true); });
  it('kisti words never close a loan, a whole-loan word still does', () => {
    expect(closesLoan('appu kisti motham kattindi')).toBe(false);
    expect(closesLoan('appu motham kattesindi')).toBe(true);
  });
});
