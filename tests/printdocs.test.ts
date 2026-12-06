import { describe, expect, it } from 'vitest';
import { exitSettlement, replay, toCSV, type Entry } from '../src/ledger';
import { minutes } from '../src/reports/minutes';
import { seal } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { bankDoc, lokosDoc, minutesDoc, passbookDoc } from '../src/reports/printDocs';
import { lokosCSV, lokosRows } from '../src/reports/lokos';
import { sealCode } from '../src/reports/receipts';
import { PS } from '../src/features/printStrings';
import { LANGS } from '../src/lang';
import { wisprStore } from '../src/wispr';

const g = sampleGroup();
const [a, b] = g.members;

async function closed() {
  const log: Entry[] = [];
  const add = async (x: Pick<Entry, 'type' | 'member' | 'values'>) => {
    log.push(await seal(log, { alternatives: [], chosenText: '', mode: 'voice', corrects: null, ...x, meetingId: 'M1', id: 'e' + log.length, time: '2026-11-14T10:00:00Z' }));
  };
  await add({ type: 'start', member: null, values: { date: '2026-11-14' } });
  await add({ type: 'attendance', member: a.id, values: { status: 'present' } });
  await add({ type: 'attendance', member: b.id, values: { status: 'absent' } });
  await add({ type: 'turn', member: a.id, values: { savings: 100, principal: 0, interest: 0, fine: 0 } });
  await add({ type: 'close', member: null, values: {} });
  return log;
}

describe('print documents', () => {
  it('every heading word exists in all ten languages', () => {
    for (const [k, row] of Object.entries(PS)) for (const l of LANGS) expect((row as Record<string, string>)[l], `${k} ${l}`).toBeTruthy();
  });

  it('minutes carry group, date, number, totals, check code and bilingual headings', async () => {
    const log = await closed();
    const M = replay(g, log).meetings[0];
    const d = minutesDoc(g, log, M, 'te', true);
    expect(d.meta.map((m) => m[1])).toEqual([g.name, '2026-11-14', '1']);
    expect(d.code).toBe(sealCode(log, 'M1'));
    expect(d.code).toMatch(/^[0-9A-Z]{3}-[0-9A-Z]{3}$/);
    const t = d.blocks[0];
    if (t.type !== 'table') throw new Error('table');
    expect(t.head.join(' ')).toContain(' / ');
    expect(t.foot?.[3]).toBe('100');
    expect(t.rows).toHaveLength(g.members.length);
  });

  it('LokOS sheet and CSV share one column order and the replayed figures', async () => {
    const log = await closed();
    const M = replay(g, log).meetings[0];
    expect(lokosRows(g, M)[0]).toMatchObject({ attendance: 'present', savings: 100, repaid: 0, newLoan: 0 });
    const csv = lokosCSV(g, M, 1, true, sealCode(log, 'M1')).split('\n');
    expect(csv[0]).toBe('group,meeting date,meeting no,member,member code,attendance,savings,loan repaid,interest,penalty,new loan,purpose,check code');
    expect(csv[1]).toContain(',present,100,0,0,0,0,');
    expect(lokosDoc(g, log, M, 'en').note).toMatch(/Not connected to LokOS/);
  });

  it('passbook and bank sheet build with a check code', async () => {
    const log = await closed();
    const p = passbookDoc(g, log, a.id, 'en');
    expect(p?.code).toMatch(/^[0-9A-Z]{3}-[0-9A-Z]{3}$/);
    expect(bankDoc(g, log, true, 'en', '2026-11-20').blocks.length).toBe(3);
  });
});

describe('Wispr store link', () => {
  it('iPhone gets the App Store, Android and desktop get the downloads page', () => {
    expect(wisprStore('Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X)').url).toBe('https://apps.apple.com/app/id6497229487');
    expect(wisprStore('Mozilla/5.0 (Linux; Android 14; Pixel 8)').kind).toBe('other');
    expect(wisprStore('Mozilla/5.0 (Windows NT 10.0)').url).toBe('https://wisprflow.ai/downloads');
  });
});

describe('a member who left the group', () => {
  async function withExit() {
    const log = await closed();
    const add = async (meetingId: string, x: Pick<Entry, 'type' | 'member' | 'values'>) => {
      log.push(await seal(log, { alternatives: [], chosenText: '', mode: 'voice', corrects: null, ...x, meetingId, id: 'e' + log.length, time: '2026-12-14T10:00:00Z' }));
    };
    await add('M2', { type: 'start', member: null, values: { date: '2026-12-14' } });
    await add('M2', { type: 'attendance', member: a.id, values: { status: 'present' } });
    const pay = exitSettlement(replay(g, log).members[a.id]);
    await add('M2', { type: 'exit', member: a.id, values: pay });
    await add('M2', { type: 'close', member: null, values: {} });
    await add('M3', { type: 'start', member: null, values: { date: '2027-01-14' } });
    await add('M3', { type: 'attendance', member: b.id, values: { status: 'present' } });
    return { log, payout: pay.payout };
  }

  it('her passbook still prints, with the exit row and both balances at zero', async () => {
    const { log, payout } = await withExit();
    const d = passbookDoc(g, log, a.id, 'en')!;
    expect(d).not.toBeNull();
    const t = d.blocks[0] as { rows: string[][]; foot: string[] };
    expect(t.rows.at(-1)!.join(' ')).toContain('₹' + payout.toLocaleString('en-IN'));
    expect(t.foot.slice(-2)).toEqual(['-', '-']);
  });

  it('minutes, CSV, LokOS and the bank sheet show the payout and count only members still in the group', async () => {
    const { log, payout } = await withExit();
    const [, M2, M3] = replay(g, log).meetings;
    const amt = '₹' + payout.toLocaleString('en-IN');
    expect(minutes(g, M2, 'en')).toContain(`Member leaving the group: ${a.name} ${amt}`);
    const csv = toCSV(g, M2, true).split('\n');
    expect(csv[0]).toContain('exit payout');
    expect(csv.find((r) => r.includes(a.name))!.split(',')).toContain(String(payout));
    const lk = lokosCSV(g, M2, 2, true).split('\n');
    expect(lk[0]).toContain('exit payout');
    expect(lk.find((r) => r.includes(a.name))!.split(',')).toContain(String(payout));
    const n = g.members.length - 1;
    expect(minutes(g, M3, 'en')).toContain(`Present 1 of ${n}`);
    expect(toCSV(g, M3, true)).not.toContain(a.name);
    expect(lokosRows(g, M3).map((r) => r.name)).not.toContain(a.name);
    const bank = bankDoc(g, log, true, 'en', '2027-01-14');
    expect(bank.meta.at(-1)![1]).toBe(String(n));
    expect((bank.blocks[2] as { lines: string[] }).lines.join(' ')).toContain(`${a.name} ${amt}`);
    expect((bank.blocks[0] as { rows: string[][] }).rows.map((r) => r[1])).not.toContain(a.name);
  });
});
