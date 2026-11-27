import { describe, expect, it } from 'vitest';
import { fmtPct, moneyText, setupOk } from '../src/app/setup';
import { sampleGroup } from '../src/sample';

describe('setup helpers', () => {
  it('keeps the rate precision', () => {
    expect(fmtPct(0.015)).toBe('1.5');
    expect(fmtPct(0.01)).toBe('1');
    expect(fmtPct(0.0125)).toBe('1.25');
  });
  it('typed money drops signs and letters', () => {
    expect(moneyText('-50')).toBe(50);
    expect(moneyText('abc')).toBe(0);
    expect(moneyText('1,200')).toBe(1200);
  });
  it('uses the same check as restore: no negative money', () => {
    const g = sampleGroup();
    expect(setupOk(g)).toBe(true);
    expect(setupOk({ ...g, members: [{ ...g.members[0], openingSavings: -5 }] })).toBe(false);
    expect(setupOk({ ...g, rate: -0.01 })).toBe(false);
  });
});
