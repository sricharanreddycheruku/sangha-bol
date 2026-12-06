import { describe, expect, it } from 'vitest';
import { backStep, fwdStep, resumeAt } from '../src/app/back';
import { replay, type Entry } from '../src/ledger';
import { sampleGroup } from '../src/sample';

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

describe('resume an open meeting', () => {
  const g = sampleGroup();
  let seq = 0;
  const e = (type: Entry['type'], member: string | null, values: Record<string, unknown>): Entry =>
    ({ id: 'e' + ++seq, seq, meetingId: 'm1', time: '2026-11-30T10:00:00Z', type, member, values, alternatives: [], chosenText: '', mode: 'voice', corrects: null, prevHash: '', hash: '' });
  const start = e('start', null, { date: '2026-11-30' });
  const mark = (ids: string[]) => ids.map((id) => e('attendance', id, { status: id === 'm2' ? 'absent' : 'present' }));
  const all = g.members.map((m) => m.id);
  const view = (log: Entry[]) => replay(g, log).meetings[0];
  const turn = (id: string) => e('turn', id, { savings: 100, principal: 0, interest: 0, fine: 0 });

  it('without a saved place: first unmarked name, then first member with no turn, then loans', () => {
    expect(resumeAt(g, view([start, ...mark(['m1', 'm2', 'm3'])]), null)).toEqual({ screen: 'rollcall', session: s('rollcall', 3) });
    const marked = [start, ...mark(all)];
    expect(resumeAt(g, view([...marked, turn('m1'), turn('m3')]), undefined)).toEqual({ screen: 'turn', session: s('turns', 2) });
    expect(resumeAt(g, view([...marked, ...all.filter((x) => x !== 'm2').map(turn)]), null)).toEqual({ screen: 'loan', session: s('loans', 0) });
  });
  it('keeps the saved place of this meeting, inside the queue, and ignores another meeting', () => {
    const marked = view([start, ...mark(all)]);
    expect(resumeAt(g, marked, s('turns', 4))).toEqual({ screen: 'turn', session: s('turns', 4) });
    expect(resumeAt(g, marked, s('turns', 99))).toEqual({ screen: 'turn', session: s('turns', 10) });
    expect(resumeAt(g, marked, s('close', 0))).toEqual({ screen: 'close', session: s('close', 0) });
    expect(resumeAt(g, marked, { meetingId: 'old', step: 'close', index: 0 })).toEqual({ screen: 'turn', session: s('turns', 0) });
  });
  it('a later step with names still unmarked goes back to the roll call', () => {
    expect(resumeAt(g, view([start, ...mark(['m1'])]), s('turns', 0))).toEqual({ screen: 'rollcall', session: s('rollcall', 1) });
  });
  it('a member who left the group is never called again', () => {
    const left = { m4: { exited: true } };
    expect(resumeAt(g, view([start, ...mark(['m1', 'm2', 'm3'])]), null, left)).toEqual({ screen: 'rollcall', session: s('rollcall', 4) });
    const rest = all.filter((x) => x !== 'm4');
    expect(resumeAt(g, view([start, ...mark(rest)]), s('turns', 0), left).screen).toBe('turn');
  });
});
