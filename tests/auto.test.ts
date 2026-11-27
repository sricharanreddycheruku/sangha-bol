import { describe, expect, it } from 'vitest';
import { newAuto, canAutoStart, newMember, tapped, byHand, autoError, oneShot, MAX_MISSES } from '../src/app/auto';

describe('hands-free state', () => {
  it('typed or keypad entry keeps it off across members until a Talk tap', () => {
    const a = newAuto();
    byHand(a);
    expect(canAutoStart(a)).toBe(false);
    newMember(a);
    expect(canAutoStart(a)).toBe(false);
    newMember(a);
    expect(canAutoStart(a)).toBe(false);
    tapped(a);
    expect(canAutoStart(a)).toBe(true);
  });

  it('a miss-based stop is lifted by the next member', () => {
    const a = newAuto();
    a.off = true;
    expect(canAutoStart(a)).toBe(false);
    newMember(a);
    expect(canAutoStart(a)).toBe(true);
  });

  it('silence retries once and stops at the second empty listen', () => {
    const a = newAuto();
    expect(autoError(a, 'no-speech')).toBe('retry');
    expect(autoError(a, 'no-speech')).toBe('quiet');
    expect(a.off).toBe(true);
    expect(MAX_MISSES).toBe(2);
  });

  it('a refused auto start goes quiet, no banner, and leaves manual untouched', () => {
    for (const e of ['not-allowed', 'other']) {
      const a = newAuto();
      expect(autoError(a, e)).toBe('quiet');
      expect(a.off).toBe(true);
      expect(a.manual).toBe(false);
    }
  });

  it('network and unsupported are still reported', () => {
    expect(autoError(newAuto(), 'network')).toBe('report');
    expect(autoError(newAuto(), 'unsupported')).toBe('report');
  });

  it('a save goes through once until the next read-back', () => {
    const s = oneShot();
    expect(s.take()).toBe(true);
    expect(s.take()).toBe(false);
    s.reset();
    expect(s.take()).toBe(true);
  });
});
