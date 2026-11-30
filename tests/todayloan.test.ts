import { describe, expect, it } from 'vitest';
import { expectedFor, giveLoan, withoutTodayLoans, type Entry, type Group, type MemberState } from '../src/ledger';

const g = { savingsAmount: 100, rate: 0.01 } as unknown as Group;
const loan = (member: string, amount: number, decision = 'given') => ({ member, values: { amount, months: 10, decision } }) as unknown as Entry;

describe('loan given today is not due today', () => {
  it('a new loan asks no instalment or interest at the same meeting', () => {
    const st: MemberState = giveLoan({ savingsTotal: 1600, loanOutstanding: 0, instalment: 0 }, 10000, 10);
    const exp = expectedFor(g, withoutTodayLoans(st, [loan('m8', 10000)], 'm8'));
    expect(exp).toEqual({ savings: 100, interest: 0, instalment: 0, fine: 0 });
  });

  it('an older loan with nothing given today is still due', () => {
    const st: MemberState = { savingsTotal: 3300, loanOutstanding: 7000, instalment: 1000 };
    expect(withoutTodayLoans(st, [], 'm2')).toBe(st);
    expect(expectedFor(g, withoutTodayLoans(st, [loan('m3', 5000)], 'm2'))).toEqual({ savings: 100, interest: 70, instalment: 1000, fine: 0 });
  });

  it('a refused loan changes nothing', () => {
    const st: MemberState = { savingsTotal: 3300, loanOutstanding: 7000, instalment: 1000 };
    expect(withoutTodayLoans(st, [loan('m2', 5000, 'refused')], 'm2')).toBe(st);
  });
});
