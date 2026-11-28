import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { appendLog, delKV, joinBooks, loadAll, loadSyncSnapshot, putKV, replaceAll } from '../src/store';
import { getKV } from '../src/app/prefs';
import { disableSync, getSync, joinFromCode, syncIssue, syncNote } from '../src/sync';
const group = sampleGroup(), remoteGroup = { ...group, name: 'Joined group' };
const cfg = { groupId: 'joining01', token: 'joining_token_123456789', code: '654321' }, invite = `${cfg.groupId}.${cfg.token}`;
const add = async (log: Entry[], type: Entry['type'], member: string | null, values: Record<string, unknown>) => {
  log.push(await seal(log, { id: crypto.randomUUID(), meetingId: 'remote', time: '2026-11-28', type, member, values, alternatives: [], chosenText: '', mode: 'keypad', corrects: null }));
};
const begin = async () => { await disableSync(); await replaceAll(group, [], true); await delKV('syncReview:' + cfg.groupId); await delKV('syncChecked:' + cfg.groupId); };
const remoteBooks = async (complete = false, closed = false) => {
  const log: Entry[] = []; await add(log, 'start', null, { date: '2026-11-28' });
  for (const m of complete ? group.members : group.members.slice(0, 1)) {
    await add(log, 'attendance', m.id, { status: 'present' });
    if (complete) await add(log, 'turn', m.id, { savings: 100, principal: 0, interest: 0, fine: 0 });
  }
  if (closed) await add(log, 'close', null, {});
  return { group: remoteGroup, log };
};
const serve = (books: Awaited<ReturnType<typeof remoteBooks>>) => vi.stubGlobal('fetch', vi.fn(async (url: string) =>
  Response.json(url === '/api/sync/status' ? { sync: true, protocol: 2 } : { backup: books })));
afterEach(async () => { vi.unstubAllGlobals(); await disableSync(); });

describe('joining books atomically', () => {
  it('joins the group, credentials and next unmarked member together, clearing sample recovery state', async () => {
    await begin(); const remote = await remoteBooks(); await putKV('demoBackup', { held: 'old books' }); serve(remote);
    expect(await joinFromCode(invite, 'hi', cfg.code)).toBe(true);
    const current = await loadSyncSnapshot();
    expect(current.group).toEqual({ ...remote.group, lang: 'hi' }); expect(current.log).toEqual(remote.log);
    expect(current.sync).toEqual(cfg); expect(current.demo).toBeUndefined();
    expect(current.session).toEqual({ meetingId: 'remote', step: 'rollcall', index: 1 });
  });

  it('joins a fully paid open meeting at Loans instead of returning to the first saved member', async () => {
    await begin(); serve(await remoteBooks(true));
    expect(await joinFromCode(invite, 'te', cfg.code)).toBe(true);
    expect((await loadAll()).session).toEqual({ meetingId: 'remote', step: 'loans', index: 0 });
  });

  it('sends a normalized code in the header and never in the URL', async () => {
    await begin(); const remote = await remoteBooks();
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/sync/status') return Response.json({ sync: true, protocol: 2 });
      expect(new Headers(init?.headers).get('X-Group-Code')).toBe('067123');
      expect(url).not.toContain('067123'); return Response.json({ backup: remote });
    });
    vi.stubGlobal('fetch', fetch);
    expect(await joinFromCode(invite, 'te', 'సున్నా ఆరు ఏడు ఒకటి రెండు మూడు')).toBe(true);
    expect((await getSync())!.code).toBe('067123');
  });

  it('does not leave a stale meeting session when the shared meeting is already locked', async () => {
    await begin(); await putKV('session', { meetingId: 'old', step: 'turns', index: 2 }); serve(await remoteBooks(true, true));
    expect(await joinFromCode(invite, 'en', cfg.code)).toBe(true);
    expect((await loadAll()).session).toBeUndefined(); expect(await getSync()).toEqual(cfg);
  });

  it('keeps local entries saved in another tab while the join download was pending', async () => {
    await begin(); const remote = await remoteBooks();
    let finish!: (r: Response) => void, entered!: () => void;
    const started = new Promise<void>((r) => { entered = r; });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === '/api/sync/status') return Response.json({ sync: true, protocol: 2 });
      entered(); return new Promise<Response>((r) => { finish = r; });
    }));
    const joining = joinFromCode(invite, 'en', cfg.code); await started;
    const local: Entry[] = []; await add(local, 'start', null, { date: '2026-11-29' }); await appendLog(local[0]);
    finish(Response.json({ backup: remote })); expect(await joining).toBe(false);
    expect(syncIssue()).toBe('localChanged'); expect((await loadAll()).log).toEqual(local); expect(await getSync()).toBeUndefined();
  });

  it('checks the books that were shown at the replacement prompt before making a join request', async () => {
    await begin(); const reviewed = await loadAll(); await putKV('group', { ...group, name: 'Changed after prompt' });
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    expect(await joinFromCode(invite, 'en', cfg.code, reviewed)).toBe(false);
    expect(syncIssue()).toBe('localChanged'); expect(fetch).not.toHaveBeenCalled();
    expect((await loadAll()).group!.name).toBe('Changed after prompt');
  });

  it.each(['sync', 'session', 'demoBackup'])('refuses to replace books when %s changed during a join', async (key) => {
    await begin(); const before = await loadSyncSnapshot(), remote = await remoteBooks();
    await putKV(key, { changed: key });
    expect(await joinBooks(remote.group, remote.log, cfg, null, before)).toBe(false);
    expect((await loadAll()).group).toEqual(group); expect((await loadAll()).log).toEqual([]);
  });

  it('rolls all join writes back if an entry cannot be stored', async () => {
    await begin(); await putKV('sync', { old: true }); await putKV('session', { meetingId: 'old', step: 'rollcall', index: 0 });
    await putKV('demoBackup', { held: 'old books' }); const before = await loadSyncSnapshot(), remote = await remoteBooks();
    const invalid = [remote.log[0], { ...remote.log[1], seq: 0 }];
    await expect(joinBooks(remote.group, invalid, cfg, null, before, { key: 'syncReview:' + cfg.groupId, head: remote.log.at(-1)!.hash })).rejects.toBeTruthy();
    expect(await loadSyncSnapshot()).toEqual(before);
    expect(await getKV('syncReview:' + cfg.groupId)).toBeUndefined();
  });

  it('stores a pending merge review during the join without needing another network request', async () => {
    await begin(); const remote = await remoteBooks(), marker = remote.log.at(-1)!.hash;
    const fetch = vi.fn(async (url: string) => Response.json(url === '/api/sync/status' ? { sync: true, protocol: 2 } : { backup: remote, review: marker }));
    vi.stubGlobal('fetch', fetch);
    expect(await joinFromCode(invite, 'en', cfg.code)).toBe(true);
    expect(syncNote()).toBe(true); expect(await getKV('syncReview:' + cfg.groupId)).toBe(marker); expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('keeps this device acknowledgement when rejoining the same reviewed merge', async () => {
    await begin(); const remote = await remoteBooks(), marker = remote.log.at(-1)!.hash; await putKV('syncChecked:' + cfg.groupId, marker);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url === '/api/sync/status' ? { sync: true, protocol: 2 } : { backup: remote, review: marker })));
    expect(await joinFromCode(invite, 'en', cfg.code)).toBe(true);
    expect(await getKV('syncReview:' + cfg.groupId)).toBe(marker); expect(syncNote()).toBe(false);
  });

  it('refuses malformed merge metadata without replacing the local books', async () => {
    await begin(); const before = await loadSyncSnapshot(), remote = await remoteBooks();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url === '/api/sync/status' ? { sync: true, protocol: 2 } : { backup: remote, review: { changed: true } })));
    expect(await joinFromCode(invite, 'en', cfg.code)).toBe(false); expect(await loadSyncSnapshot()).toEqual(before);
    expect(await getKV('syncReview:' + cfg.groupId)).toBeUndefined();
  });
});
