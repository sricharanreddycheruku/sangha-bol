import { describe, expect, it } from 'vitest';
import { meetingGaps, replay, type Entry } from '../src/ledger';
import { seal, verifyChain } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { minutes } from '../src/reports/minutes';

const g = sampleGroup();
const [a, b, c] = g.members;
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };
const pay = { savings: 100, principal: 0, interest: 0, fine: 0 };

/** a and b present, c absent; only a has paid. closeValues, when given, closes the meeting. */
async function meeting(closeValues?: Record<string, unknown>, markC = true) {
  const log: Entry[] = [];
  const add = async (x: Pick<Entry, 'type' | 'member' | 'values'>) => {
    log.push(await seal(log, { ...base, ...x, meetingId: 'M1', id: 'e' + log.length, time: '2026-11-14T10:00:00Z' }));
  };
  await add({ type: 'start', member: null, values: { date: '2026-11-14' } });
  await add({ type: 'attendance', member: a.id, values: { status: 'present' } });
  await add({ type: 'attendance', member: b.id, values: { status: 'present' } });
  if (markC) await add({ type: 'attendance', member: c.id, values: { status: 'absent' } });
  await add({ type: 'turn', member: a.id, values: pay });
  if (closeValues) await add({ type: 'close', member: null, values: closeValues });
  return log;
}

describe('meeting gaps before close', () => {
  it('names present members with no turn and members never marked', async () => {
    const M = replay(g, await meeting(undefined, false)).meetings[0];
    const gaps = meetingGaps(g, M);
    expect(gaps.unpaid).toEqual([b.id]);
    expect(gaps.unmarked).toContain(c.id);
    expect(gaps.unmarked).not.toContain(a.id);
    expect(gaps.unmarked).toHaveLength(g.members.length - 2);
  });

  it('an absent member is not a gap, and a full meeting has none', () => {
    const M = { attendance: Object.fromEntries(g.members.map((m, i) => [m.id, i === 0 ? 'absent' : 'present'])) as Record<string, 'present' | 'absent'>,
      turns: Object.fromEntries(g.members.slice(1).map((m) => [m.id, {} as Entry])) };
    expect(meetingGaps(g, M)).toEqual({ unpaid: [], unmarked: [] });
  });
});

describe('cash difference reason on the close entry', () => {
  it('an old close entry without a reason still verifies and replays', async () => {
    const log = await meeting({ totals: {}, absentUnpaid: [], counted: 50 });
    expect((await verifyChain(log)).ok).toBe(true);
    const M = replay(g, log).meetings[0];
    expect(M.locked).toBe(true);
    expect(M.counted).toBe(50);
    expect(M.cashReason).toBeUndefined();
    expect(minutes(g, M, 'en')).toContain('Cash difference ₹50 short');
  });

  it('a close entry with no count adds no line', async () => {
    const M = replay(g, await meeting({ totals: {}, absentUnpaid: [] })).meetings[0];
    expect(M.counted).toBeUndefined();
    expect(minutes(g, M, 'en')).not.toContain('Cash difference');
  });

  it('the reason is kept in the chain and shown in the minutes in te, hi and en', async () => {
    const log = await meeting({ totals: {}, absentUnpaid: [], counted: 50, cashReason: 'Padma will pay ₹50 tomorrow' });
    expect((await verifyChain(log)).ok).toBe(true);
    const M = replay(g, log).meetings[0];
    expect(M.cashReason).toBe('Padma will pay ₹50 tomorrow');
    expect(minutes(g, M, 'en')).toContain('Cash difference ₹50 short: Padma will pay ₹50 tomorrow');
    expect(minutes(g, M, 'te')).toContain('డబ్బు తేడా ₹50 తక్కువ ఉంది: Padma');
    expect(minutes(g, M, 'hi')).toContain('पैसे में फ़र्क ₹50 कम है: Padma');
    // changing the reason afterwards breaks the chain
    const edited = log.map((e) => (e.type === 'close' ? { ...e, values: { ...e.values, cashReason: 'nothing' } } : e));
    expect((await verifyChain(edited)).ok).toBe(false);
  });

  it('a count that matches the book adds no line', async () => {
    const M = replay(g, await meeting({ totals: {}, absentUnpaid: [], counted: 100 })).meetings[0];
    expect(M.totals.cash).toBe(100);
    expect(minutes(g, M, 'en')).not.toContain('Cash difference');
  });
});
