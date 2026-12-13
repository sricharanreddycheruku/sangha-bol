import { describe, expect, it } from 'vitest';
import { replay, type Entry, type Group } from '../src/ledger';
import { seal, verifyChain } from '../src/chain';
import { sampleGroup } from '../src/sample';

const g: Group = sampleGroup();
const base = { alternatives: [], chosenText: '', mode: 'keypad' as const, corrects: null };

describe('close without saving', () => {
  it('hides the meeting from the books but keeps the chain whole, so sync can carry it', async () => {
    const log: Entry[] = [];
    const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => { log.push(await seal(log, { ...b, id: 'e' + log.length, time: 't' + log.length })); };
    const lakshmi = g.members[0];
    await add({ ...base, meetingId: 'M1', type: 'start', member: null, values: { date: '2026-11-14' } });
    await add({ ...base, meetingId: 'M1', type: 'attendance', member: lakshmi.id, values: { status: 'present' } });
    await add({ ...base, meetingId: 'M1', type: 'turn', member: lakshmi.id, values: { savings: 100 } });
    const before = replay(g, log).members[lakshmi.id].savingsTotal;
    expect(replay(g, log).meetings.filter((m) => !m.locked)).toHaveLength(1);
    await add({ ...base, meetingId: 'M1', type: 'close', member: null, values: { discarded: true } });
    const after = replay(g, log);
    expect(after.meetings).toHaveLength(0);
    expect(after.members[lakshmi.id].savingsTotal).toBe(before - 100);
    expect((await verifyChain(log)).ok).toBe(true);
  });
});
