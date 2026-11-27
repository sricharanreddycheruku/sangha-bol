import { describe, expect, it } from 'vitest';
import { backStep, fwdStep } from '../src/app/back';

const s = (step: 'rollcall' | 'turns' | 'loans' | 'close', index: number) => ({ meetingId: 'm1', step, index });

describe('back on meeting steps', () => {
  it('turns go to the previous member, the first one back to roll call', () => {
    expect(backStep('turn', s('turns', 3), 'm1', 5)).toEqual({ screen: 'turn', session: s('turns', 2) });
    expect(backStep('turn', s('turns', 0), 'm1', 5)).toEqual({ screen: 'rollcall', session: s('rollcall', 0) });
  });
  it('loans go to the last member, close to loans, roll call home', () => {
    expect(backStep('loan', s('loans', 0), 'm1', 5)).toEqual({ screen: 'turn', session: s('turns', 4) });
    expect(backStep('close', s('close', 0), 'm1', 5)).toEqual({ screen: 'loan', session: s('loans', 0) });
    expect(backStep('rollcall', s('rollcall', 2), 'm1', 5)).toEqual({ screen: 'home', session: s('rollcall', 2) });
  });
  it('next goes to the next member, saved or not, then loans and close', () => {
    expect(fwdStep('turn', s('turns', 2), 'm1', 5, true)).toEqual({ screen: 'turn', session: s('turns', 3) });
    expect(fwdStep('turn', s('turns', 4), 'm1', 5, true)).toEqual({ screen: 'loan', session: s('loans', 0) });
    expect(fwdStep('loan', s('loans', 0), 'm1', 5, true)).toEqual({ screen: 'close', session: s('close', 0) });
    expect(fwdStep('close', s('close', 0), 'm1', 5, true)).toBeNull();
  });
  it('roll call goes on to turns only when every name is marked', () => {
    expect(fwdStep('rollcall', s('rollcall', 3), 'm1', 5, false)).toBeNull();
    expect(fwdStep('rollcall', s('rollcall', 3), 'm1', 5, true)).toEqual({ screen: 'turn', session: s('turns', 0) });
  });
});
