import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { seal } from '../src/chain';
import type { Entry, Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { addSlot, allSummaries, chooseSlot, currentDb, currentSlot, dbName, listSlots, MAIN, rememberSlot, seedSlot, summarise } from '../src/groups';

const mem = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
beforeEach(() => mem.clear());

const real = (name: string): Group => ({ ...sampleGroup(), sample: undefined, name });
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };
async function books(g: Group, savings: number) {
  const log: Entry[] = [];
  const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => { log.push(await seal(log, { ...b, id: 'e' + log.length, time: 't' + log.length })); };
  const m = g.members[0];
  await add({ ...base, meetingId: 'M1', type: 'start', member: null, values: { date: '2026-11-14' } });
  await add({ ...base, meetingId: 'M1', type: 'attendance', member: m.id, values: { status: 'present' } });
  await add({ ...base, meetingId: 'M1', type: 'turn', member: m.id, values: { savings, principal: 0, interest: 0, fine: 0 } });
  return log;
}
async function write(id: string, g: Group, log: Entry[]) {
  const d = await openDB(dbName(id), 1, { upgrade(x) { x.createObjectStore('kv'); x.createObjectStore('log', { keyPath: 'seq' }); } });
  await d.put('kv', g, 'group');
  for (const e of log) await d.put('log', e);
  d.close();
}

describe('several groups on one phone', () => {
  it('the first group keeps the original database, so books saved before this change still open', () => {
    expect(currentSlot()).toBe(MAIN);
    expect(currentDb()).toBe('sangha-bol');
  });
  it('a new group gets its own database and becomes the open one; the old one stays listed', () => {
    rememberSlot(MAIN, 'Lakshmi SHG');
    const id = addSlot('Durga SHG', 1_000_000);
    expect(currentSlot()).toBe(id);
    expect(currentDb()).not.toBe('sangha-bol');
    expect(listSlots().map((s) => s.name)).toEqual(['Lakshmi SHG', 'Durga SHG']);
    chooseSlot(MAIN);
    expect(currentDb()).toBe('sangha-bol');
  });
  it('an unknown or removed slot falls back to the first group', () => {
    chooseSlot('gone');
    expect(currentSlot()).toBe(MAIN);
  });
  it('renaming keeps one row per group', () => {
    rememberSlot(MAIN, 'A'); rememberSlot(MAIN, 'B');
    expect(listSlots()).toEqual([{ id: MAIN, name: 'B' }]);
  });
  it('a summary is computed from that group\'s own books', async () => {
    const g = real('A');
    const s = summarise(MAIN, g, await books(g, 250));
    const opening = g.members.reduce((a, m) => a + m.openingSavings, 0);
    expect(s).toMatchObject({ name: 'A', meetings: 1, lastDate: '2026-11-14', savings: opening + 250, open: true });
    expect(s.members).toBe(g.members.length);
  });
  it('the all-groups view reads every group and leaves the sample out', async () => {
    const a = real('A'), b = real('B');
    await write(MAIN, sampleGroup(), []);
    const id = addSlot('A', 1); await seedSlot(a); await write(id, a, await books(a, 100));
    const id2 = addSlot('B', 2); await write(id2, b, await books(b, 400));
    const rows = await allSummaries();
    expect(rows.map((r) => r.name)).toEqual(['A', 'B']);
    expect(rows[1].savings - rows[0].savings).toBe(300);
  });
});
