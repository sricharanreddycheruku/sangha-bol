import { describe, expect, it } from 'vitest';
import type { Entry, Group } from '../src/ledger';
import { meetingCard, meetingCardLine } from '../src/reports/trial';

const g: Group = {
  name: 'Test', lang: 'en', savingsAmount: 100, rate: 0.01, absenceFine: 0,
  members: ['a', 'b', 'c'].map((id, i) => ({ id, name: id.toUpperCase(), code: 'M0' + i, openingSavings: 0, openingLoan: 0, instalment: 0 })),
};
const T0 = Date.parse('2026-11-01T10:00:00Z');
let n = 0;
const e = (secs: number, p: Partial<Entry>): Entry => ({
  id: 'e' + n++, seq: n, meetingId: 'm1', time: new Date(T0 + secs * 1000).toISOString(), type: 'turn', member: null, values: {},
  alternatives: [], chosenText: '', mode: 'voice', corrects: null, prevHash: '', hash: '', ...p,
});
const att = (secs: number, member: string, status: string, p: Partial<Entry> = {}) => e(secs, { type: 'attendance', member, values: { status }, ...p });
const turn = (secs: number, member: string, p: Partial<Entry> = {}) =>
  e(secs, { type: 'turn', member, values: { savings: 100, principal: 0, interest: 0, fine: 0, applied: 0, flags: [] }, ...p });

function build(): Entry[] {
  n = 0;
  return [
    e(0, { type: 'start', values: { date: '2026-11-01' } }),
    att(10, 'a', 'present'),
    att(20, 'b', 'present', { mode: 'keypad' }),
    att(30, 'c', 'absent', { values: { status: 'absent', via: 'text' } }),
    turn(120, 'a'),
    turn(300, 'b', { mode: 'keypad' }),
    e(720, { type: 'close', values: {} }),
  ];
}

describe('meetingCard', () => {
  it('counts minutes, taps and finished members from the log', () => {
    const c = meetingCard(g, build(), 'm1')!;
    expect(c).toEqual({ minutes: 12, taps: 3, done: 2, present: 2, complete: true });
    expect(meetingCardLine(c, 'en')).toBe('This meeting: 12 min, 3 taps, 2 of 2 members done, books complete');
    expect(meetingCardLine(c, 'te')).toContain('2 లో 2 మంది పూర్తి');
    expect(meetingCardLine(c, 'hi')).toContain('हिसाब पूरा');
  });

  it('is not complete while a member is unmarked or a turn is missing', () => {
    const log = build();
    expect(meetingCard(g, log.slice(0, -1), 'm1')!.complete).toBe(true);
    expect(meetingCard(g, log.filter((x) => x.member !== 'c'), 'm1')!.complete).toBe(false);
    const missing = meetingCard(g, log.filter((x) => !(x.type === 'turn' && x.member === 'b')), 'm1')!;
    expect(missing).toMatchObject({ done: 1, present: 2, complete: false });
    expect(meetingCardLine(missing, 'en')).toContain('1 of 2 members done, books not complete yet');
  });

  it('says under 1 min instead of 0 min', () => {
    const c = { minutes: 0, taps: 0, done: 0, present: 0, complete: false };
    expect(meetingCardLine(c, 'en')).toMatch(/^This meeting: under 1 min, /);
    expect(meetingCardLine(c, 'te')).toContain('1 నిమిషం లోపు');
    expect(meetingCardLine(c, 'hi')).toContain('1 मिनट से कम');
  });

  it('is null for a meeting that is not in the log', () => {
    expect(meetingCard(g, build(), 'nope')).toBeNull();
  });
});
