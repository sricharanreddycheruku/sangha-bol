// Dependency-free smoke suite for Node 22+. Run: npm run test:core
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeSync, verifyBackup } from '../sync.mjs';
import { checkMeetingEvents, validGroup, validEntryValues } from '../meeting-rules.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const canonical = (v) => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
  : JSON.stringify(v);
const group = { name: 'Sample', lang: 'te', savingsAmount: 100, rate: .01, absenceFine: 0,
  members: [{ id: 'a', name: 'A', code: '1', openingSavings: 0, openingLoan: 0, instalment: 0 }] };
const { lang, ...setup } = group;
const token = 'a_secret_token_1234567890';
const genesis = '0'.repeat(64);
const seal = (log, b) => {
  const body = { time: 't', alternatives: [], chosenText: '', mode: 'keypad', corrects: null, meetingId: 'm', ...b, seq: log.length };
  const prevHash = log.at(-1)?.hash ?? genesis;
  return [...log, { ...body, prevHash, hash: sha(prevHash + canonical(body)) }];
};
const start = seal([], { id: 'start', type: 'start', member: null, values: { date: '2026-11-29', groupHash: sha(canonical(setup)) } });
const values = { savings: 100, principal: 0, interest: 0, fine: 0 };
const turn = seal(start, { id: 'payment', type: 'turn', member: 'a', values });
const fixed = seal(turn, { id: 'correction', type: 'turn', member: 'a', corrects: 'payment', values: { ...values, savings: 200 } });
const closed = seal(fixed, { id: 'close', type: 'close', member: null, values: {} });
const duplicate = seal(turn, { id: 'duplicate', type: 'turn', member: 'a', values });
const late = seal(closed, { id: 'late', type: 'turn', member: 'a', corrects: 'correction', values });

test('valid meeting history, corrections and close are accepted', () => {
  for (const log of [[], start, turn, fixed, closed]) {
    assert.equal(checkMeetingEvents(log).ok, true);
    assert.equal(verifyBackup({ group, log }), true);
  }
});
test('hash-valid duplicate and late payments are rejected', () => {
  for (const log of [duplicate, late]) {
    assert.equal(checkMeetingEvents(log).ok, false);
    assert.equal(verifyBackup({ group, log }), false);
  }
});
test('unsafe monetary fields and malformed metadata are rejected', () => {
  for (const patch of [{ savings: .5 }, { savings: 1e12 }, { flags: false }, { applied: 1 }, { expected: { savings: 100 } }]) {
    const log = seal(turn, { id: 'bad', type: 'turn', member: 'a', corrects: 'payment', values: { ...values, ...patch } });
    assert.equal(validEntryValues(log.at(-1), new Set(['a'])), false);
    assert.equal(verifyBackup({ group, log }), false);
  }
});
test('invalid group setup cannot become a server ledger', () => {
  for (const id of ['__proto__', 'constructor', 'toString']) {
    const g = { ...group, members: [{ ...group.members[0], id }] };
    assert.equal(validGroup(g), false);
    assert.equal(verifyBackup({ group: g, log: [] }), false);
  }
  for (const patch of [{ rate: 1 }, { name: ' ' }, { members: [] }, { absenceFine: .1 }]) {
    assert.equal(verifyBackup({ group: { ...group, ...patch }, log: [] }), false);
  }
});
test('loan terms require positive integral amount/months and allow zero interest', () => {
  for (const patch of [{ months: 1.5 }, { amount: 100.5 }, { amount: 0 }, { rate: 1 }, { purpose: { bad: 1 } }]) {
    const log = seal(start, { id: 'loan', type: 'loan', member: 'a', values: { amount: 100, months: 3, decision: 'given', ...patch } });
    assert.equal(verifyBackup({ group, log }), false);
  }
  const log = seal(start, { id: 'loan', type: 'loan', member: 'a', values: { amount: 100, months: 3, decision: 'given', rate: 0 } });
  assert.equal(verifyBackup({ group, log }), true);
});
test('preserves original receipt evidence on rebase and rejects forged origins', () => {
  const original = turn.at(-1);
  const prefix = seal(start, { id: 'mark', type: 'attendance', member: 'a', values: { status: 'present' } });
  const { hash, prevHash, seq, ...body } = original;
  const origin = { hash, prevHash, seq };
  const merged = seal(prefix, { ...body, receiptOrigin: origin });
  assert.notEqual(merged.at(-1).hash, hash);
  assert.equal(verifyBackup({ group, log: merged }), true);
  const altered = seal(prefix, { ...body, values: { ...body.values, savings: 999 }, receiptOrigin: origin });
  assert.equal(verifyBackup({ group, log: altered }), false);
  const forged = seal(prefix, { ...body, receiptOrigin: { ...origin, hash: 'f'.repeat(64) } });
  assert.equal(verifyBackup({ group, log: forged }), false);
});
test('HTTP sync rejects invalid/stale history, requires a token and preserves the accepted ledger', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sangha-core-'));
  const handle = makeSync({ dir });
  const server = createServer((req, res) => handle(req, res, new URL(req.url, 'http://localhost').pathname));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/sync/group1234';
  const put = (log, g = group, t = token) => fetch(url, { method: 'PUT', body: JSON.stringify({ token: t, backup: { group: g, log } }) });
  const get = (t = token, q = '') => fetch(url + q, { headers: { Authorization: 'Bearer ' + t } });
  try {
    assert.equal((await put(turn)).status, 200);
    assert.equal((await put(duplicate)).status, 422);
    assert.equal((await put(fixed)).status, 200);
    assert.equal((await put(closed)).status, 200);
    assert.equal((await put(late)).status, 422);
    assert.equal((await put(turn)).status, 409);
    assert.equal((await get('wrong_token_123456789')).status, 403);
    assert.equal((await get()).headers.get('cache-control'), 'no-store');
    assert.deepEqual((await (await get()).json()).backup.log, closed);
    const unchanged = await (await get(token, '?have=' + closed.at(-1).hash + '&setup=' + sha(canonical(setup)))).json();
    assert.equal(unchanged.backup, undefined);
    const wrongSetup = await (await get(token, '?have=' + closed.at(-1).hash + '&setup=wrong')).json();
    assert.equal(wrongSetup.backup.group.name, group.name);
    const record = JSON.parse(await readFile(join(dir, 'group1234.json'), 'utf8'));
    assert.equal(record.tokenHash, sha(token));
    assert.equal(JSON.stringify(record).includes(token), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
