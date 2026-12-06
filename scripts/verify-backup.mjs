#!/usr/bin/env node
// Checks a Sangha Bol JSON backup without the app: plain Node, built-in crypto only.
//   node scripts/verify-backup.mjs <backup.json> [receipt or seal codes...]
// Prints OK, or the first entry that no longer matches, with its member, meeting date and the changed field.
// The hash rule is the same as src/chain.ts; tests/verify_backup.test.mjs keeps the two in step.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const GENESIS = '0'.repeat(64);
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const canonical = (v) => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
  : JSON.stringify(v);
const hashOf = (e) => { const { hash: _h, prevHash, ...body } = e; return sha256(prevHash + canonical(body)); };
const code = (hash) => { let n = parseInt(hash.slice(0, 8), 16) % 2 ** 30, s = ''; for (let i = 0; i < 6; i++) { s = ALPHA[n % 32] + s; n = Math.floor(n / 32); } return s.slice(0, 3) + '-' + s.slice(3); };
const clean = (c) => c.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

const [file, ...codes] = process.argv.slice(2);
if (!file) { console.log('usage: node scripts/verify-backup.mjs <backup.json> [codes...]'); process.exit(2); }
const { group, log: raw } = JSON.parse(readFileSync(file, 'utf8'));
const log = [...raw].sort((a, b) => a.seq - b.seq);
const who = (id) => group.members.find((m) => m.id === id)?.name ?? '-';
const dates = Object.fromEntries(log.filter((e) => e.type === 'start').map((e) => [e.meetingId, e.values.date]));
const where = (e) => `entry ${e.seq} (${e.type}, member ${who(e.member)}, meeting of ${dates[e.meetingId] ?? '?'})`;

// The stored hash is what the paper receipt code was made from. Try the likely edits that bring it back,
// so the report can say which field was changed and what it was when the meeting closed.
function changedField(e) {
  for (const [k, v] of Object.entries(e.values)) {
    if (typeof v !== 'number') continue;
    for (let x = 0; x <= 200000; x++) if (x !== v && hashOf({ ...e, values: { ...e.values, [k]: x } }) === e.hash) return `${k} was ${x}, now ${v}`;
  }
  for (const m of group.members) if (m.id !== e.member && hashOf({ ...e, member: m.id }) === e.hash) return `member was ${m.name}, now ${who(e.member)}`;
  return 'a field changed (not a single amount or member swap)';
}

let bad = null, prev = GENESIS;
const ids = new Set();
for (let i = 0; i < log.length && !bad; i++) {
  const e = log[i];
  if (e.seq !== i) bad = `entry ${i} is missing or out of order`;
  else if (ids.has(e.id)) bad = `${where(e)} reuses an earlier entry id`;
  else if (e.prevHash !== prev) bad = `${where(e)} does not follow the entry before it (an entry was removed, moved or inserted)`;
  else if (hashOf(e) !== e.hash) bad = `${where(e)} was changed after it was saved, receipt code ${code(e.hash)}: ${changedField(e)}`;
  ids.add(e.id); prev = e.hash;
}
if (!bad) {
  const { lang: _l, phones: _p, bankDue: _b, leaders: _r, upi: _u, quorum: _q, ...setup } = group;
  const digest = sha256(canonical(setup));
  const s = log.find((e) => e.type === 'start' && typeof e.values.groupHash === 'string' && e.values.groupHash !== digest);
  if (s) bad = `group setup (names, opening balances, rate or fine) changed after the meeting of ${s.values.date}`;
}
for (const c of codes) {
  const e = log.find((x) => (x.type === 'turn' || x.type === 'close' || x.type === 'exit' || (x.type === 'loan' && x.values.decision === 'given')) && clean(code(x.hash)) === clean(c));
  console.log(e ? `${c}: ${e.type === 'close' ? 'seal of the meeting of ' + dates[e.meetingId] : where(e)}` : `${c}: not in this backup`);
}
console.log(bad ? 'CHANGED: ' + bad : `OK: ${log.length} entries, chain and group setup intact`);
process.exit(bad ? 1 : 0);
