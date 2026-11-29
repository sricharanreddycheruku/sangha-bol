import { describe, expect, it } from 'vitest';
import { seal, verifyChain, rebaseEntry, hashEntry } from '../src/chain';
import type { Entry } from '../src/ledger';
import { receiptCode, checkReceipt } from '../src/reports/receipts';
import { sampleGroup } from '../src/sample';
import { plan, readCode } from '../src/sync';
import { bookVerifier } from '../src/sync-plan';

const g = sampleGroup();
const [a, b] = g.members;
const body = (type: Entry['type'], member: string | null, values: Record<string, unknown> = {}, corrects: string | null = null) =>
  ({ id: crypto.randomUUID(), time: '2026-11-27T10:00:00Z', meetingId: 'm1', type, member, values, alternatives: [], chosenText: '', mode: 'keypad', corrects } as Omit<Entry, 'hash' | 'prevHash' | 'seq'>);
async function grow(log: Entry[], ...bs: ReturnType<typeof body>[]) {
  const out = log.slice();
  for (const x of bs) out.push(await seal(out, x));
  return out;
}

describe('sync plan', async () => {
  const base = await grow([], body('start', null, { date: '2026-11-27' }), body('attendance', a.id, { status: 'present' }), body('attendance', b.id, { status: 'present' }));

  it('same books: nothing to do', async () => {
    expect((await plan({ group: g, log: base }, { group: g, log: base })).act).toBe('same');
  });

  it('server behind: push', async () => {
    const mine = await grow(base, body('turn', a.id, { savings: 100 }));
    expect((await plan({ group: g, log: mine }, { group: g, log: base })).act).toBe('push');
  });

  it('server ahead: take it and keep this device language', async () => {
    const theirs = await grow(base, body('turn', a.id, { savings: 100 }));
    const p = await plan({ group: { ...g, lang: 'hi' }, log: base }, { group: { ...g, lang: 'en' }, log: theirs });
    expect(p.act).toBe('adopt');
    expect(p.books!.log).toBe(theirs);
    expect(p.books!.group.lang).toBe('hi');
    expect(p.lost).toBeFalsy();
  });

  it('both added different members: ours goes after theirs, chain holds', async () => {
    const theirs = await grow(base, body('turn', a.id, { savings: 100 }));
    const mine = await grow(base, body('turn', b.id, { savings: 200 }));
    const p = await plan({ group: g, log: mine }, { group: g, log: theirs });
    expect(p.act).toBe('push');
    expect(p.books!.log).toHaveLength(base.length + 2);
    expect(p.books!.log[base.length].hash).toBe(theirs[base.length].hash);
    expect(p.books!.log[base.length + 1].id).toBe(mine[base.length].id);
    expect((await verifyChain(p.books!.log)).ok).toBe(true);
  });

  it('preserves an issued receipt through repeated rebase and verifies its original hash', async () => {
    const theirs = await grow(base, body('turn', a.id, { savings: 100, principal: 0, interest: 0, fine: 0 }));
    const mine = await grow(base, body('turn', b.id, { savings: 200, principal: 0, interest: 0, fine: 0 }));
    const original = mine.at(-1)!;
    const merged = (await plan({ group: g, log: mine }, { group: g, log: theirs })).books!.log;
    const moved = merged.at(-1)!;
    expect(moved.hash).not.toBe(original.hash);
    expect(receiptCode(moved)).toBe(receiptCode(original));
    expect(await checkReceipt(merged, receiptCode(original), g)).toMatchObject({ status: 'ok', chainIntact: true });
    const movedAgain = await rebaseEntry(theirs, moved);
    expect(movedAgain.receiptOrigin).toEqual(moved.receiptOrigin);
    const { hash, ...changed } = { ...moved, values: { ...moved.values, savings: 999 } };
    expect((await verifyChain([...theirs, { ...changed, hash: await hashEntry(changed) }])).ok).toBe(false);
  });

  it('does not duplicate an already accepted resealed entry after a lost response', async () => {
    const theirs = await grow(base, body('turn', a.id, { savings: 100 }));
    const mine = await grow(base, body('turn', b.id, { savings: 200 }));
    const merged = await plan({ group: g, log: mine }, { group: g, log: theirs });
    const retry = await plan({ group: g, log: mine }, merged.books!);
    expect(retry.act).toBe('adopt');
    expect(retry.lost).toBeFalsy();
    expect(retry.books!.log).toEqual(merged.books!.log);
  });

  it('does not auto-merge a local close over newly received entries', async () => {
    const mine = await grow(base, body('close', null));
    const theirs = await grow(base, body('turn', a.id, { savings: 200 }));
    expect(await plan({ group: g, log: mine }, { group: g, log: theirs })).toMatchObject({ act: 'adopt', lost: true });
  });

  it('does not merge attendance and payment changes for the same member', async () => {
    const mine = await grow(base, body('attendance', a.id, { status: 'absent' }));
    const theirs = await grow(base, body('turn', a.id, { savings: 200 }));
    expect(await plan({ group: g, log: mine }, { group: g, log: theirs })).toMatchObject({ act: 'adopt', lost: true });
  });

  it('retains a recovery copy when group setup differs even with the same head', async () => {
    expect(await plan({ group: { ...g, savingsAmount: 200 }, log: base }, { group: g, log: base })).toMatchObject({ act: 'adopt', lost: true });
  });

  it('both wrote the same member: keep the server copy and say so', async () => {
    const theirs = await grow(base, body('turn', a.id, { savings: 100 }));
    const mine = await grow(base, body('turn', a.id, { savings: 300 }));
    const p = await plan({ group: g, log: mine }, { group: g, log: theirs });
    expect(p.act).toBe('adopt');
    expect(p.lost).toBe(true);
    expect(p.books!.log).toBe(theirs);
  });

  it('meeting closed on the other device: ours is not added after the close', async () => {
    const theirs = await grow(base, body('close', null));
    const mine = await grow(base, body('turn', b.id, { savings: 200 }));
    const p = await plan({ group: g, log: mine }, { group: g, log: theirs });
    expect(p.act).toBe('adopt');
    expect(p.lost).toBe(true);
  });
});

describe('local sync validation', () => {
  it('detects a changed earlier entry even if the head was not changed', async () => {
    const log = await grow([], body('start', null, { date: '2026-11-27' }), body('turn', a.id, { savings: 100, principal: 0, interest: 0, fine: 0 }), body('attendance', a.id, { status: 'present' }));
    const verify = bookVerifier();
    expect(await verify({ group: g, log })).toBe(true);
    const edited = log.map((e, i) => i === 1 ? { ...e, values: { ...e.values, savings: 999 } } : e);
    expect(edited.at(-1)?.hash).toBe(log.at(-1)?.hash);
    expect(await verify({ group: g, log: edited })).toBe(false);
    expect(await verify({ group: g, log })).toBe(true);
  });
});

describe('join code', () => {
  it('reads a code or a full link', () => {
    const c = { groupId: 'abcDEF123_-x', token: 'tok_0123456789abcdefXY' };
    expect(readCode(`${c.groupId}.${c.token}`)).toEqual(c);
    expect(readCode(`https://x.example/?join=${c.groupId}.${c.token}`)).toEqual(c);
    expect(readCode(`https://x.example/#join=${c.groupId}.${c.token}`)).toEqual(c);
    expect(readCode('nonsense')).toBeNull();
  });
});

it('keeps a recovery copy rather than moving a vote across concurrent changes to the voter roster', async () => {
  const c = g.members[2];
  const base = await grow([], body('start', null, { date: '2026-11-27' }), body('attendance', a.id, { status: 'present' }), body('attendance', b.id, { status: 'present' }), body('attendance', c.id, { status: 'absent' }));
  const vote = { rule: 'majority_present', present: 2, support: 2, oppose: 0, abstain: 0 };
  const mine = await grow(base, body('loan', a.id, { amount: 100, months: 2, decision: 'refused', vote }));
  const theirs = await grow(base, body('attendance', b.id, { status: 'absent' }), body('attendance', c.id, { status: 'present' }));
  expect(await plan({ group: g, log: mine }, { group: g, log: theirs })).toMatchObject({ act: 'adopt', lost: true });
  expect(await plan({ group: g, log: theirs }, { group: g, log: mine })).toMatchObject({ act: 'adopt', lost: true });
});

it('does not extract a credential suffix or accept ambiguous join links', () => {
  const code = 'abcDEF123_-x.tok_0123456789abcdefXY';
  for (const invalid of ['text '+code, 'a'.repeat(65)+'.tok_0123456789abcdefXY', 'https://x.example/'+code, 'https://x.example/?join='+code+'#join='+code, 'https://user:pass@x.example/#join='+code]) expect(readCode(invalid)).toBeNull();
});
