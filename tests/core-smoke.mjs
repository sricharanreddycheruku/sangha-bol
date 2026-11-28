// Dependency-free smoke suite for Node 22+. Run: npm run test:core
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeSync, verifyBackup } from '../sync.mjs';
import { checkMeetingEvents, validGroup, validEntryValues, makeReconciliation, validReconciliation, makeLoanVote, validLoanVote, voteAllowsLoan, voteAttendanceConflict } from '../meeting-rules.mjs';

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

test('policy 1 verifies payment, disbursement and closing totals across the whole history', () => {
  const s = seal([], { id: 'start', type: 'start', member: null, values: { date: '2026-11-29', financialRules: 1, groupHash: sha(canonical(setup)) } });
  const marked = seal(s, { id: 'mark', type: 'attendance', member: 'a', values: { status: 'present' } });
  const paid = seal(marked, { id: 'pay', type: 'turn', member: 'a', values });
  const given = { id: 'loan', type: 'loan', member: 'a', values: { amount: 100, months: 2, decision: 'given', instalment: 50 } };
  const loaned = seal(paid, given);
  const summary = { totals: { present: 1, savings: 100, principal: 0, interest: 0, fines: 0, loansGiven: 100, cash: 0 }, absentUnpaid: [], unmarked: [], unpaidPresent: [], incompleteAcknowledged: false };
  assert.equal(verifyBackup({ group, log: seal(loaned, { id: 'close', type: 'close', member: null, values: summary }) }), true);
  for (const log of [
    seal(s, { id: 'pay', type: 'turn', member: 'a', values }),
    seal(marked, { id: 'pay', type: 'turn', member: 'a', values: { ...values, principal: 1 } }),
    seal(marked, given),
    seal(paid, { ...given, values: { ...given.values, instalment: 1 } }),
    seal(loaned, { ...given, id: 'loan2' }),
    seal(loaned, { id: 'fix', type: 'turn', member: 'a', corrects: 'pay', values }),
    seal(loaned, { id: 'close', type: 'close', member: null, values: { ...summary, totals: { ...summary.totals, cash: 1 } } }),
    seal(loaned, { id: 'close', type: 'close', member: null, values: { ...summary, incompleteAcknowledged: true } }),
  ]) assert.equal(verifyBackup({ group, log }), false, log.at(-1).id);
});
test('policy 1 uses historical remaining balances and accepts correction before new disbursement', () => {
  const legacy = seal(seal(start, { id: 'oldloan', type: 'loan', member: 'a', values: { amount: 100, months: 2, decision: 'given' } }), { id: 'oldclose', type: 'close', member: null, values: {} });
  const next = (log, body) => seal(log, { meetingId: 'next', ...body });
  let log = next(legacy, { id: 'nextstart', type: 'start', member: null, values: { date: '2026-12-29', financialRules: 1 } });
  log = next(log, { id: 'mark', type: 'attendance', member: 'a', values: { status: 'present' } });
  log = next(log, { id: 'pay', type: 'turn', member: 'a', values: { ...values, principal: 50 } });
  const loan = { id: 'newloan', type: 'loan', member: 'a', values: { amount: 200, months: 2, decision: 'given' } };
  assert.equal(verifyBackup({ group, log: next(log, loan) }), false);
  log = next(log, { id: 'fix', type: 'turn', member: 'a', corrects: 'pay', values: { ...values, principal: 100 } });
  assert.equal(verifyBackup({ group, log: next(log, loan) }), true);
  assert.equal(verifyBackup({ group, log: next(log, { id: 'over', type: 'turn', member: 'a', corrects: 'fix', values: { ...values, principal: 101 } }) }), false);
});
test('policy 1 closes incomplete records only with accurate gap lists and acknowledgment', () => {
  const s = seal([], { id: 'start', type: 'start', member: null, values: { date: '2026-11-29', financialRules: 1 } });
  const summary = { totals: { present: 0, savings: 0, principal: 0, interest: 0, fines: 0, loansGiven: 0, cash: 0 }, absentUnpaid: [], unmarked: ['a'], unpaidPresent: [], incompleteAcknowledged: true };
  const close = (values) => seal(s, { id: 'close', type: 'close', member: null, values });
  assert.equal(verifyBackup({ group, log: close(summary) }), true);
  assert.equal(verifyBackup({ group, log: close({ ...summary, unmarked: [] }) }), false);
  assert.equal(verifyBackup({ group, log: close({ ...summary, incompleteAcknowledged: false }) }), false);
});

test('cash reconciliation distinguishes zero, absent count, matched deposit/withdraw and explained difference', () => {
  assert.deepEqual(makeReconciliation(0, '', 'deposit'), { status: 'not_counted' });
  assert.deepEqual(makeReconciliation(0, '0', 'withdraw'), { status: 'matched', actual: 0, difference: 0, note: '' });
  assert.deepEqual(makeReconciliation(-100, '100', 'withdraw'), { status: 'matched', actual: -100, difference: 0, note: '' });
  assert.deepEqual(makeReconciliation(100, '90', 'deposit', ' Count short '), { status: 'difference', actual: 90, difference: -10, note: 'Count short' });
  for (const text of ['-1', '1.5', '1e3', '9999999999999999']) assert.equal(makeReconciliation(0, text, 'deposit'), null);
  assert.equal(makeReconciliation(100, '90', 'deposit'), null);
  assert.equal(validReconciliation({ status: 'matched', actual: 90, difference: 0, note: '' }, 100), false);
  assert.equal(validReconciliation({ status: 'not_counted', actual: 0 }, 0), false);
});
test('policy 2 requires an honest cash status and protects attendance after a payment', () => {
  const s = seal([], { id: 'start2', type: 'start', member: null, values: { date: '2026-11-29', financialRules: 2 } });
  const marked = seal(s, { id: 'mark2', type: 'attendance', member: 'a', values: { status: 'present' } });
  const paid = seal(marked, { id: 'pay2', type: 'turn', member: 'a', values });
  const summary = { totals: { present: 1, savings: 100, principal: 0, interest: 0, fines: 0, loansGiven: 0, cash: 100 }, absentUnpaid: [], unmarked: [], unpaidPresent: [], incompleteAcknowledged: false };
  const close = reconciliation => seal(paid, { id: 'close2', type: 'close', member: null, values: { ...summary, ...(reconciliation === undefined ? {} : { reconciliation }) } });
  assert.equal(verifyBackup({ group, log: close(undefined) }), false);
  for (const rec of [makeReconciliation(100, '', 'deposit'), makeReconciliation(100, '100', 'deposit'), makeReconciliation(100, '95', 'deposit', 'Count short')]) assert.equal(verifyBackup({ group, log: close(rec) }), true);
  assert.equal(verifyBackup({ group, log: close({ status: 'difference', actual: 95, difference: 5, note: 'wrong sign' }) }), false);
  assert.equal(verifyBackup({ group, log: seal(paid, { id: 'mark3', type: 'attendance', member: 'a', values: { status: 'absent' } }) }), false);
});

test('invite rotation revokes old credentials, is retryable and leaves the books unchanged', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sangha-rotate-'));
  const handle = makeSync({ dir });
  const server = createServer((req, res) => handle(req, res, new URL(req.url, 'http://localhost').pathname));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/sync/rotate123';
  const next = 'new_secret_123456789012345678901234567890';
  const other = 'other_secret_1234567890123456789012345678';
  const put = (t) => fetch(url, { method: 'PUT', body: JSON.stringify({ token: t, backup: { group, log: turn } }) });
  const get = t => fetch(url, { headers: { Authorization: 'Bearer ' + t } });
  const rotate = (t, n) => fetch(url + '/rotate', { method: 'POST', headers: { Authorization: 'Bearer ' + t }, body: JSON.stringify({ token: n }) });
  try {
    assert.equal((await put(token)).status, 200);
    assert.equal((await rotate(other, next)).status, 403);
    assert.equal((await rotate(token, 'short')).status, 400);
    assert.equal((await rotate(token, next)).status, 200);
    assert.equal((await rotate(token, next)).status, 200);
    assert.equal((await rotate(token, other)).status, 403);
    assert.equal((await get(token)).status, 403);
    assert.equal((await put(token)).status, 403);
    assert.deepEqual((await (await get(next)).json()).backup.log, turn);
    const rec = JSON.parse(await readFile(join(dir, 'rotate123.json'), 'utf8'));
    assert.equal(rec.tokenHash, sha(next));
    assert.equal(JSON.stringify(rec).includes(next), false);
    const races = await Promise.all([rotate(next, other), rotate(next, 'third_secret_1234567890123456789012345678')]);
    assert.deepEqual(races.map(r => r.status).sort(), [200, 403]);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});

test('delta protocol transfers suffixes, protects prefixes and remains compatible with old clients', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sangha-delta-'));
  const handle = makeSync({ dir });
  const server = createServer((req, res) => handle(req, res, new URL(req.url, 'http://localhost').pathname));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/sync/delta123';
  const digest = sha(canonical(setup));
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const get = (q = '') => fetch(url + q, { headers });
  const query = log => '?delta=1&count=' + log.length + '&have=' + (log.at(-1)?.hash ?? genesis) + '&setup=' + digest;
  const patch = (base, entries, h = headers) => fetch(url, { method: 'PATCH', headers: h,
    body: JSON.stringify({ baseCount: base.length, baseHead: base.at(-1)?.hash ?? genesis, setup: digest, entries }) });
  try {
    assert.equal((await fetch(url, { method: 'PUT', body: JSON.stringify({ token, backup: { group, log: turn } }) })).status, 200);
    const suffix = await (await get(query(start))).json();
    assert.equal(suffix.protocol, 1);
    assert.equal(suffix.backup, undefined);
    assert.deepEqual(suffix.delta, { baseCount: 1, baseHead: start[0].hash, entries: turn.slice(1) });
    assert.equal((await (await get(query(fixed))).json()).probe, true);
    assert.equal((await (await get(query(turn))).json()).delta, undefined);
    assert.deepEqual((await (await get()).json()).backup.log, turn);
    assert.equal((await patch(turn, fixed.slice(2), {})).status, 403);
    assert.equal((await patch(turn, duplicate.slice(2))).status, 422);
    assert.equal((await patch(turn, [{ ...fixed[2], values: { ...values, savings: 999 } }])).status, 422);
    const writes = await Promise.all([patch(turn, fixed.slice(2)), patch(turn, fixed.slice(2))]);
    assert.deepEqual(writes.map(r => r.status).sort(), [200, 409]);
    assert.equal((await patch(fixed, closed.slice(3))).status, 200);
    assert.equal((await patch(turn, fixed.slice(2))).status, 409);
    assert.equal((await patch(closed, late.slice(4))).status, 422);
    assert.deepEqual((await (await get()).json()).backup.log, closed);
    const fromEmpty = await (await get(query([]))).json();
    assert.deepEqual(fromEmpty.delta.entries, closed);
    assert.equal((await (await get(query(turn).replace(digest, 'wrong'))).json()).backup.log.length, closed.length);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});

test('loan vote arithmetic requires a complete tally and a strict majority of those present', () => {
  const yes = makeLoanVote(5, 3, 1, 1), tie = makeLoanVote(4, 2, 1, 1);
  assert.equal(validLoanVote(yes), true);
  assert.equal(voteAllowsLoan(yes), true);
  assert.equal(voteAllowsLoan(tie), false);
  for (const args of [[0,0,0,0], [5,3,1,0], [5,-1,3,3], [5,2.5,1.5,1], [5,6,0,0]]) assert.equal(makeLoanVote(...args), null);
  assert.equal(validLoanVote({ ...yes, identities: ['invented'] }), false);
});
test('hash-valid loan votes are checked against attendance and disbursement decision', () => {
  const marked = seal(start, { id: 'mark-vote', type: 'attendance', member: 'a', values: { status: 'present' } });
  const payment = seal(marked, { id: 'pay-vote', type: 'turn', member: 'a', values });
  const loan = (log, vote, decision = 'given') => seal(log, { id: 'loan-vote', type: 'loan', member: 'a', values: { amount: 100, months: 2, decision, vote } });
  assert.equal(verifyBackup({ group, log: loan(payment, makeLoanVote(1,1,0,0)) }), true);
  assert.equal(verifyBackup({ group, log: loan(payment, makeLoanVote(1,0,1,0)) }), false);
  assert.equal(verifyBackup({ group, log: loan(payment, makeLoanVote(1,0,1,0), 'refused') }), true);
  assert.equal(verifyBackup({ group, log: loan(payment, makeLoanVote(2,2,0,0)) }), false);
  assert.equal(verifyBackup({ group, log: loan(start, makeLoanVote(1,1,0,0)) }), false);
});

test('concurrent attendance and voted loan conflict in either direction, not with unrelated payments', () => {
  const vote = { type: 'loan', meetingId: 'm', member: 'a', values: { vote: makeLoanVote(2,2,0,0) } };
  const mark = { type: 'attendance', meetingId: 'm', member: 'b', values: { status: 'absent' } };
  assert.equal(voteAttendanceConflict(vote, mark), true);
  assert.equal(voteAttendanceConflict(mark, vote), true);
  assert.equal(voteAttendanceConflict(vote, { ...mark, meetingId: 'different' }), false);
  assert.equal(voteAttendanceConflict(vote, { ...mark, type: 'turn' }), false);
  assert.equal(voteAttendanceConflict({ ...vote, values: {} }, mark), false);
});
