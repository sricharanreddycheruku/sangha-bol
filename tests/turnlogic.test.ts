import { describe, it, expect } from 'vitest';
import { applyUtterance, amountsOf, overpayOf } from '../src/screens/turnLogic';
import { chooseAlternative, hasCmd } from '../src/parser';

const CH = [{ f: 'savings', pf: 'savings' }, { f: 'principal', pf: 'instalment' }, { f: 'interest', pf: 'interest' }, { f: 'fine', pf: 'fine' }] as const;
const due = { savings: 100, principal: 1000, interest: 20, fine: 0 };
const run = (say: string) => {
  const p = chooseAlternative([say], {}).parsed;
  return applyUtterance(due, p.fields, p.corrections, [...CH]);
};

describe('turn correction (review #5)', () => {
  it('applies every named field, then the correction to its own field', () => {
    const r = run('savings 50 instalment 300 interest 20 no 30');
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect([r.h.savings, r.h.principal, r.h.interest]).toEqual([50, 300, 30]);
  });
  it('asks on a tie', () => {
    const r = applyUtterance({ ...due, principal: 100 }, {}, [{ from: 100, to: 200 }], [...CH]);
    expect(r.kind).toBe('tie');
    if (r.kind === 'tie') expect(r.options.map((o) => o.f)).toEqual(['savings', 'principal']);
  });
  it('a single holder of the old amount is corrected', () => {
    const r = applyUtterance(due, {}, [{ from: 1000, to: 800 }], [...CH]);
    expect(r.kind === 'ok' && r.h.principal).toBe(800);
  });
  it('says no match and changes nothing', () => {
    const r = run('999 kaadu 200');
    expect(r.kind).toBe('nomatch');
  });
  it('refusal words are never a give', () => {
    for (const w of ['do not give', "don't give", 'వద్దు', 'न दें', "Don't give", 'ivvoddu']) {
      expect(hasCmd(w, 'refuse'), w).toBe(true);
      expect(hasCmd(w, 'given'), w).toBe(false);
    }
    for (const w of ['ఇవ్వండి', 'दें', 'Give']) expect(hasCmd(w, 'given'), w).toBe(true);
  });
});

describe('turn save guards (review fixes)', () => {
  it('a correction is built from the amounts only', () => {
    const old = { savings: 100, principal: 500, interest: 20, fine: 0, via: 'text', flags: ['typed'], applied: 500, expected: { savings: 100 } };
    expect(amountsOf(old)).toEqual({ savings: 100, principal: 500, interest: 20, fine: 0 });
  });
  it('principal above what is owed is an overpayment', () => {
    expect(overpayOf(600, 500)).toBe(100);
    expect(overpayOf(500, 500)).toBe(0);
    expect(overpayOf(100, 0)).toBe(100);
  });
});
