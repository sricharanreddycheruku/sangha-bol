import { describe, expect, it } from 'vitest';
import { hasQuorum, loanSay, loanWarnings, quorumNeeded } from '../src/loanRules';

describe('new loan rules', () => {
  it('needs two thirds present: 14 members need 10', () => {
    expect(quorumNeeded(14)).toBe(10);
    expect(quorumNeeded(12)).toBe(8);
    expect(quorumNeeded(10)).toBe(7);
    expect(hasQuorum(9, 14)).toBe(false);
    expect(hasQuorum(10, 14)).toBe(true);
    expect(hasQuorum(0, 0)).toBe(false);
    expect(loanSay.noQuorum(9, 14).en).toBe('Only 9 of 14 are present. A loan needs at least 10 present.');
  });
  it('warns for 40,000 against 3,400 savings (the Round 1 example)', () => {
    const o = { amount: 40000, savings: 3400, owed: 0, cash: 60000 };
    expect(loanWarnings(o)).toEqual(['overSavings']);
    expect(loanSay.warn(loanWarnings(o), o).en).toBe('A loan of 40,000 is more than 4 times her savings of 3,400.');
  });
  it('4 times savings exactly is fine; an open loan and short cash are both said', () => {
    expect(loanWarnings({ amount: 13600, savings: 3400, owed: 0, cash: 20000 })).toEqual([]);
    const o = { amount: 5000, savings: 3400, owed: 2000, cash: 1200 };
    expect(loanWarnings(o)).toEqual(['openLoan', 'cashShort']);
    expect(loanSay.warn(loanWarnings(o), o).te).toContain('బ్యాంకు');
    expect(loanSay.warn(['cashShort'], { ...o, cash: -300 }).en).toContain('Only 0 is in hand');
  });
});
