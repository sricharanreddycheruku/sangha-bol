import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { groupDigest, seal } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { receiptCode, sealCode } from '../src/reports/receipts';

const g = sampleGroup();
const lakshmi = g.members.find((m) => m.name === 'Lakshmi');
const dir = mkdtempSync(join(tmpdir(), 'sb-verify-'));

async function books() {
  const log = [];
  const add = async (b) => {
    log.push(await seal(log, { alternatives: [], chosenText: '', mode: 'voice', corrects: null, meetingId: 'M1', id: 'e' + log.length, time: '2026-11-14T10:00:00Z', ...b }));
  };
  await add({ type: 'start', member: null, values: { date: '2026-11-14', groupHash: await groupDigest(g) } });
  await add({ type: 'attendance', member: lakshmi.id, values: { status: 'present' } });
  await add({ type: 'turn', member: lakshmi.id, values: { savings: 100, principal: 1000, interest: 70, fine: 0 } });
  await add({ type: 'close', member: null, values: {} });
  return log;
}

function run(backup, ...codes) {
  const f = join(dir, Math.random().toString(36).slice(2) + '.json');
  writeFileSync(f, JSON.stringify(backup));
  const r = spawnSync(process.execPath, ['scripts/verify-backup.mjs', f, ...codes], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout };
}

describe('scripts/verify-backup.mjs (offline, no app)', () => {
  it('says OK for an untouched backup and finds the meeting seal and a receipt code', async () => {
    const log = await books();
    const r = run({ group: g, log, chainOk: true }, sealCode(log, 'M1'), receiptCode(log[2]));
    expect(r.code).toBe(0);
    expect(r.out).toContain('OK: 4 entries');
    expect(r.out).toContain('seal of the meeting of 2026-11-14');
    expect(r.out).toContain('member Lakshmi');
  });

  it('names the member, date and the amount changed after the meeting (like tamperOne)', async () => {
    const log = await books();
    log[2] = { ...log[2], values: { ...log[2].values, savings: 600 } };
    const r = run({ group: g, log });
    expect(r.code).toBe(1);
    expect(r.out).toContain('entry 2 (turn, member Lakshmi, meeting of 2026-11-14)');
    expect(r.out).toContain('savings was 100, now 600');
  });

  it('catches a removed entry and a changed group setup', async () => {
    const log = await books();
    expect(run({ group: g, log: log.filter((e) => e.seq !== 1) }).out).toContain('CHANGED: entry 1');
    const r = run({ group: { ...g, rate: g.rate + 1 }, log });
    expect(r.out).toContain('group setup');
    expect(r.code).toBe(1);
  });

  it('accepts leaders set after the books began, like the app, but still catches a real setup change', async () => {
    const log = await books();
    const led = { ...g, leaders: [lakshmi.id] };
    const ok = run({ group: led, log });
    expect(ok.code).toBe(0);
    expect(ok.out).toContain('OK: 4 entries');
    const bad = run({ group: { ...led, rate: g.rate + 1 }, log });
    expect(bad.code).toBe(1);
    expect(bad.out).toContain('group setup');
  });

  it('accepts a UPI id added later, like the app and sync', async () => {
    const log = await books();
    const r = run({ group: { ...g, upi: 'sangham@upi' }, log });
    expect(r.code).toBe(0);
    expect(r.out).toContain('OK: 4 entries');
  });
});
