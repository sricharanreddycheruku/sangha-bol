import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeSync, verifyBackup } from '../sync.mjs';
import { groupDigest, seal } from '../src/chain.ts';

const group = { name: 'Lakshmi', lang: 'te', savingsAmount: 100, rate: 0.02, absenceFine: 10,
  members: [{ id: 'a', name: 'Sita', code: '1', openingSavings: 0, openingLoan: 0, instalment: 0 }] };
const TOKEN = 'tok_abcdefghijklmnop1234';
const CODE = '067123';

async function books(n) {
  const log = [];
  log.push(await seal(log, { id: 's', meetingId: 'm', time: 't', type: 'start', member: null, values: { date: '2026-11-27', groupHash: await groupDigest(group) }, alternatives: [], chosenText: '', mode: 'voice', corrects: null }));
  for (let i = 1; i < n; i++) log.push(await seal(log, { id: 'e' + i, meetingId: 'm', time: 't', type: 'turn', member: 'a', values: { savings: 100, principal: 0, interest: 0, fine: 0 }, alternatives: [], chosenText: '', mode: 'voice', corrects: null }));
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

const put = (id, body) => fetch(base + id, { method: 'PUT', body: JSON.stringify({ code: CODE, ...body }) });
const get = (id, token, have = '', code = CODE) => fetch(`${base}${id}?token=${token}${have ? '&have=' + have : ''}`, { headers: { 'X-Group-Code': code } });

describe('sync server', () => {
  it('creates a group and gives the books back to the right token only', async () => {
    const log = await books(2);
    const r = await put('group0001', { token: TOKEN, backup: { group, log } });
    expect(r.status).toBe(200);
    expect((await r.json()).count).toBe(2);
    const g = await (await get('group0001', TOKEN)).json();
    expect(g.count).toBe(2);
    expect(g.head).toBe(log[1].hash);
    expect(g.backup.log).toEqual(log);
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

  it('refuses a body over the size limit and a bad group id', async () => {
    const r = await put('group0003', { token: TOKEN, backup: { group, log: [], pad: 'x'.repeat(70 * 1024) } });
    expect(r.status).toBe(413);
    expect((await get('../etc', TOKEN)).status).toBe(404);
    expect((await put('short', { token: TOKEN, backup: { group, log: [] } })).status).toBe(404);
  });

  it('limits requests per minute', async () => {
    const sync = makeSync({ dir, perMinute: 2 });
    const s = createServer((req, res) => sync(req, res, new URL(req.url, 'http://x').pathname));
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const u = `http://127.0.0.1:${s.address().port}/api/sync/group0001?token=${TOKEN}`;
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await fetch(u, { headers: { 'X-Group-Code': CODE } })).status);
    s.close();
    expect(codes).toEqual([200, 200, 429]);
  });

  it('requires the separate code even with a valid link, and stores only a salted hash', async () => {
    expect((await put('private01', { token: TOKEN, backup: { group, log: [] } })).status).toBe(200);
    for (const code of ['', '000000']) {
      const r = await get('private01', TOKEN, '', code);
      expect(r.status).toBe(403);
      expect((await r.json()).backup).toBeUndefined();
    }
    expect((await put('private01', { token: TOKEN, code: '111111', backup: { group, log: [] } })).status).toBe(403);
    expect((await get('private01', TOKEN)).status).toBe(200);
    const saved = readFileSync(join(dir, 'private01.json'), 'utf8');
    expect(saved).not.toContain(CODE);
    expect(saved).not.toContain(TOKEN);
    expect(JSON.parse(saved).codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect((await put('private02', { token: TOKEN, code: '', backup: { group, log: [] } })).status).toBe(400);
    expect((await put('private03', { token: TOKEN, code: '1234', backup: { group, log: [] } })).status).toBe(200);
  });

  it('limits code guesses for a group even when addresses change', async () => {
    expect((await put('private04', { token: TOKEN, backup: { group, log: [] } })).status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await get('private04', TOKEN, '', '999999')).status).toBe(403);
    expect((await get('private04', TOKEN, '', '999999')).status).toBe(429);
  });
});
