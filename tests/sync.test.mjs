import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeSync, verifyBackup } from '../sync.mjs';
import { groupDigest, seal } from '../src/chain.ts';

const group = { name: 'Lakshmi', lang: 'te', savingsAmount: 100, rate: 0.02, absenceFine: 10,
  members: [{ id: 'a', name: 'Sita', code: '1', openingSavings: 0, openingLoan: 0, instalment: 0 }] };
const TOKEN = 'tok_abcdefghijklmnop1234';

async function books(n) {
  const log = [];
  log.push(await seal(log, { id: 's', meetingId: 'm', time: 't', type: 'start', member: null, values: { date: '2026-11-27', groupHash: await groupDigest(group) }, alternatives: [], chosenText: '', mode: 'voice', corrects: null }));
  for (let i = 1; i < n; i++) log.push(await seal(log, { id: 'e' + i, meetingId: 'm', time: 't', type: 'turn', member: 'a', values: { savings: 100, principal: 0, interest: 0, fine: 0 }, alternatives: [], chosenText: '', mode: 'voice', corrects: i === 1 ? null : 'e' + (i - 1) }));
  return log;
}

let server, base, dir;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'sync-test-'));
  const sync = makeSync({ dir, maxBytes: 64 * 1024, perMinute: 1000 });
  server = createServer(async (req, res) => { if (!(await sync(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/api/sync/`;
});
afterAll(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

const put = (id, body) => fetch(base + id, { method: 'PUT', body: JSON.stringify(body) });
const get = (id, token, have = '') => fetch(`${base}${id}?token=${token}${have ? '&have=' + have : ''}`);

describe('sync server', () => {
  it('uses the same whole-rupee and safe-identifier policy as local imports', async () => {
    const log = await books(2);
    const { hash, prevHash, seq, ...body } = log[1];
    for (const patch of [{ savings: 0.5 }, { savings: 1e12 }, { flags: false }, { applied: 1 }]) {
      const fix = await seal(log, { ...body, id: 'fix', corrects: body.id, values: { ...body.values, ...patch } });
      expect(verifyBackup({ group, log: [...log, fix] })).toBe(false);
    }
    for (const id of ['__proto__', 'constructor', 'toString']) {
      expect(verifyBackup({ group: { ...group, members: [{ ...group.members[0], id }] }, log: [] })).toBe(false);
    }
    expect(verifyBackup({ group, log })).toBe(true);
  });

  it('creates a group and gives the books back to the right token only', async () => {
    const log = await books(2);
    const r = await put('group0001', { token: TOKEN, backup: { group, log } });
    expect(r.status).toBe(200);
    expect((await r.json()).count).toBe(2);
    const g = await (await get('group0001', TOKEN)).json();
    expect(g.count).toBe(2);
    expect(g.head).toBe(log[1].hash);
    expect(g.backup.log).toEqual(log);
    const authenticated = await fetch(base + 'group0001', { headers: { Authorization: `Bearer ${TOKEN}` } });
    expect(authenticated.status).toBe(200);
    expect((await authenticated.json()).backup.log).toEqual(log);
    expect((await fetch(base + 'group0001')).status).toBe(403);
    expect((await fetch(base + 'group0001?token=' + TOKEN, { headers: { Authorization: 'Bearer wrong_token_wrong_token' } })).status).toBe(403);
    // same head: only the count and head come back
    expect((await (await get('group0001', TOKEN, log[1].hash)).json()).backup).toBeUndefined();
    expect((await get('nosuchgroup', TOKEN)).status).toBe(404);
  });

  it('refuses a wrong token with 403 on read and write', async () => {
    expect((await get('group0001', 'wrong_token_wrong_token')).status).toBe(403);
    expect((await put('group0001', { token: 'wrong_token_wrong_token', backup: { group, log: await books(3) } })).status).toBe(403);
  });

  it('keeps a log that extends the stored one and answers 409 with the stored copy otherwise', async () => {
    const log = await books(3);
    expect((await put('group0001', { token: TOKEN, backup: { group, log } })).status).toBe(200);
    // a shorter log, and a log that forks after the first entry
    expect((await put('group0001', { token: TOKEN, backup: { group, log: log.slice(0, 2) } })).status).toBe(409);
    const fork = log.slice(0, 1);
    fork.push(await seal(fork, { id: 'x', meetingId: 'm', time: 't', type: 'turn', member: 'a', values: { savings: 50, principal: 0, interest: 0, fine: 0 }, alternatives: [], chosenText: '', mode: 'voice', corrects: null }));
    const r = await put('group0001', { token: TOKEN, backup: { group, log: fork } });
    expect(r.status).toBe(409);
    const body = await r.json();
    expect(body.count).toBe(3);
    expect(body.backup.log).toEqual(log);
  });

  it('refuses books whose chain does not hold, or whose setup was changed', async () => {
    const log = await books(4);
    const bad = log.map((e, i) => (i === 3 ? { ...e, values: { ...e.values, savings: 600 } } : e));
    expect((await put('group0001', { token: TOKEN, backup: { group, log: bad } })).status).toBe(422);
    expect((await put('group0002', { token: TOKEN, backup: { group: { ...group, savingsAmount: 1 }, log } })).status).toBe(422);
    expect((await put('group0002', { token: TOKEN, backup: { group, log: 'x' } })).status).toBe(422);
    expect(verifyBackup({ group: { ...group, lang: 'en' }, log })).toBe(true);
    expect((await (await get('group0001', TOKEN)).json()).count).toBe(3);
  });

  it('rejects duplicate transaction identifiers despite a valid chain of hashes', async () => {
    const log = await books(2);
    const { hash, prevHash, seq, ...body } = log[1];
    log.push(await seal(log, body));
    expect(verifyBackup({ group, log })).toBe(false);
    expect((await put('group0004', { token: TOKEN, backup: { group, log } })).status).toBe(422);
  });

  it('rejects invalid group data and invalid money even when the ledger is correctly sealed', async () => {
    const log = await books(1);
    expect(verifyBackup({ group: { ...group, savingsAmount: -100 }, log: [] })).toBe(false);
    expect(verifyBackup({ group: { ...group, members: [group.members[0], group.members[0]] }, log: [] })).toBe(false);
    const body = { id: 'bad', meetingId: 'm', time: 't', type: 'turn', member: 'a', values: { savings: -50, principal: 0, interest: 0, fine: 0 }, alternatives: [], chosenText: '', mode: 'voice', corrects: null };
    const invalid = [...log, await seal(log, body)];
    expect(verifyBackup({ group, log: invalid })).toBe(false);
    expect((await put('groupbad1', { token: TOKEN, backup: { group, log: invalid } })).status).toBe(422);
    const missing = [...log, await seal(log, { ...body, member: 'unknown', values: { ...body.values, savings: 50 } })];
    expect(verifyBackup({ group, log: missing })).toBe(false);
  });

  it('does not silently replace a group setup when the ledger is still empty', async () => {
    expect((await put('setupcheck1', { token: TOKEN, backup: { group, log: [] } })).status).toBe(200);
    const changed = { ...group, savingsAmount: group.savingsAmount + 100 };
    const head = '0'.repeat(64);
    const r = await fetch(base + 'setupcheck1?have=' + head + '&setup=' + await groupDigest(changed), { headers: { Authorization: 'Bearer ' + TOKEN } });
    expect(r.status).toBe(200);
    expect((await r.json()).backup.group.savingsAmount).toBe(group.savingsAmount);
    expect((await put('setupcheck1', { token: TOKEN, backup: { group: changed, log: [] } })).status).toBe(409);
    const languageOnly = { ...group, lang: 'hi' };
    expect((await put('setupcheck1', { token: TOKEN, backup: { group: languageOnly, log: [] } })).status).toBe(200);
    const same = await fetch(base + 'setupcheck1?have=' + head + '&setup=' + await groupDigest(group), { headers: { Authorization: 'Bearer ' + TOKEN } });
    expect((await same.json()).backup).toBeUndefined();
  });

  it('rejects correctly sealed duplicate turns and writes after close', async () => {
    const log = await books(2);
    const { hash, prevHash, seq, ...body } = log[1];
    const duplicate = [...log, await seal(log, { ...body, id: 'duplicate' })];
    expect((await put('badmeeting1', { token: TOKEN, backup: { group, log: duplicate } })).status).toBe(422);
    const closed = [...log, await seal(log, { ...body, id: 'closed', type: 'close', member: null, values: {} })];
    const late = [...closed, await seal(closed, { ...body, id: 'late', corrects: 'e1' })];
    expect((await put('badmeeting2', { token: TOKEN, backup: { group, log: late } })).status).toBe(422);
  });

  it('refuses a body over the size limit and a bad group id', async () => {
    const r = await put('group0003', { token: TOKEN, backup: { group, log: [], pad: 'x'.repeat(70 * 1024) } });
    expect(r.status).toBe(413);
    expect((await get('../etc', TOKEN)).status).toBe(404);
    expect((await put('short', { token: TOKEN, backup: { group, log: [] } })).status).toBe(404);
  });

  it('fails closed on an unreadable record instead of overwriting it', async () => {
    const file = join(dir, 'corrupted.json');
    writeFileSync(file, '{invalid json');
    expect((await get('corrupted', TOKEN)).status).toBe(500);
    expect((await put('corrupted', { token: TOKEN, backup: { group, log: [] } })).status).toBe(500);
    expect(readFileSync(file, 'utf8')).toBe('{invalid json');
  });

  it('enforces the group limit under concurrent first writes', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'sync-cap-'));
    const sync = makeSync({ dir: folder, maxGroups: 1 });
    const s = createServer((req, res) => sync(req, res, new URL(req.url, 'http://x').pathname));
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    try {
      const u = `http://127.0.0.1:${s.address().port}/api/sync/`;
      const codes = await Promise.all(['newgroup01', 'newgroup02', 'newgroup03'].map(async (id) =>
        (await fetch(u + id, { method: 'PUT', body: JSON.stringify({ token: TOKEN, backup: { group, log: [] } }) })).status
      ));
      expect(codes.sort((a, b) => a - b)).toEqual([200, 507, 507]);
    } finally {
      await new Promise((r) => s.close(r));
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('limits requests per minute', async () => {
    const sync = makeSync({ dir, perMinute: 2 });
    const s = createServer((req, res) => sync(req, res, new URL(req.url, 'http://x').pathname));
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const u = `http://127.0.0.1:${s.address().port}/api/sync/group0001?token=${TOKEN}`;
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await fetch(u)).status);
    s.close();
    expect(codes).toEqual([200, 200, 429]);
  });
});
