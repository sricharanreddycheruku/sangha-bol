import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { groupDigest, hashEntry, seal, verifyBooks } from '../src/chain';
import { commitTurn, csvCell, expectedFor, flagsFor, giveLoan, loanOk, replay, toCSV, type Entry, type Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { loanBook } from '../src/reports/loans';
import { groupHealth } from '../src/reports/health';
import { parseBackup } from '../src/reports/restore';

const g: Group = sampleGroup();
const lakshmi = g.members.find((m) => m.name === 'Lakshmi')!;
const venka = g.members.find((m) => m.name === 'Venkayamma')!;
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

async function books(group: Group = g, hash = true) {
  const log: Entry[] = [];
  const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => { log.push(await seal(log, { ...b, id: 'e' + log.length, time: 't' + log.length })); };
  await add({ ...base, meetingId: 'M1', type: 'start', member: null, values: hash ? { date: '2026-11-14', groupHash: await groupDigest(group) } : { date: '2026-11-14' } });
  await add({ ...base, meetingId: 'M1', type: 'attendance', member: lakshmi.id, values: { status: 'present' } });
  await add({ ...base, meetingId: 'M1', type: 'turn', member: lakshmi.id, values: { savings: 100, principal: 1000, interest: 70, fine: 0 } });
  return log;
}
const backup = (group: Group, log: Entry[]) => JSON.stringify({ group, log, chainOk: true });

describe('overpayment', () => {
  it('nothing owed: expected is zero, never negative', () => {
    const exp = expectedFor(g, { savingsTotal: 0, loanOutstanding: -500, instalment: 1000 });
    expect(exp).toMatchObject({ instalment: 0, interest: 0 });
  });
  it('paying more than is owed is flagged', () => {
    const exp = expectedFor(g, { savingsTotal: 0, loanOutstanding: 0, instalment: 0 });
    expect(flagsFor(exp, { savings: 100, principal: 10000, interest: 0, fine: 0 }, 0)).toContain('overpaid');
    expect(flagsFor(exp, { savings: 100, principal: 0, interest: 0, fine: 0 }, 0)).not.toContain('overpaid');
  });
  it('the loan never goes below zero and a correction gives back only what was applied', async () => {
    expect(commitTurn({ savingsTotal: 0, loanOutstanding: 300, instalment: 100 }, { savings: 0, principal: 10000, interest: 0, fine: 0 }).loanOutstanding).toBe(0);
    const log = await books();
    const first = await seal(log, { ...base, id: 'o1', time: 'x', meetingId: 'M1', type: 'turn', member: venka.id, values: { savings: 100, principal: 10000, applied: 0, interest: 0, fine: 0 } });
    const fixed = await seal([...log, first], { ...base, id: 'o2', time: 'y', meetingId: 'M1', type: 'turn', member: venka.id, corrects: 'o1', values: { savings: 100,
      principal: 0, interest: 0, fine: 0 } });
    const r = replay(g, [...log, first, fixed]);
    expect(r.members[venka.id].loanOutstanding).toBe(0);
    expect(replay(g, [...log, first]).members[venka.id].loanOutstanding).toBe(0);
  });
  it('reports show no negative interest and no fake repayment', async () => {
    const log = await books();
    const over = await seal(log, { ...base, id: 'o1', time: 'x', meetingId: 'M1', type: 'turn', member: venka.id, values: { savings: 100, principal: 10000, interest: 0, fine: 0 } });
    const close = await seal([...log, over], { ...base, id: 'o3', time: 'z', meetingId: 'M1', type: 'close', member: null, values: {} });
    const all = [...log, over, close];
    const row = loanBook(g, all).find((r) => r.name === 'Venkayamma');
    expect(row).toBeUndefined();
    expect(loanBook(g, all).every((r) => r.balance >= 0 && r.interestDue >= 0)).toBe(true);
    expect(groupHealth(g, all).repaymentPct).toBeLessThanOrEqual(100);
    expect(groupHealth(g, all).loansOutstanding).toBeGreaterThanOrEqual(0);
  });
});

describe('loan checks', () => {
  it('amount above zero and at least one month', () => {
    expect(loanOk(0, 10)).toBe(false);
    expect(loanOk(5000, 0)).toBe(false);
    expect(loanOk(5000, NaN)).toBe(false);
    expect(loanOk(5000, 10)).toBe(true);
  });
  it('a zero-month loan changes nothing instead of making an infinite instalment', () => {
    const m = { savingsTotal: 0, loanOutstanding: 0, instalment: 0 };
    expect(giveLoan(m, 5000, 0)).toEqual(m);
    expect(giveLoan(m, 0, 5)).toEqual(m);
  });
});

describe('csv', () => {
  it('text cells that start like a formula get a quote, numbers do not', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('@x')).toBe("'@x");
    expect(csvCell('-cmd')).toBe("'-cmd");
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('a,b')).toBe('"a,b"');
  });
  it('a member name is escaped in the export', async () => {
    const odd: Group = { ...g, members: g.members.map((m) => (m.id === lakshmi.id ? { ...m, name: '=1+1' } : m)) };
    const log = await books(odd);
    expect(toCSV(odd, replay(odd, log).meetings[0], true)).toContain(",'=1+1,");
  });
});

describe('group setup is under the chain check', () => {
  it('untouched books pass', async () => {
    expect(await verifyBooks(g, await books())).toMatchObject({ ok: true, groupCovered: true, groupChanged: false });
  });
  it('edited opening savings, a renamed member and a new rate are flagged', async () => {
    const log = await books();
    const edits: Group[] = [
      { ...g, members: g.members.map((m) => (m.id === lakshmi.id ? { ...m, openingSavings: 99999 } : m)) },
      { ...g, members: g.members.map((m) => (m.id === lakshmi.id ? { ...m, name: 'Someone' } : m)) },
      { ...g, rate: 0.05 },
    ];
    for (const e of edits) expect(await verifyBooks(e, log)).toMatchObject({ ok: false, groupChanged: true });
  });
  it('changing the display language is allowed', async () => {
    expect((await verifyBooks({ ...g, lang: 'hi' }, await books())).ok).toBe(true);
  });
  it('a backup with an edited group is refused, an untouched one loads', async () => {
    const log = await books();
    await expect(parseBackup(backup({ ...g, rate: 0.05 }, log))).rejects.toMatchObject({ kind: 'group' });
    await expect(parseBackup(backup(g, log))).resolves.toBeTruthy();
  });
  it('old books without a fingerprint still load and are reported as not covered', async () => {
    const log = await books(g, false);
    expect(await verifyBooks({ ...g, rate: 0.05 }, log)).toMatchObject({ ok: true, groupCovered: false });
    await expect(parseBackup(backup(g, log))).resolves.toBeTruthy();
  });
});

describe('crafted backups', () => {
  it('refuses valid hashes with duplicate turns or a correction targeting another member', async () => {
    const log = await books();
    const { hash, prevHash, seq, ...body } = log.at(-1)!;
    const duplicate = [...log, await seal(log, { ...body, id: 'dup' })];
    const wrongMember = [...log, await seal(log, { ...body, id: 'wrong', member: venka.id, corrects: body.id })];
    const fixed = [...log, await seal(log, { ...body, id: 'fix', corrects: body.id })];
    for (const invalid of [duplicate, wrongMember]) await expect(parseBackup(backup(g, invalid))).rejects.toMatchObject({ kind: 'file' });
    await expect(parseBackup(backup(g, fixed))).resolves.toBeTruthy();
  });
  it('rejects a correctly rehashed entry with a non-contiguous sequence', async () => {
    const log = await books();
    const { hash: _old, ...body } = log[log.length - 1];
    const changed = { ...body, seq: body.seq + 1 };
    log[log.length - 1] = { ...changed, hash: await hashEntry(changed) };
    expect(await verifyBooks(g, log)).toMatchObject({ ok: false, brokenAt: log.length - 1 });
    await expect(parseBackup(backup(g, log))).rejects.toMatchObject({ kind: 'tamper' });
  });
  it('rejects reused transaction ids even when the hash chain is recomputed', async () => {
    const log = await books();
    const { hash: _h, prevHash: _p, seq: _s, ...body } = log[log.length - 1];
    log.push(await seal(log, body));
    expect(await verifyBooks(g, log)).toMatchObject({ ok: false, brokenAt: log.length - 1 });
    await expect(parseBackup(backup(g, log))).rejects.toMatchObject({ kind: 'tamper' });
  });
  const rehash = async (mk: (log: Entry[]) => Omit<Entry, 'hash' | 'prevHash' | 'seq'>) => {
    const log = await books();
    return [...log, await seal(log, mk(log))];
  };
  it('an entry for a member who does not exist is refused', async () => {
    const log = await rehash(() => ({ ...base, id: 'x', time: 't', meetingId: 'M1', type: 'turn', member: 'ghost', values: { savings: 1, principal: 0, interest: 0, fine: 0 } }));
    await expect(parseBackup(backup(g, log))).rejects.toMatchObject({ kind: 'file' });
  });
  it('bad numbers are refused', async () => {
    for (const values of [{ savings: -5, principal: 0, interest: 0, fine: 0 }, { savings: 'x', principal: 0, interest: 0, fine: 0 }, { savings: 1, principal: null, interest: 0, fine: 0 }]) {
      const log = await rehash(() => ({ ...base, id: 'x', time: 't', meetingId: 'M1', type: 'turn', member: lakshmi.id, values }));
      await expect(parseBackup(backup(g, log))).rejects.toMatchObject({ kind: 'file' });
    }
    const loan = await rehash(() => ({ ...base, id: 'x', time: 't', meetingId: 'M1', type: 'loan', member: lakshmi.id, values: { amount: 0, months: 0, decision: 'given' } }));
    await expect(parseBackup(backup(g, loan))).rejects.toMatchObject({ kind: 'file' });
    await expect(parseBackup(backup({ ...g, members: [{ ...g.members[0], openingSavings: -1 }] }, []))).rejects.toMatchObject({ kind: 'file' });
  });
  it('replay skips an entry for an unknown member instead of throwing', async () => {
    const log = await rehash(() => ({ ...base, id: 'x', time: 't', meetingId: 'M1', type: 'turn', member: 'ghost', values: { savings: 1, principal: 0, interest: 0, fine: 0 } }));
    expect(() => replay(g, log)).not.toThrow();
  });
});


describe('shared monetary input policy', () => {
  it('rejects fractional or unsafe money, malformed flags, invalid loan terms and prototype identifiers', async () => {
    const log = await books();
    const { hash, prevHash, seq, ...body } = log.at(-1)!;
    for (const patch of [{ savings: 0.5 }, { savings: Number.MAX_SAFE_INTEGER }, { flags: { bad: true } }, { applied: 1001 }, { expected: { savings: 100 } }]) {
      const fix = await seal(log, { ...body, id: 'fix', corrects: body.id, values: { ...body.values, ...patch } });
      await expect(parseBackup(backup(g, [...log, fix]))).rejects.toMatchObject({ kind: 'file' });
    }
    for (const id of ['__proto__', 'constructor', 'toString']) {
      const invalid = { ...g, members: [{ ...g.members[0], id }] };
      await expect(parseBackup(backup(invalid, []))).rejects.toMatchObject({ kind: 'file' });
      expect(() => replay(invalid, [])).not.toThrow();
    }
    expect(loanOk(1000, 1.5)).toBe(false);
    expect(loanOk(1000.5, 3)).toBe(false);
    expect(loanOk(1000, 3)).toBe(true);
  });
});
