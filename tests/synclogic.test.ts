import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { seal, verifyChain } from '../src/chain';
import { replay, type Entry } from '../src/ledger';
import { adoptBooks, appendLog, loadAll, replaceAll } from '../src/store';
import { sampleGroup } from '../src/sample';
import { disableSync, enableSync, getSync, joinFromCode, joinLink, normalizeGroupCode, plan, readCode, startSync, syncIssue } from '../src/sync';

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

  it('both wrote the same member: keep both as a correction and ask for review', async () => {
    const theirs = await grow(base, body('turn', a.id, { savings: 100, principal: 0, interest: 0, fine: 0 }));
    const mine = await grow(base, body('turn', a.id, { savings: 300, principal: 0, interest: 0, fine: 0 }));
    const p = await plan({ group: g, log: mine }, { group: g, log: theirs });
    expect(p.act).toBe('push');
    expect(p.lost).toBe(true);
    expect(p.books!.log.slice(0, theirs.length)).toEqual(theirs);
    expect(p.books!.log.at(-1)!.id).toBe(mine.at(-1)!.id);
    expect(p.books!.log.at(-1)!.corrects).toBe(theirs.at(-1)!.id);
    expect(replay(g, p.books!.log).meetings[0].totals.savings).toBe(300);
    expect(replay(g, p.books!.log).members[a.id].savingsTotal).toBe(a.openingSavings + 300);
    expect((await verifyChain(p.books!.log)).ok).toBe(true);
  });

  it('meeting closed on the other device: preserve the offline entry and ask for review', async () => {
    const theirs = await grow(base, body('close', null));
    const mine = await grow(base, body('turn', b.id, { savings: 200 }));
    const p = await plan({ group: g, log: mine }, { group: g, log: theirs });
    expect(p.act).toBe('push');
    expect(p.lost).toBe(true);
    expect(p.books!.log.slice(0, theirs.length)).toEqual(theirs);
    expect(p.books!.log.at(-1)!.id).toBe(mine.at(-1)!.id);
    expect((await verifyChain(p.books!.log)).ok).toBe(true);
  });

  it('retrying a resealed offline suffix keeps every id exactly once', async () => {
    const mine = await grow(base, body('turn', a.id, { savings: 100 }));
    const theirs = await grow(base, body('turn', b.id, { savings: 200 }));
    const merged = (await plan({ group: g, log: mine }, { group: g, log: theirs })).books!;
    const retry = await plan({ group: g, log: mine }, merged);
    expect(retry.act).toBe('adopt');
    expect(retry.books!.log).toEqual(merged.log);
    const extra = await grow(mine, body('attendance', a.id, { status: 'absent' }));
    const again = (await plan({ group: g, log: extra }, merged)).books!;
    expect(again.log).toHaveLength(base.length + 3);
    expect(new Set(again.log.map((e) => e.id)).size).toBe(again.log.length);
    expect((await verifyChain(again.log)).ok).toBe(true);
  });

  it('concurrent corrections undo the latest effective amount once', async () => {
    const vals = (savings: number) => ({ savings, principal: 0, interest: 0, fine: 0 });
    const saved = await grow(base, body('turn', a.id, vals(100)));
    const mine = await grow(saved, body('turn', a.id, vals(200), saved.at(-1)!.id));
    const theirs = await grow(saved, body('turn', a.id, vals(300), saved.at(-1)!.id));
    const merged = (await plan({ group: g, log: mine }, { group: g, log: theirs })).books!;
    expect(merged.log).toHaveLength(saved.length + 2);
    expect(replay(g, merged.log).members[a.id].savingsTotal).toBe(a.openingSavings + 200);
    expect(replay(g, merged.log).meetings[0].totals.savings).toBe(200);
    expect((await verifyChain(merged.log)).ok).toBe(true);
    const retried = await plan({ group: g, log: mine }, merged);
    expect(retried.act).toBe('adopt'); expect(retried.books!.log).toEqual(merged.log);
  });

  it('deduplicates equivalent entry values regardless of JSON key order', async () => {
    const mine = await grow(base, body('turn', a.id, { savings: 100, principal: 0, interest: 0, fine: 0 }));
    const theirs = await grow(base, body('turn', b.id, { savings: 200, principal: 0, interest: 0, fine: 0 }));
    const merged = (await plan({ group: g, log: mine }, { group: g, log: theirs })).books!;
    mine[mine.length - 1] = { ...mine.at(-1)!, values: Object.fromEntries(Object.entries(mine.at(-1)!.values).reverse()) };
    expect((await verifyChain(mine)).ok).toBe(true);
    const p = await plan({ group: g, log: mine }, merged);
    expect(p.act).toBe('adopt'); expect(p.books!.log).toEqual(merged.log);
  });

  it('rejects a reused id when its transcript, alternatives or input mode changed', async () => {
    const mine = await grow(base, body('turn', a.id, { savings: 100 }));
    const theirs = await grow(base, body('turn', b.id, { savings: 200 }));
    const merged = (await plan({ group: g, log: mine }, { group: g, log: theirs })).books!;
    const { hash, seq, prevHash, ...original } = mine.at(-1)!;
    for (const changed of [{ ...original, chosenText: 'different words' }, { ...original, alternatives: ['other words'] }, { ...original, mode: 'voice' as const }]) {
      const altered = [...base, await seal(base, changed)];
      await expect(plan({ group: g, log: altered }, merged)).rejects.toThrow('entry id collision');
    }
  });

  it('keeps meeting and member ids separate when either contains a slash', async () => {
    const group = { ...g, members: [{ ...a, id: 'b/c' }, { ...b, id: 'c' }] };
    const start = await grow([], { ...body('start', null, { date: '2026-11-28' }), meetingId: 'meet' }, { ...body('start', null, { date: '2026-11-29' }), meetingId: 'meet/b' });
    const vals = (savings: number) => ({ savings, principal: 0, interest: 0, fine: 0 });
    const mine = await grow(start, { ...body('turn', 'b/c', vals(200)), meetingId: 'meet' });
    const theirs = await grow(start, { ...body('turn', 'c', vals(100)), meetingId: 'meet/b' });
    const merged = (await plan({ group, log: mine }, { group, log: theirs })).books!;
    expect(merged.log.at(-1)!.corrects).toBeNull();
    expect(replay(group, merged.log).meetings.map((m) => m.totals.savings)).toEqual([200, 100]);
    expect((await verifyChain(merged.log)).ok).toBe(true);
  });

  it('refuses to reseal tampered entries or to mix different group setups', async () => {
    const mine = await grow(base, body('turn', a.id, { savings: 100 }));
    mine.at(-1)!.values.savings = 900;
    await expect(plan({ group: g, log: mine }, { group: g, log: base })).rejects.toThrow();
    await expect(plan({ group: { ...g, rate: 0.5 }, log: base }, { group: g, log: base })).rejects.toThrow();
  });

  it('does not overwrite a save made by another tab during sync adoption', async () => {
    await replaceAll(g, base);
    const newer = (await grow(base, body('attendance', a.id, { status: 'absent' }))).at(-1)!;
    await appendLog(newer);
    expect(await adoptBooks(g, base, base.at(-1)!.hash)).toBe(false);
    expect((await loadAll()).log.at(-1)!.id).toBe(newer.id);
    expect(await adoptBooks(g, base, newer.hash)).toBe(true);
  });
});

describe('join code', () => {
  it('reads a code or a full link', () => {
    const c = { groupId: 'abcDEF123_-x', token: 'tok_0123456789abcdefXY' };
    expect(readCode(`${c.groupId}.${c.token}`)).toEqual(c);
    expect(readCode(`https://x.example/?join=${c.groupId}.${c.token}`)).toEqual(c);
    expect(readCode(`https://x.example/?sim#join=${c.groupId}.${c.token}`)).toEqual(c);
    expect(readCode(`https://x.example/?lang=te&join=${c.groupId}.${c.token}&sim#top`)).toEqual(c);
    expect(readCode('nonsense')).toBeNull();
    expect(readCode(`garbage:${c.groupId}.${c.token}`)).toBeNull();
    expect(readCode(`https://x.example/${c.groupId}.${c.token}`)).toBeNull();
  });

  it('accepts local keyboard digits, separators and individual digit words without losing zero', () => {
    for (const code of ['067123', '0 6 7 1 2 3', '౦౬౭౧౨౩', '०६७१२३', '０６７１２３', '067-123',
      'zero six seven one two three', 'సున్నా ఆరు ఏడు ఒకటి రెండు మూడు', 'sunna aaru yedu okati rendu moodu', 'शून्य छह सात एक दो तीन']) {
      expect(normalizeGroupCode(code), code).toBe('067123');
    }
    expect(normalizeGroupCode('సున్నా 6 सात one two three')).toBe('067123');
  });

  it('rejects ambiguous words, decimal amounts and codes outside four to six digits', () => {
    for (const code of ['', '123', '1234567', '123.45', 'one two three nope', 'one thousand', 'code 1234', 'x'.repeat(129)]) expect(normalizeGroupCode(code), code).toBeNull();
  });

  it('never puts the separate group code into the shared link', () => {
    vi.stubGlobal('location', { origin: 'https://example.test', pathname: '/' });
    try {
      const link = joinLink({ groupId: 'group12345', token: 'token0123456789abcdef', code: '987654' });
      expect(link).toBe('https://example.test/#join=group12345.token0123456789abcdef');
      expect(link).not.toContain('987654');
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('optional sync', () => {
  it('does not make any sync request until explicitly enabled', async () => {
    await disableSync();
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const e = startSync({ run: (fn) => fn(), reload: async () => {}, paused: () => false });
    try { await new Promise((r) => setTimeout(r, 50)); expect(fetch).not.toHaveBeenCalled(); }
    finally { e.stop(); vi.unstubAllGlobals(); }
  });

  it.each([404, 200])('recognizes a static host responding %s without enabling sync or replacing local books', async (status) => {
    await disableSync(); await replaceAll(g, []);
    const fetch = vi.fn(async (_url: string) => new Response('<html>app</html>', { status, headers: { 'Content-Type': 'text/html' } }));
    vi.stubGlobal('fetch', fetch);
    try {
      expect(await enableSync()).toBeNull();
      expect(syncIssue()).toBe('needsServer');
      expect(await getSync()).toBeUndefined();
      expect(await joinFromCode('group12345.token0123456789abcdef', 'en', '123456')).toBe(false);
      expect(syncIssue()).toBe('needsServer');
      expect((await loadAll()).group).toEqual(g);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch.mock.calls.every((args) => args[0] === '/api/sync/status')).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it('gives a wrong-code message without changing local books', async () => {
    await disableSync(); await replaceAll(g, []);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url === '/api/sync/status'
      ? Response.json({ sync: true, protocol: 2 }) : Response.json({ error: 'wrong group code' }, { status: 403 })));
    try {
      expect(await joinFromCode('group12345.token0123456789abcdef', 'hi', '111111')).toBe(false);
      expect(syncIssue()).toBe('wrongCode');
      expect(await getSync()).toBeUndefined();
      expect((await loadAll()).group).toEqual(g);
    } finally { vi.unstubAllGlobals(); }
  });
});
