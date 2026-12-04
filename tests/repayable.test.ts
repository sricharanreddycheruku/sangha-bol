import { describe, it, expect } from 'vitest';
import { totalRepayable, instalmentFor } from '../src/ledger';

describe('total repayable before the loan vote', () => {
  it('adds monthly interest on the reducing balance', () => {
    // 10,000 over 10 months at 1%: interest 100 + 90 + ... + 10 = 550
    expect(totalRepayable(10000, 10, 0.01)).toBe(10550);
  });
  it('is the amount itself with no interest', () => {
    expect(totalRepayable(5000, 5, 0)).toBe(5000);
  });
  it('follows the rounded instalment and a short last month', () => {
    expect(instalmentFor(1000, 3)).toBe(330);
    // owed 1000, 670, 340, 10 at 2%: 20 + 13 + 7 + 0
    expect(totalRepayable(1000, 3, 0.02)).toBe(1040);
  });
});
