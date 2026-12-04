import { describe, expect, it } from 'vitest';
import { seal } from '../src/chain';
import { replay, type Entry, type Group } from '../src/ledger';
import { savingsRegister } from '../src/reports/register';

const g: Group = {
  name: 'Test Sangham', lang: 'te', savingsAmount: 100, rate: 0.01, absenceFine: 0,
  members: [
    { id: 'a', name: 'Lakshmi', code: 'M01', openingSavings: 1000, openingLoan: 0, instalment: 0 },
    { id: 'b', name: 'Padma', code: 'M02', openingSavings: 800, openingLoan: 0, instalment: 0 },
  ],
};
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

describe('savings register', () => {
  it('members by meetings: paid, short, absent, corrected, with totals that match the meetings', async () => {
    const log: Entry[] = [];
    const add = async (b: Partial<Entry> & Pick<Entry, 'type' | 'meetingId'>) => {
      const e = await seal(log, { ...base, member: null, values: {}, ...b, id: 'e' + log.length, time: 't' } as Omit<Entry, 'hash' | 'prevHash' | 'seq'>);
      log.push(e); return e;
    };
    const turn = (savings: number) => ({ savings, principal: 0, interest: 0, fine: 0 });
    await add({ meetingId: 'm1', type: 'start', values: { date: '2026-10-10' } });
    await add({ meetingId: 'm1', type: 'turn', member: 'a', values: { ...turn(100) } });
    await add({ meetingId: 'm1', type: 'turn', member: 'b', values: { ...turn(50) } });
    await add({ meetingId: 'm2', type: 'start', values: { date: '2026-11-10' } });
    const first = await add({ meetingId: 'm2', type: 'turn', member: 'a', values: { ...turn(10) } });
    await add({ meetingId: 'm2', type: 'turn', member: 'a', corrects: first.id, values: { ...turn(100) } });
    await add({ meetingId: 'm2', type: 'attendance', member: 'b', values: { status: 'absent' } });
    const r = savingsRegister(g, log);
    expect(r.dates).toEqual(['2026-10-10', '2026-11-10']);
    expect(r.rows[0]).toMatchObject({ name: 'Lakshmi', saved: 2, total: 200, cells: [{ savings: 100, mark: '' }, { savings: 100, mark: '' }] });
    expect(r.rows[1]).toMatchObject({ name: 'Padma', saved: 1, total: 50, cells: [{ savings: 50, mark: '!' }, { savings: null, mark: '✕' }] });
    expect(r.totals).toEqual(replay(g, log).meetings.map((M) => M.totals.savings));
    expect(r.rows.reduce((s, x) => s + x.total, 0)).toBe(r.totals.reduce((s, x) => s + x, 0));
  });
  it('no meetings: an empty register', () => {
    expect(savingsRegister(g, [])).toEqual({ dates: [], rows: g.members.map((m) => ({ memberId: m.id, name: m.name, cells: [], saved: 0, total: 0 })), totals: [], due: 100 });
  });
});
