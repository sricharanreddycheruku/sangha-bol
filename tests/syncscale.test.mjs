import { describe, expect, it } from 'vitest';
import { groupDigest, seal, verifyChain } from '../src/chain.ts';
import { replay } from '../src/ledger.ts';
import { sampleGroup } from '../src/sample.ts';
import { plan } from '../src/sync.ts';
import { verifyBackup } from '../sync.mjs';

const group = sampleGroup();
async function baseLog() {
  const log = [];
  log.push(await seal(log, { id: 'start', meetingId: 'scale', time: '2026-11-28', type: 'start', member: null,
    values: { date: '2026-11-28', groupHash: await groupDigest(group) }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null }));
  for (const m of group.members) log.push(await seal(log, { id: 'attendance-' + m.id, meetingId: 'scale', time: '2026-11-28', type: 'attendance', member: m.id,
    values: { status: 'present' }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null }));
  return log;
}
async function payments(base, members, count, prefix, first = 100) {
  const log = base.slice(), latest = new Map(base.filter((e) => e.type === 'turn').map((e) => [e.member, e]));
  const expected = new Map();
  for (let i = 0; i < count; i++) {
    const m = members[i % members.length], savings = first + i;
    const e = await seal(log, { id: `${prefix}-${i}`, meetingId: 'scale', time: '2026-11-28', type: 'turn', member: m.id,
      values: { savings, principal: 0, interest: 0, fine: 0 }, alternatives: ['savings ' + savings], chosenText: 'savings ' + savings,
      mode: 'voice', corrects: latest.get(m.id)?.id ?? null });
    log.push(e); latest.set(m.id, e); expected.set(m.id, savings);
  }
  return { log, expected };
}
const ids = (log) => new Set(log.map((e) => e.id));

describe('large offline merge', () => {
  it('merges 600 offline turns, then retries a stale device with 100 more turns exactly once', async () => {
    const base = await baseLog(), even = group.members.filter((_, i) => i % 2 === 0), odd = group.members.filter((_, i) => i % 2 === 1);
    const left = await payments(base, even, 300, 'left'), right = await payments(base, odd, 300, 'right', 500);
    const first = await plan({ group, log: left.log }, { group, log: right.log });
    expect(first.act).toBe('push'); expect(first.lost).toBe(false);
    const merged = first.books;
    expect(merged.log).toHaveLength(base.length + 600); expect(ids(merged.log).size).toBe(merged.log.length);
    expect(verifyBackup(merged)).toBe(true); expect((await verifyChain(merged.log)).ok).toBe(true);
    const later = await payments(left.log, even, 100, 'later', 900);
    const second = await plan({ group: { ...group, lang: 'en' }, log: later.log }, merged);
    expect(second.act).toBe('push'); expect(second.books.group.lang).toBe('en');
    expect(second.books.log).toHaveLength(base.length + 700);
    expect(second.books.log.slice(0, merged.log.length)).toEqual(merged.log);
    expect(ids(second.books.log)).toEqual(new Set([...ids(left.log), ...ids(right.log), ...ids(later.log)]));
    expect(verifyBackup(second.books)).toBe(true);
    const expected = new Map([...right.expected, ...later.expected]), view = replay(group, second.books.log);
    for (const m of group.members) expect(view.members[m.id].savingsTotal).toBe(m.openingSavings + expected.get(m.id));
    expect(view.meetings[0].totals.savings).toBe([...expected.values()].reduce((n, value) => n + value, 0));
    const retry = await plan({ group, log: later.log }, second.books);
    expect(retry.act).toBe('adopt'); expect(retry.books.log).toEqual(second.books.log);
    console.log(`offline merge stress: ${second.books.log.length} entries, 700 offline turns retained, all ids unique`);
  }, 20000);

  it('keeps both long correction chains and reverses each previous payment once', async () => {
    const base = await baseLog(), original = await payments(base, group.members.slice(0, 1), 1, 'original');
    const left = await payments(original.log, group.members.slice(0, 1), 120, 'correction-left', 500);
    const right = await payments(original.log, group.members.slice(0, 1), 120, 'correction-right', 1000);
    const result = await plan({ group, log: left.log }, { group, log: right.log });
    expect(result.lost).toBe(true); expect(result.books.log).toHaveLength(original.log.length + 240);
    expect(ids(result.books.log)).toEqual(new Set([...ids(left.log), ...ids(right.log)]));
    expect(verifyBackup(result.books)).toBe(true);
    const m = group.members[0], view = replay(group, result.books.log), paid = left.expected.get(m.id);
    expect(view.members[m.id].savingsTotal).toBe(m.openingSavings + paid);
    expect(view.meetings[0].totals.savings).toBe(paid);
    const retry = await plan({ group, log: left.log }, result.books);
    expect(retry.act).toBe('adopt'); expect(retry.books.log).toEqual(result.books.log);
    expect((await verifyChain(retry.books.log)).ok).toBe(true);
    console.log('correction stress: 240 concurrent corrections retained, one effective member payment');
  }, 20000);
});
