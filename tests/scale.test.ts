import { describe, it, expect } from 'vitest';
import { groupDigest, seal, verifyChain } from '../src/chain';
import { canGiveLoan, expectedFor, giveLoan, hasActiveLoan, instalmentFor, replay, toCSV, type Entry, type Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';

// 25 members, 24 monthly meetings: about 1,200 entries, the size a group reaches in two years
async function twoYears() {
  const base = sampleGroup();
  const members = Array.from({ length: 25 }, (_, i) => base.members[i] ?? {
    id: 'm' + (i + 1), name: 'Member' + (i + 1), code: 'M' + String(i + 1).padStart(2, '0'),
    openingSavings: 1000 + i * 50, openingLoan: i % 3 === 0 ? 5000 : 0, instalment: i % 3 === 0 ? 500 : 0,
  });
  const g: Group = { ...base, members, sample: false };
  const log: Entry[] = [];
  const add = async (meetingId: string, type: Entry['type'], member: string | null, values: Record<string, unknown>) => {
    log.push(await seal(log, { id: 'e' + log.length, meetingId, time: '2026-01-01T10:00:00.000Z', type, member, values, alternatives: [], chosenText: '', mode: 'voice', corrects: null }));
  };
  const digest = await groupDigest(g);
  const paid: Record<string, number> = {};
  const loans: Record<string, number> = {};
  for (let k = 0; k < 24; k++) {
    const mid = 'mt' + k;
    await add(mid, 'start', null, { date: `2025-${String(1 + (k % 12)).padStart(2, '0')}-10`, groupHash: digest });
    const state = replay(g, log).members;
    for (const m of g.members) {
      const absent = (m.id.length + k) % 9 === 0;
      await add(mid, 'attendance', m.id, { status: absent ? 'absent' : 'present' });
      if (absent) continue;
      const e = expectedFor(g, state[m.id]);
      paid[m.id] = (paid[m.id] ?? 0) + e.savings;
      await add(mid, 'turn', m.id, { savings: e.savings, principal: e.instalment, interest: e.interest, fine: 0, flags: [], expected: e });
    }
    if (k % 4 === 1) {
      const who = g.members[(k * 3) % 25].id;
      loans[who] = (loans[who] ?? 0) + 8000;
      await add(mid, 'loan', who, { amount: 8000, purpose: 'goats', months: 10, decision: 'given', instalment: 800 });
    }
    await add(mid, 'close', null, {});
  }
  return { g, log, paid, loans };
}

describe('25 members x 24 meetings', () => {
  it('replays to the same books as adding the entries up by hand, in well under a second', async () => {
    const { g, log, paid, loans } = await twoYears();
    expect(log.length).toBeGreaterThan(1000);
    const t0 = performance.now();
    const r = replay(g, log);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(500);
    expect(r.meetings).toHaveLength(24);
    expect(r.meetings.every((m) => m.locked)).toBe(true);
    for (const m of g.members) {
      expect(r.members[m.id].savingsTotal).toBe(m.openingSavings + (paid[m.id] ?? 0));
      const principal = log.filter((e) => e.type === 'turn' && e.member === m.id).reduce((s, e) => s + Number(e.values.principal), 0);
      expect(r.members[m.id].loanOutstanding).toBe(m.openingLoan + (loans[m.id] ?? 0) - principal);
    }
  });

  it('verifies the whole chain quickly', async () => {
    const { log } = await twoYears();
    const t0 = performance.now();
    expect((await verifyChain(log)).ok).toBe(true);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe('CSV export', () => {
  it('lists every loan given in a meeting: the loan column adds up to the meeting loan total', async () => {
    const { g, log } = await twoYears();
    const who = g.members[2];
    const extra = async (amount: number, purpose: string) => log.push(await seal(log, {
      id: 'x' + log.length, meetingId: 'mt-extra', time: '2026-02-01T10:00:00.000Z', type: 'loan', member: who.id,
      values: { amount, purpose, months: 10, decision: 'given', instalment: amount / 10 }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
    }));
    log.push(await seal(log, { id: 'xs', meetingId: 'mt-extra', time: '2026-02-01T10:00:00.000Z', type: 'start', member: null, values: { date: '2026-02-01' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null }));
    await extra(10000, 'goats'); await extra(2000, 'shop');
    const M = replay(g, log).meetings.find((m) => m.id === 'mt-extra')!;
    const rows = toCSV(g, M, true).trim().split('\n').slice(1).map((r) => r.split(','));
    expect(rows.reduce((n, r) => n + Number(r[9]), 0)).toBe(M.totals.loansGiven);
    expect(M.totals.loansGiven).toBe(12000);
    expect(rows.find((r) => r[2] === who.name)![10]).toBe('goats; shop');
  });
});

describe('loans', () => {
  it('instalment is never 0 while money is owed, and the last one clears the rest', () => {
    const m = giveLoan({ savingsTotal: 0, loanOutstanding: 0, instalment: 0 }, 100, 50);
    expect(m.instalment).toBe(10);
    expect(instalmentFor(100, 50)).toBe(10);
    expect(instalmentFor(10000, 10)).toBe(1000);
    const small = giveLoan({ savingsTotal: 0, loanOutstanding: 0, instalment: 0 }, 5, 1);
    expect(expectedFor(g0(), small).instalment).toBe(5);
  });
  it('one active loan per member', () => {
    expect(canGiveLoan({ savingsTotal: 0, loanOutstanding: 0, instalment: 0 })).toBe(true);
    expect(canGiveLoan({ savingsTotal: 0, loanOutstanding: 500, instalment: 100 })).toBe(false);
    expect(hasActiveLoan({ savingsTotal: 0, loanOutstanding: -50, instalment: 0 })).toBe(false);
  });
});
const g0 = () => sampleGroup();
