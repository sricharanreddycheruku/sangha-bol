import { describe, expect, it } from 'vitest';
import { countGap, expectedFor, totalsOf, type Entry, type Group, type MeetingView, type MemberState } from '../src/ledger';
import { reconcile } from '../src/reports/reconcile';

const g: Group = {
  name: 'Test', lang: 'te', savingsAmount: 200, rate: 2, absenceFine: 20,
  members: ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), code: id, openingSavings: 0, openingLoan: 0, instalment: 0 })),
};
const members: Record<string, MemberState> = { a: { savingsTotal: 0, loanOutstanding: 0, instalment: 0 }, b: { savingsTotal: 0, loanOutstanding: 0, instalment: 0 }, c: { savingsTotal: 0, loanOutstanding: 0, instalment: 0 } };
const turn = (member: string, savings: number) => ({ member, type: 'turn', values: { savings, principal: 0, interest: 0, fine: 0 } }) as unknown as Entry;

function meeting(turns: Entry[], loans: Entry[] = [], present = ['a', 'b', 'c']): MeetingView {
  const M = { id: 'm', date: 'd', locked: false, attendance: Object.fromEntries(present.map((x) => [x, 'present' as const])),
    turns: Object.fromEntries(turns.map((e) => [e.member!, e])), loans } as MeetingView;
  M.totals = totalsOf(M);
  return M;
}

describe('cash box count', () => {
  const M = meeting([turn('a', 200), turn('b', 2000), turn('c', 200)]);

  it('matches when the box holds what the book says', () => {
    const r = reconcile(g, M, members, 2400);
    expect(r).toMatchObject({ expected: 2400, diff: 0, status: 'match', causes: [] });
  });

  it('a zero added when writing: short by 0.9x of that entry', () => {
    const r = reconcile(g, M, members, 600);
    expect(r.status).toBe('short');
    expect(r.causes).toEqual([{ kind: 'zero', member: 'b', field: 'savings', amount: 2000, alt: 200 }]);
  });

  it('a zero dropped when writing: extra by 9x of that entry', () => {
    const r = reconcile(g, M, members, 4200);
    expect(r.status).toBe('extra');
    expect(r.causes.map((c) => [c.kind, c.member])).toEqual([['zero', 'a'], ['zero', 'c']]);
  });

  it('short by exactly one entry: it may be counted twice', () => {
    const r = reconcile(g, M, members, 400);
    expect(r.causes).toEqual([{ kind: 'twice', member: 'b', field: 'savings', amount: 2000 }]);
  });

  it('extra by the due of a present member with nothing recorded', () => {
    const M2 = meeting([turn('a', 200), turn('b', 200)]);
    const due = expectedFor(g, members.c);
    const r = reconcile(g, M2, members, 400 + due.savings);
    expect(r.causes).toEqual([{ kind: 'unsaid', member: 'c', field: 'due', amount: 200 }]);
  });

  it('a loan written with an extra zero leaves the box extra', () => {
    const loan = { member: 'a', type: 'loan', values: { amount: 50000, decision: 'given' } } as unknown as Entry;
    const M3 = meeting([turn('a', 200), turn('b', 200), turn('c', 200)], [loan]);
    expect(M3.totals.cash).toBe(-49400);
    const r = reconcile(g, M3, members, -49400 + 45000);
    expect(r.causes).toEqual([{ kind: 'zero', member: 'a', field: 'loan', amount: 50000, alt: 5000 }]);
  });

  it('names nothing when no single entry explains the gap', () => {
    expect(reconcile(g, M, members, 2390).causes).toEqual([]);
  });
});

describe('cash gap: the entries to check, said aloud', () => {
  it('asks "was it" with the likely amount for a slipped zero', async () => {
    const { suspectLine } = await import('../src/reports/reconcile');
    const M = meeting([turn('a', 200), turn('b', 2000), turn('c', 200)]);
    const name = (id: string) => id.toUpperCase();
    expect(suspectLine(reconcile(g, M, members, 600), name, 'en')).toBe('B, Savings ₹2,000: was it ₹200?');
    expect(suspectLine(reconcile(g, M, members, 600), name, 'hi')).toContain('₹200');
    // two entries explain it: both are named, no more
    expect(suspectLine(reconcile(g, M, members, 4200), name, 'en')).toBe('A, Savings ₹200: was it ₹2,000? C, Savings ₹200: was it ₹2,000?');
    expect(suspectLine(reconcile(g, M, members, 2390), name, 'en')).toBe('');
    const { joinLines } = await import('../src/reports/reconcile');
    expect(joinLines(['₹450 short', 'was it ₹50?', '', 'Why?'])).toBe('₹450 short. was it ₹50? Why?');
  });
});

describe('counted gap after the lock', () => {
  const view = (cash: number, counted?: number, cashReason?: string) => ({ totals: { cash } as MeetingView['totals'], counted, cashReason });
  it('is empty with no count or a matching count', () => {
    expect(countGap(view(1070))).toBeNull();
    expect(countGap(view(1070, 1070))).toBeNull();
  });
  it('gives the counted amount, the gap and the reason', () => {
    expect(countGap(view(1070, 700, 'Rani took it home'))).toEqual({ counted: 700, diff: -370, reason: 'Rani took it home' });
    expect(countGap(view(500, 550))).toEqual({ counted: 550, diff: 50, reason: '' });
  });
});
