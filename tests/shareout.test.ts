import { describe, expect, it } from 'vitest';
import type { Entry, Group } from '../src/ledger';
import { shareOut } from '../src/reports/shareout';

const g: Group = {
  name: 'Test', lang: 'te', savingsAmount: 100, rate: 2, absenceFine: 20,
  members: [['a', 1000], ['b', 2000], ['c', 0]].map(([id, s]) => ({ id: id as string, name: (id as string).toUpperCase(), code: id as string, openingSavings: s as number, openingLoan: 0, instalment: 0 })),
};
let n = 0;
const e = (type: Entry['type'], member: string | null, values: Record<string, unknown>) =>
  ({ id: 'e' + n, seq: n++, meetingId: 'm', type, member, values, alternatives: [], chosenText: '', mode: 'voice', corrects: null, time: '', hash: '', prevHash: '' }) as Entry;

describe('year-end share-out', () => {
  it('splits interest and fines by savings and adds up exactly', () => {
    const log = [e('start', null, { date: 'd' }),
      e('turn', 'a', { savings: 0, principal: 0, interest: 50, fine: 0 }),
      e('turn', 'b', { savings: 0, principal: 0, interest: 0, fine: 50 })];
    const r = shareOut(g, log);
    expect(r.income).toBe(100);
    expect(r.savings).toBe(3000);
    expect(r.rows.map((x) => x.share)).toEqual([33, 67, 0]);
    expect(r.rows.reduce((s, x) => s + x.share, 0)).toBe(100);
    expect(r.rows[1]).toMatchObject({ name: 'B', savings: 2000, total: 2067 });
  });
  it('gives nothing extra when nothing was earned', () => {
    const r = shareOut(g, []);
    expect(r.income).toBe(0);
    expect(r.rows.map((x) => x.total)).toEqual([1000, 2000, 0]);
  });
});
