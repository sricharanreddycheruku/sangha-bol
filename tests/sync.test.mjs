import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { request } from 'node:http';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  it('identifies server sync support without credentials or any books', async () => {
    const r = await fetch(base + 'status');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ sync: true, protocol: 2 });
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
    const bearer = await fetch(base + 'group0001', { headers: { Authorization: `Bearer ${TOKEN}`, 'X-Group-Code': CODE } });
    expect(bearer.status).toBe(200);
    expect((await bearer.json()).backup.log).toEqual(log);
    expect((await fetch(base + 'group0001', { headers: { 'X-Group-Code': CODE } })).status).toBe(403);
    // a header, when sent, wins over a query token
    expect((await fetch(base + 'group0001?token=' + TOKEN, { headers: { Authorization: 'Bearer wrong_token_wrong_token', 'X-Group-Code': CODE } })).status).toBe(403);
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

  it('checks existing credentials before validating malformed uploads and counts their code guesses', async () => {
    expect((await put('authfirst', { token: TOKEN, backup: { group, log: [] } })).status).toBe(200);
    for (let i = 0; i < 5; i++) {
      const r = await put('authfirst', { token: TOKEN, code: '999999', backup: null });
      expect(r.status).toBe(403); expect(await r.json()).toEqual({ error: 'wrong group code' });
    }
    expect((await put('authfirst', { token: TOKEN, backup: null })).status).toBe(429);
    expect(JSON.parse(readFileSync(join(dir, 'authfirst.json'), 'utf8')).backup).toEqual({ group, log: [] });
  });

  it('still validates authorized uploads and never changes stored books on rejection', async () => {
    const backup = { group, log: await books(2) };
    expect((await put('authvalid', { token: TOKEN, backup })).status).toBe(200);
    const stored = readFileSync(join(dir, 'authvalid.json'), 'utf8');
    expect((await put('authvalid', { token: TOKEN, backup: null })).status).toBe(422);
    expect((await put('authvalid', { token: TOKEN, backup: { group, log: [] } })).status).toBe(409);
    expect(readFileSync(join(dir, 'authvalid.json'), 'utf8')).toBe(stored);
    expect((await put('newbad001', { token: TOKEN, backup: null })).status).toBe(422);
  });

  it('rejects malformed and deeply nested JSON without breaking later requests', async () => {
    for (const body of ['{', 'null', '[]', '{"token":4}', '{"__proto__":{"admin":true}}']) {
      const r = await fetch(base + 'hostile01', { method: 'PUT', body });
      expect(r.status).toBe(400);
    }
    let nested = {};
    for (let i = 0; i < 40; i++) nested = { child: nested };
    expect((await put('hostile01', { token: TOKEN, backup: { group, log: [], nested } })).status).toBe(422);
    expect((await get('group0001', TOKEN)).status).toBe(200);
  });

  it('responds 413 to a chunked oversized body without resetting the connection', async () => {
    const status = await new Promise((done, fail) => {
      const req = request(base + 'hostile02', { method: 'PUT', headers: { 'Transfer-Encoding': 'chunked' } }, (r) => { r.resume(); r.on('end', () => done(r.statusCode)); });
      req.on('error', fail);
      req.write('x'.repeat(40 * 1024)); req.end('x'.repeat(40 * 1024));
    });
    expect(status).toBe(413);
  });

  it('rejects hostile values, duplicate ids and unknown members even when correctly hashed', async () => {
    const start = (await books(1))[0];
    const turn = (await books(2))[1];
    for (const change of [{ member: 'stranger' }, { id: start.id }, { values: { ...turn.values, savings: -1 } }, { mode: 'delete' }, { corrects: 'missing' }]) {
      // Use only the entry body when sealing, as the app does.
      const { seq, hash, prevHash, ...body } = { ...turn, ...change };
      const log = [start, await seal([start], body)];
      expect((await put('hostile03', { token: TOKEN, backup: { group, log } })).status).toBe(422);
    }
    const poisoned = { ...group, members: [{ ...group.members[0], id: '__proto__' }] };
    expect((await put('hostile03', { token: TOKEN, backup: { group: poisoned, log: [] } })).status).toBe(422);
    expect((await put('hostile03', { token: TOKEN, backup: { group: { ...group, members: [...group.members, ...group.members] }, log: [] } })).status).toBe(422);
  });

  it('never changes group setup underneath an existing group, including empty books', async () => {
    expect((await put('setup0001', { token: TOKEN, backup: { group, log: [] } })).status).toBe(200);
    expect((await put('setup0001', { token: TOKEN, backup: { group: { ...group, name: 'Changed' }, log: [] } })).status).toBe(422);
    expect((await put('setup0001', { token: TOKEN, backup: { group: { ...group, lang: 'hi' }, log: [] } })).status).toBe(200);
  });

  it('serializes simultaneous forks, so only one can replace a common prefix', async () => {
    const log = await books(2);
    const { seq, hash, prevHash, ...body } = log[1];
    const fork = [log[0], await seal([log[0]], { ...body, id: 'fork', values: { ...body.values, savings: 200 } })];
    await put('racing001', { token: TOKEN, backup: { group, log: log.slice(0, 1) } });
    const responses = await Promise.all([log, fork].map((l) => put('racing001', { token: TOKEN, backup: { group, log: l } })));
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const stored = (await (await get('racing001', TOKEN)).json()).backup;
    expect(verifyBackup(stored)).toBe(true);
    expect(stored.log).toHaveLength(2);
  });

  it('keeps books and hashed credentials across a server restart, including a large log', async () => {
    const log = await books(3000);
    const largeDir = mkdtempSync(join(tmpdir(), 'sync-large-'));
    let s;
    const open = async () => {
      const sync = makeSync({ dir: largeDir });
      s = createServer((req, res) => sync(req, res, new URL(req.url, 'http://x').pathname));
      await new Promise((r) => s.listen(0, '127.0.0.1', r));
      return `http://127.0.0.1:${s.address().port}/api/sync/large0001`;
    };
    try {
      let u = await open();
      const payload = JSON.stringify({ token: TOKEN, code: CODE, backup: { group, log } });
      expect((await fetch(u, { method: 'PUT', body: payload })).status).toBe(200);
      await new Promise((r) => s.close(r));
      u = await open();
      const r = await fetch(u + '?token=' + TOKEN, { headers: { 'X-Group-Code': CODE } });
      const data = await r.json();
      expect(data.count).toBe(3000);
      expect(data.backup.log).toEqual(log);
      expect(verifyBackup(data.backup)).toBe(true);
      expect((await fetch(u + '?token=' + TOKEN, { headers: { 'X-Group-Code': '000000' } })).status).toBe(403);
      expect((await fetch(u, { method: 'PUT', body: payload })).status).toBe(200);
    } finally { if (s?.listening) await new Promise((r) => s.close(r)); rmSync(largeDir, { recursive: true, force: true }); }
  }, 20000);

  it('does not overwrite an unreadable stored record as a new group', async () => {
    writeFileSync(join(dir, 'corrupt01.json'), '{');
    expect((await put('corrupt01', { token: TOKEN, backup: { group, log: [] } })).status).toBe(500);
    expect(readFileSync(join(dir, 'corrupt01.json'), 'utf8')).toBe('{');
  });

  it('bounds concurrent new groups and ignores forged forwarding headers for rate limits', async () => {
    const isolated = mkdtempSync(join(tmpdir(), 'sync-limits-'));
    const sync = makeSync({ dir: isolated, maxGroups: 1, perMinute: 4 });
    const s = createServer((req, res) => sync(req, res, new URL(req.url, 'http://x').pathname));
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const u = `http://127.0.0.1:${s.address().port}/api/sync/`;
    try {
      const responses = await Promise.all(['capacity1', 'capacity2'].map((id) => fetch(u + id, { method: 'PUT', body: JSON.stringify({ token: TOKEN, code: CODE, backup: { group, log: [] } }) })));
      expect(responses.map((r) => r.status).sort()).toEqual([200, 507]);
      const statuses = [];
      for (let i = 0; i < 3; i++) statuses.push((await fetch(u + 'capacity3', { headers: { 'X-Forwarded-For': `10.0.0.${i}` } })).status);
      expect(statuses).toEqual([404, 404, 429]);
    } finally { await new Promise((r) => s.close(r)); rmSync(isolated, { recursive: true, force: true }); }
  });

  it('serializes simultaneous code guesses and accepts a valid code after the minute expires', async () => {
    const isolated = mkdtempSync(join(tmpdir(), 'sync-code-limit-')); let clock = 1000;
    const sync = makeSync({ dir: isolated, now: () => clock });
    const s = createServer((req, res) => sync(req, res, new URL(req.url, 'http://x').pathname));
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const u = `http://127.0.0.1:${s.address().port}/api/sync/parallel1`;
    try {
      expect((await fetch(u, { method: 'PUT', body: JSON.stringify({ token: TOKEN, code: CODE, backup: { group, log: [] } }) })).status).toBe(200);
      const results = await Promise.all(Array.from({ length: 12 }, () => fetch(u + '?token=' + TOKEN, { headers: { 'X-Group-Code': '999999' } })));
      expect(results.filter((r) => r.status === 403)).toHaveLength(5);
      expect(results.filter((r) => r.status === 429)).toHaveLength(7);
      clock += 60000;
      expect((await fetch(u + '?token=' + TOKEN, { headers: { 'X-Group-Code': CODE } })).status).toBe(200);
    } finally { await new Promise((r) => s.close(r)); rmSync(isolated, { recursive: true, force: true }); }
  });

  it('rejects unsafe money and principal reduction above the cash actually paid', async () => {
    const [start, turn] = await books(2), { seq, hash, prevHash, ...body } = turn;
    for (const values of [{ ...turn.values, savings: 1e100 }, { ...turn.values, applied: 1 }, { ...turn.values, principal: 50, applied: 51 }]) {
      const log = [start, await seal([start], { ...body, values })];
      expect((await put('money0001', { token: TOKEN, backup: { group, log } })).status).toBe(422);
    }
    expect((await put('money0002', { token: TOKEN, backup: { group: { ...group, rate: 2 }, log: [] } })).status).toBe(422);
  });

  it('rejects combined cash above the safe range even when every amount is individually safe', async () => {
    const log = await books(1), { seq, hash, prevHash, ...turn } = (await books(2))[1];
    const half = Math.floor(Number.MAX_SAFE_INTEGER / 2);
    const safe = { savings: half, principal: Number.MAX_SAFE_INTEGER - half, interest: 0, fine: 0 };
    const accepted = [...log, await seal(log, { ...turn, values: safe })];
    expect((await put('cashsafe1', { token: TOKEN, backup: { group, log: accepted } })).status).toBe(200);
    const overflow = [...log, await seal(log, { ...turn, values: { ...safe, interest: 1 } })];
    expect((await put('cashbad01', { token: TOKEN, backup: { group, log: overflow } })).status).toBe(422);
  });

  it.each(['savings', 'loan'])('bounds cumulative %s balances across opening amounts and new entries', async (kind) => {
    const changed = { ...group, members: [{ ...group.members[0], [kind === 'savings' ? 'openingSavings' : 'openingLoan']: Number.MAX_SAFE_INTEGER }] };
    const { seq, hash, prevHash, ...start } = (await books(1))[0];
    const log = [await seal([], { ...start, values: { date: '2026-11-27', groupHash: await groupDigest(changed) } })];
    const values = kind === 'savings' ? { savings: 1, principal: 0, interest: 0, fine: 0 } : { amount: 1, months: 1, decision: 'given', purpose: 'goats' };
    const extra = await seal(log, { id: 'overflow', meetingId: 'm', time: 't', type: kind === 'savings' ? 'turn' : 'loan', member: 'a', values, alternatives: [], chosenText: '', mode: 'keypad', corrects: null });
    expect(verifyBackup({ group: changed, log })).toBe(true);
    expect((await put('totalbad' + kind, { token: TOKEN, backup: { group: changed, log: [...log, extra] } })).status).toBe(422);
  });

  it('checks loan decisions, purposes and whole months even with a valid hash chain', async () => {
    const log = await books(1);
    const loan = { id: 'loan1', meetingId: 'm', time: 't', type: 'loan', member: 'a', values: { amount: 1000, months: 10, decision: 'given', purpose: 'goats', rate: 0.02 }, alternatives: [], chosenText: '', mode: 'voice', corrects: null };
    expect(verifyBackup({ group, log: [...log, await seal(log, loan)] })).toBe(true);
    for (const change of [{ decision: 'steal' }, { months: 1.5 }, { purpose: {} }, { rate: 1 }, { amount: 1e100 }]) {
      const bad = [...log, await seal(log, { ...loan, values: { ...loan.values, ...change } })];
      expect((await put('loanbad01', { token: TOKEN, backup: { group, log: bad } })).status).toBe(422);
    }
  });

  it('requires corrections to form a chain instead of undoing the same turn twice', async () => {
    const log = await books(2), { seq, hash, prevHash, ...turn } = log[1];
    const first = await seal(log, { ...turn, id: 'correct1', corrects: turn.id }); log.push(first);
    const second = await seal(log, { ...turn, id: 'correct2', corrects: turn.id });
    expect(verifyBackup({ group, log: [...log, second] })).toBe(false);
    const good = await seal(log, { ...turn, id: 'correct2', corrects: first.id });
    expect(verifyBackup({ group, log: [...log, good] })).toBe(true);
  });

  it('does not treat valid JSON with an invalid stored shape as a free group slot', async () => {
    for (const [i, contents] of ['null', '[]', 'false', '{"backup":{}}'].entries()) {
      const id = 'broken00' + i; writeFileSync(join(dir, id + '.json'), contents);
      expect((await put(id, { token: TOKEN, backup: { group, log: [] } })).status).toBe(500);
      expect(readFileSync(join(dir, id + '.json'), 'utf8')).toBe(contents);
    }
  });

  it('stores a merge review marker and sends it even when the client already has the same head', async () => {
    const log = await books(4), id = 'review001';
    await put(id, { token: TOKEN, backup: { group, log: log.slice(0, 2) } });
    const r = await put(id, { token: TOKEN, review: true, backup: { group, log: log.slice(0, 3) } });
    expect((await r.json()).review).toBe(log[2].hash);
    expect((await (await get(id, TOKEN, log[2].hash)).json()).review).toBe(log[2].hash);
    await put(id, { token: TOKEN, review: false, backup: { group, log } });
    expect((await (await get(id, TOKEN)).json()).review).toBe(log[2].hash);
    expect(JSON.parse(readFileSync(join(dir, id + '.json'), 'utf8')).reviewHead).toBe(log[2].hash);
    expect((await put(id, { token: TOKEN, review: 'checked', backup: { group, log } })).status).toBe(400);
  });

  it('times out an unfinished upload, closes its connection, and keeps serving valid books', async () => {
    const isolated = mkdtempSync(join(tmpdir(), 'sync-timeout-'));
    const sync = makeSync({ dir: isolated, bodyTimeoutMs: 30 });
    const s = createServer((req, res) => sync(req, res, new URL(req.url, 'http://x').pathname));
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const u = `http://127.0.0.1:${s.address().port}/api/sync/timeout01`;
    try {
      const result = await new Promise((done, fail) => {
        let answered = false;
        const req = request(u, { method: 'PUT', headers: { 'Content-Length': '1000' } }, (r) => {
          answered = true; let body = ''; r.on('data', (c) => { body += c; });
          r.on('end', () => done({ status: r.statusCode, connection: r.headers.connection, body: JSON.parse(body) }));
          r.on('error', fail); req.end();
        });
        req.on('error', (e) => { if (!answered) fail(e); }); req.write('{');
      });
      expect(result).toEqual({ status: 408, connection: 'close', body: { error: 'body timed out' } });
      expect((await fetch(u, { method: 'PUT', body: JSON.stringify({ token: TOKEN, code: CODE, backup: { group, log: [] } }) })).status).toBe(200);
      expect((await fetch(u + '?token=' + TOKEN, { headers: { 'X-Group-Code': CODE } })).status).toBe(200);
    } finally { await new Promise((r) => s.close(r)); rmSync(isolated, { recursive: true, force: true }); }
  });

  it('releases an aborted upload without taking the group write lock or crashing the handler', async () => {
    const u = base + 'aborted01';
    await new Promise((done) => {
      const req = request(u, { method: 'PUT', headers: { 'Content-Length': '1000' } });
      req.on('error', () => {}); req.on('close', done); req.write('{');
      setTimeout(() => req.destroy(), 20);
    });
    expect((await put('aborted01', { token: TOKEN, backup: { group, log: [] } })).status).toBe(200);
    expect((await get('aborted01', TOKEN)).status).toBe(200);
  });

  it('bounds concurrent requests while keeping health checks available and releases slots after aborts', async () => {
    const isolated = mkdtempSync(join(tmpdir(), 'sync-concurrent-'));
    const sync = makeSync({ dir: isolated, maxConcurrent: 2, bodyTimeoutMs: 1000 });
    let received = 0, entered, aborted;
    const uploadsEntered = new Promise((r) => { entered = r; });
    const uploadAborted = new Promise((r) => { aborted = r; });
    const s = createServer((req, res) => {
      if (req.method === 'PUT' && ++received === 2) entered();
      req.on('aborted', aborted);
      sync(req, res, new URL(req.url, 'http://x').pathname);
    });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    const root = `http://127.0.0.1:${s.address().port}/api/sync/`, held = [];
    try {
      for (const id of ['waiting01', 'waiting02']) {
        const req = request(root + id, { method: 'PUT', headers: { 'Content-Length': '1000' } });
        req.on('error', () => {}); req.write('{'); held.push(req);
      }
      await uploadsEntered;
      const busy = await fetch(root + 'waiting03', { method: 'PUT', body: '{}' });
      expect(busy.status).toBe(503); expect(await busy.json()).toEqual({ error: 'sync busy' });
      expect(busy.headers.get('connection')).toBe('close'); expect(busy.headers.get('retry-after')).toBe('2');
      expect((await fetch(root + 'waiting03')).status).toBe(503);
      expect((await fetch(root + 'status')).status).toBe(200);
      held[0].destroy(); await uploadAborted;
      const payload = JSON.stringify({ token: TOKEN, code: CODE, backup: { group, log: [] } });
      expect((await fetch(root + 'waiting03', { method: 'PUT', body: payload })).status).toBe(200);
      held[1].destroy();
      expect((await fetch(root + 'waiting03' + '?token=' + TOKEN, { headers: { 'X-Group-Code': CODE } })).status).toBe(200);
    } finally {
      held.forEach((req) => req.destroy()); await new Promise((r) => s.close(r)); rmSync(isolated, { recursive: true, force: true });
    }
  });

  it('holds a request slot until a slow response finishes or its connection closes', async () => {
    class SlowResponse extends EventEmitter {
      headersSent = false; writableFinished = false; destroyed = false;
      writeHead(status) { this.statusCode = status; this.headersSent = true; }
      end(body) { this.body = body; }
      destroy() { this.destroyed = true; this.emit('close'); }
      finish() { this.writableFinished = true; this.emit('finish'); }
    }
    const sync = makeSync({ dir: join(dir, 'slow-responses'), maxConcurrent: 1 });
    const request = async (path = '/api/sync/slowreply') => {
      const res = new SlowResponse(); await sync({ method: 'GET', url: path, socket: { remoteAddress: '127.0.0.1' } }, res, path); return res;
    };
    const first = await request(); expect(first.statusCode).toBe(404);
    expect((await request()).statusCode).toBe(503);
    expect((await request('/api/sync/status')).statusCode).toBe(200);
    first.finish(); expect(first.listenerCount('close')).toBe(0);
    const second = await request(); expect(second.statusCode).toBe(404);
    expect((await request()).statusCode).toBe(503);
    second.destroy(); expect(second.listenerCount('finish')).toBe(0);
    const last = await request(); expect(last.statusCode).toBe(404); last.finish();
  });
});
