import { describe, expect, it } from 'vitest';
import type { Entry, Group } from '../src/ledger';
import { meetingStats, summarizeTrials, trialLine } from '../src/reports/trial';

const g: Group = {
  name: 'Test', lang: 'en', savingsAmount: 100, rate: 0.01, absenceFine: 0,
  members: ['a', 'b', 'c', 'd'].map((id, i) => ({ id, name: id.toUpperCase(), code: 'M0' + i, openingSavings: 0, openingLoan: 0, instalment: 0 })),
};
const T0 = Date.parse('2026-11-01T10:00:00Z');
let n = 0;
const e = (meetingId: string, secs: number, p: Partial<Entry>): Entry => ({
  id: 'e' + n++, seq: n, meetingId, time: new Date(T0 + secs * 1000).toISOString(), type: 'turn', member: null, values: {},
  alternatives: [], chosenText: '', mode: 'voice', corrects: null, prevHash: '', hash: '', ...p,
});
const att = (m: string, secs: number, member: string, status: string, p: Partial<Entry> = {}) => e(m, secs, { type: 'attendance', member, values: { status }, ...p });
const turn = (m: string, secs: number, member: string, p: Partial<Entry> = {}) =>
  e(m, secs, { type: 'turn', member, values: { savings: 100, principal: 0, interest: 0, fine: 0, applied: 0, flags: [], ...(p.values ?? {}) }, ...p, });

function build(): Entry[] {
  n = 0;
  const first = [e('m1', 0, { type: 'start', values: { date: '2026-10-01' } })];
  const t = turn('m2', 150, 'c', { mode: 'keypad' });
  return [
    ...first,
    e('m2', 0, { type: 'start', values: { date: '2026-11-01' } }),
    att('m2', 5, 'a', 'present'),
    att('m2', 10, 'b', 'present', { values: { status: 'present', via: 'text' } }),
    att('m2', 15, 'c', 'present'),
    att('m2', 20, 'd', 'absent', { mode: 'keypad' }),
    turn('m2', 60, 'a', { alternatives: ['sare', 'sarey'], chosenText: 'sare' }),
    turn('m2', 100, 'b', { values: { via: 'text' } as never, alternatives: ['x', 'sare'], chosenText: 'sare' }),
    t,
    turn('m2', 200, 'c', { corrects: t.id }),
  ];
}

describe('meetingStats', () => {
  it('counts every number of an unclosed meeting', () => {
    const s = meetingStats(g, build(), 'm2')!;
    expect(s).toMatchObject({
      number: 2, sample: false, closed: false, minutes: 3, members: 4, present: 3, turnsSaved: 3,
      entries: 8, voice: 4, keypad: 2, typed: 2, voicePct: 50, typedPct: 25, corrections: 1, secondGuess: 1, medianSecs: 45,
    });
  });
  it('ends at the close entry when the meeting is closed', () => {
    const log = [...build(), e('m2', 300, { type: 'close', values: {} })];
    const s = meetingStats(g, log, 'm2')!;
    expect(s.closed).toBe(true);
    expect(s.minutes).toBe(5);
    expect(s.entries).toBe(8);
  });
  it('labels the sample group', () => {
    expect(meetingStats({ ...g, sample: true }, build(), 'm2')!.sample).toBe(true);
  });
  it('has no median with fewer than two turns, and null for an unknown meeting', () => {
    const log = build().filter((x) => x.type !== 'turn');
    expect(meetingStats(g, log, 'm2')!.medianSecs).toBeNull();
    expect(meetingStats(g, log, 'nope')).toBeNull();
  });
  it('old entries without via count as voice', () => {
    const s = meetingStats(g, [e('m1', 0, { type: 'start', values: { date: 'x' } }), att('m1', 30, 'a', 'present')], 'm1')!;
    expect(s).toMatchObject({ voice: 1, typed: 0, keypad: 0, voicePct: 100, minutes: 1 });
  });
  it('a meeting dictated into the typed box has its own share, not 0% by voice alone', () => {
    const typed = { ...att('m1', 30, 'a', 'present'), values: { status: 'present', via: 'text' } } as Entry;
    const s = meetingStats(g, [e('m1', 0, { type: 'start', values: { date: 'x' } }), typed], 'm1')!;
    expect(s).toMatchObject({ voice: 0, typed: 1, voicePct: 0, typedPct: 100 });
  });
});

describe('trialLine', () => {
  it('writes one plain line', () => {
    const s = meetingStats(g, build(), 'm2')!;
    expect(trialLine(s, 'en')).toBe('Meeting 2: 3 min, 4 members, 3 present, 8 entries, 50% by voice, 2 keypad, 2 typed, 1 correction, median 45 s per member');
  });
  it('marks the sample group', () => {
    const s = meetingStats({ ...g, sample: true }, build(), 'm2')!;
    expect(trialLine(s, 'en').startsWith('Meeting 2 (sample): ')).toBe(true);
  });
});

describe('summarizeTrials', () => {
  const closed = () => [...build(), e('m2', 300, { type: 'close', values: {} })];
  it('is all zero for no backups', () => {
    expect(summarizeTrials([])).toEqual({
      backups: 0, meetings: 0, skipped: [], minutes: 0, entries: 0, voice: 0, keypad: 0, typed: 0,
      voicePct: 0, corrections: 0, secondGuess: 0, medianSecs: null, rows: [],
    });
  });
  it('skips the sample group and unclosed meetings, with the reason', () => {
    const s = summarizeTrials([{ group: { ...g, sample: true }, log: closed() }, { group: g, log: closed() }]);
    expect(s.skipped).toEqual([
      { backup: 1, number: 1, reason: 'sample' }, { backup: 1, number: 2, reason: 'sample' },
      { backup: 2, number: 1, reason: 'unclosed' },
    ]);
    expect(s.rows.map((r) => [r.backup, r.number])).toEqual([[2, 2]]);
  });
  it('adds up the counted meetings and takes the median over all turns', () => {
    const s = summarizeTrials([{ group: g, log: closed() }, { group: g, log: closed() }]);
    expect(s).toMatchObject({
      backups: 2, meetings: 2, minutes: 10, entries: 16, voice: 8, keypad: 4, typed: 4, voicePct: 50,
      corrections: 2, secondGuess: 2, medianSecs: 45,
    });
  });
});
