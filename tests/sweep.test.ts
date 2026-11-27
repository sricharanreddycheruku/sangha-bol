import { describe, expect, it } from 'vitest';
import { seal } from '../src/chain';
import { cashView, expectedFor, giveLoan, replay, type Entry, type Group } from '../src/ledger';
import { loanBook } from '../src/reports/loans';
import { minutes } from '../src/reports/minutes';
import { suspectOf } from '../src/screens/turnLogic';
import { rateAnswer, setupFields } from '../src/app/setup';
import { parseLoanSentence, parseUtterance } from '../src/parser';

// A secretary's meeting with every awkward case, checked against numbers worked out by hand.
const g: Group = {
  name: 'Test Sangham', lang: 'te', savingsAmount: 100, rate: 0.01, absenceFine: 0,
  members: [
    { id: 'a', name: 'Lakshmi', code: 'M01', openingSavings: 1000, openingLoan: 5000, instalment: 500 },
    { id: 'b', name: 'Padma', code: 'M02', openingSavings: 800, openingLoan: 0, instalment: 0 },
    { id: 'c', name: 'Sunitha', code: 'M03', openingSavings: 600, openingLoan: 0, instalment: 0 },
  ],
};
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

async function meeting() {
  const log: Entry[] = [];
  const add = async (b: Partial<Entry> & Pick<Entry, 'type'>) => {
    const e = await seal(log, { ...base, meetingId: 'm1', member: null, values: {}, ...b, id: 'e' + log.length, time: 't' + log.length } as Omit<Entry, 'hash' | 'prevHash' | 'seq'>);
    log.push(e);
    return e;
  };
  await add({ type: 'start', values: { date: '2026-11-27' } });
  await add({ type: 'attendance', member: 'a', values: { status: 'present' } });
  await add({ type: 'attendance', member: 'b', values: { status: 'present' } });
  await add({ type: 'attendance', member: 'c', values: { status: 'absent' } });
  // Lakshmi said instalment 500, then "vaayida 500 kaadu 400"
  const first = await add({ type: 'turn', member: 'a', values: { savings: 100, principal: 500, interest: 50, fine: 0 } });
  await add({ type: 'turn', member: 'a', values: { savings: 100, principal: 400, interest: 50, fine: 0 }, corrects: first.id });
  // Padma paid only 50 savings
  await add({ type: 'turn', member: 'b', values: { savings: 50, principal: 0, interest: 0, fine: 0 } });
  // "Padma ki 10000 appu, vaddi rendu rupayalu, 10 nelalu"
  await add({ type: 'loan', member: 'b', values: { amount: 10000, purpose: 'goats', months: 10, decision: 'given', instalment: 1000, rate: 0.02 } });
  await add({ type: 'close' });
  return log;
}

describe('secretary sweep: totals', () => {
  it('every total is the sum of the saved entries', async () => {
    const r = replay(g, await meeting());
    const t = r.meetings[0].totals;
    // savings 100 + 50, principal 400 (corrected), interest 50, one loan of 10,000 given
    expect(t).toEqual({ present: 2, savings: 150, principal: 400, interest: 50, fines: 0, loansGiven: 10000, cash: 150 + 400 + 50 - 10000 });
    expect(cashView(t.cash)).toEqual({ withdraw: true, amount: 9400 });
    expect(r.members.a).toEqual({ savingsTotal: 1100, loanOutstanding: 4600, instalment: 500 });
    expect(r.members.b.loanOutstanding).toBe(10000);
    expect(r.members.c.savingsTotal).toBe(600);
  });

  it('next month interest uses the rate said for that loan', async () => {
    const log = await meeting();
    const r = replay(g, log);
    expect(expectedFor(g, r.members.a).interest).toBe(46); // 4,600 at the group 1%
    expect(expectedFor(g, r.members.b)).toEqual({ savings: 100, interest: 200, instalment: 1000, fine: 0 }); // 10,000 at 2%
    const book = loanBook(g, log);
    expect(book.find((x) => x.memberId === 'b')!.interestDue).toBe(200);
    expect(book.find((x) => x.memberId === 'a')!.interestDue).toBe(46);
  });

  it('minutes carry the totals and the loan rate', async () => {
    const r = replay(g, await meeting());
    const en = minutes(g, r.meetings[0], 'en');
    expect(en).toContain('2% interest a month');
    expect(en).toMatch(/9,400/);
  });

  it('an older loan entry with no rate keeps the group rate', () => {
    const m = giveLoan({ savingsTotal: 0, loanOutstanding: 0, instalment: 0 }, 10000, 10);
    expect(m.rate).toBeUndefined();
    expect(expectedFor(g, m).interest).toBe(100);
    const r2 = giveLoan({ savingsTotal: 0, loanOutstanding: 0, instalment: 0 }, 10000, 10, 0.015);
    expect(expectedFor(g, r2).interest).toBe(150);
  });
});

describe('secretary sweep: rate said as rupees', () => {
  it('interest said as a rate on the turn is asked about, not saved', () => {
    const exp = { savings: 100, instalment: 500, interest: 50, fine: 0 };
    expect(suspectOf('interest', 1, exp)).toBe(50);
    expect(suspectOf('interest', 101, exp)).toBe(50);
    expect(suspectOf('interest', 50, exp)).toBeNull();
    expect(suspectOf('interest', 40, exp)).toBeNull();
    // a small loan really has a small interest
    expect(suspectOf('interest', 2, { interest: 3 })).toBeNull();
    expect(parseUtterance('vaddi nootiki okka rupayi').fields).toEqual({ interest: 1 });
  });

  it('setup takes the rate in every common form', () => {
    expect(setupFields('podupu vanda, vaddi okka rupayi')).toEqual({ savings: 100, rate: 0.01 });
    expect(setupFields('vaddi noota okka rupayi')).toEqual({ rate: 0.01 });
    expect(rateAnswer('rendu')).toBe(0.02);
    expect(rateAnswer('rupayi pavala')).toBe(0.0125);
    expect(rateAnswer('1.5 percent')).toBe(0.015);
    expect(rateAnswer('vanda')).toBeNull();
  });

  it('a loan sentence keeps the name, amount, term and rate apart', () => {
    expect(parseLoanSentence('Padma ki 10000 appu, vaddi okka rupayi, 10 nelalu', ['Lakshmi', 'Padma'])).toMatchObject({ name: 'Padma', amount: 10000, months: 10, rate: 0.01 });
  });
});
