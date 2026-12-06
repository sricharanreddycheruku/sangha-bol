import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { groupDigest, seal } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { receiptCode } from '../src/reports/receipts';
import { verifyBackup } from '../sync.mjs';

const g = sampleGroup();
const lakshmi = g.members.find((m) => m.name === 'Lakshmi');
const rani = g.members.find((m) => m.name === 'Rani');
const dir = mkdtempSync(join(tmpdir(), 'sb-events-'));

async function books(exitValues = { savings: 3300, loan: 7000, payout: -3700 }) {
  const log = [];
  const add = async (b) => {
    log.push(await seal(log, { alternatives: [], chosenText: '', mode: 'voice', corrects: null, meetingId: 'M1', id: 'e' + log.length, time: '2026-11-14T10:00:00Z', ...b }));
  };
  await add({ type: 'start', member: null, values: { date: '2026-11-14', groupHash: await groupDigest(g) } });
  await add({ type: 'attendance', member: lakshmi.id, values: { status: 'present' } });
  await add({ type: 'attendance', member: rani.id, values: { status: 'present', event: 'late' } });
  await add({ type: 'attendance', member: rani.id, values: { status: 'present', event: 'left' } });
  await add({ type: 'exit', member: lakshmi.id, values: exitValues });
  await add({ type: 'close', member: null, values: { bank: 52000 } });
  return log;
}

function run(backup, ...codes) {
  const f = join(dir, Math.random().toString(36).slice(2) + '.json');
  writeFileSync(f, JSON.stringify(backup));
  const r = spawnSync(process.execPath, ['scripts/verify-backup.mjs', f, ...codes], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout };
}

describe('late, left, exit, bank figure and quorum in sync and the offline check', () => {
  it('sync takes them, and a quorum change keeps the setup fingerprint', async () => {
    const log = await books();
    expect(verifyBackup({ group: g, log })).toBe(true);
    expect(verifyBackup({ group: { ...g, quorum: 75 }, log })).toBe(true);
  });
  it('sync refuses an exit whose payout does not add up, or a bad attendance event', async () => {
    expect(verifyBackup({ group: g, log: await books({ savings: 3300, loan: 7000, payout: 0 }) })).toBe(false);
    const log = await books();
    const bad = await seal(log.slice(0, 2), { ...log[2], values: { status: 'absent', event: 'late' } });
    expect(verifyBackup({ group: g, log: [...log.slice(0, 2), bad] })).toBe(false);
  });
  it('verify-backup says OK and finds the exit receipt code', async () => {
    const log = await books();
    const r = run({ group: { ...g, quorum: 60 }, log, chainOk: true }, receiptCode(log[4]));
    expect(r.code).toBe(0);
    expect(r.out).toContain('OK: 6 entries');
    expect(r.out).toContain('member Lakshmi');
  });
});
