import { describe, expect, it } from 'vitest';
import { cashToDeposit, cashView, dueValues, commitTurn, expectedFor, flagsFor, giveLoan, replay, round10, toCSV, outOfRange, loanLeftTurn, loanLeftGive, type Entry, type Group } from '../src/ledger';
import { seal, verifyChain } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { parseUtterance } from '../src/parser';
import { say } from '../src/i18n';

const g: Group = sampleGroup();
const lakshmi = g.members.find((m) => m.name === 'Lakshmi')!;
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

async function meeting() {
  const log: Entry[] = [];
  const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => {
    const e = await seal(log, { ...b, id: 'e' + log.length, time: 't' + log.length });
    log.push(e); return e;
  };
  await add({ ...base, meetingId: 'M1', type: 'start', member: null, values: { date: '2026-11-14' } });
  for (const m of g.members) await add({ ...base, meetingId: 'M1', type: 'attendance', member: m.id, values: { status: m.name === 'Rani' ? 'absent' : 'present' } });
  return { log, add };
}

describe('ledger', () => {
  it('the meeting where members were told where voices go keeps that mark; others do not', async () => {
    const { log, add } = await meeting();
    await add({ ...base, meetingId: 'M2', type: 'start', member: null, values: { date: '2026-12-14', consent: true } });
    const ms = replay(g, log).meetings;
    expect(ms.map((m) => m.consent)).toEqual([undefined, true]);
  });
  it("Lakshmi's worked example: exact numbers", () => {
    const st = { savingsTotal: 3300, loanOutstanding: 7000, instalment: 1000 };
    const exp = expectedFor(g, st);
    expect(exp).toEqual({ savings: 100, interest: 70, instalment: 1000, fine: 0 });
    const f = parseUtterance('podupu vanda, vaayida veyyi, vaddi debbai').fields;
    const v = { savings: f.savings!, principal: f.instalment!, interest: f.interest!, fine: 0 };
    expect(flagsFor(exp, v)).toEqual([]);
    expect(commitTurn(st, v)).toEqual({ savingsTotal: 3400, loanOutstanding: 6000, instalment: 1000 });
  });
  it('"yabhai" savings raises the short flag', () => {
    const exp = expectedFor(g, { savingsTotal: 3300, loanOutstanding: 7000, instalment: 1000 });
    const f = parseUtterance('podupu yabhai, vaayida veyyi, vaddi debbai').fields;
    expect(flagsFor(exp, { savings: f.savings!, principal: f.instalment!, interest: f.interest!, fine: 0 })).toContain('savings_short');
  });
  it('instalment missed and interest off rate', () => {
    const exp = expectedFor(g, { savingsTotal: 0, loanOutstanding: 7000, instalment: 1000 });
    expect(flagsFor(exp, { savings: 100, principal: 0, interest: 60, fine: 0 })).toEqual(['instalment_missed', 'interest_off_rate']);
  });
  it('loan instalment rounds to 10', () => {
    expect(round10(10000 / 12)).toBe(830);
    expect(giveLoan({ savingsTotal: 0, loanOutstanding: 0, instalment: 0 }, 10000, 12)).toEqual({ savingsTotal: 0, loanOutstanding: 10000, instalment: 830 });
    expect(giveLoan({ savingsTotal: 0, loanOutstanding: 0, instalment: 0 }, 10000, 10).instalment).toBe(1000);
  });
  it('out of range is over 10x expected', () => {
    expect(outOfRange(1001, 100)).toBe(true);
    expect(outOfRange(1000, 100)).toBe(false);
  });
});

describe('cash to deposit', () => {
  it('negative means withdraw, shown without a minus sign', () => {
    const cash = cashToDeposit({ savings: 1100, principal: 4000, interest: 450, fines: 0, loansGiven: 10400 });
    expect(cash).toBe(-4850);
    expect(cashView(cash)).toEqual({ withdraw: true, amount: 4850 });
    expect(cashView(300)).toEqual({ withdraw: false, amount: 300 });
  });
  it('the spoken totals say withdraw and never a minus', () => {
    const t = { present: 10, savings: 1100, principal: 4000, interest: 450, fines: 0, loansGiven: 10400, cash: -4850 };
    expect(say.totals(t).en).toContain('Cash to withdraw 4,850');
    expect(say.totals(t).te).not.toContain('-');
    expect(say.totals({ ...t, cash: 4850 }).en).toContain('Cash to deposit 4,850');
  });
  it('"sare" alone gives everything as due', () => {
    const exp = expectedFor(g, { savingsTotal: 3300, loanOutstanding: 7000, instalment: 1000 });
    expect(dueValues(exp)).toEqual({ savings: 100, principal: 1000, interest: 70, fine: 0 });
  });
});

describe('meeting replay', () => {
  it('close totals equal the entries; one CSV row per member', async () => {
    const { log, add } = await meeting();
    let sum = { s: 0, p: 0, i: 0 };
    for (const m of g.members.filter((x) => x.name !== 'Rani')) {
      const st = replay(g, log).members[m.id];
      const e = expectedFor(g, st);
      await add({ ...base, meetingId: 'M1', type: 'turn', member: m.id, values: { savings: e.savings, principal: e.instalment, interest: e.interest, fine: 0, flags: [] } });
      sum = { s: sum.s + e.savings, p: sum.p + e.instalment, i: sum.i + e.interest };
    }
    await add({ ...base, meetingId: 'M1', type: 'loan', member: 'm5', values: { amount: 10000, purpose: 'goats', months: 10, decision: 'given' } });
    const r = replay(g, log);
    const T = r.meetings[0].totals;
    expect(T.present).toBe(11);
    expect([T.savings, T.principal, T.interest, T.loansGiven]).toEqual([sum.s, sum.p, sum.i, 10000]);
    expect(T.cash).toBe(sum.s + sum.p + sum.i - 10000);
    expect(r.members[lakshmi.id]).toEqual({ savingsTotal: 3400, loanOutstanding: 6000, instalment: 1000 });
    expect(r.members.m5).toMatchObject({ loanOutstanding: 10000, instalment: 1000 });
    const csv = toCSV(g, r.meetings[0], true).trim().split('\n');
    expect(csv).toHaveLength(1 + g.members.length);
    expect(csv[0]).toBe('group,date,member,member code,attendance,savings,principal,interest,fine,new loan,purpose,flags');
    expect(csv.find((l) => l.includes('Rani'))).toContain('absent_unpaid');
  });
  it('a correction keeps the original; the latest counts', async () => {
    const { log, add } = await meeting();
    const first = await add({ ...base, meetingId: 'M1', type: 'turn', member: lakshmi.id, values: { savings: 100, principal: 1000, interest: 70, fine: 0 } });
    await add({ ...base, meetingId: 'M1', type: 'turn', member: lakshmi.id, corrects: first.id, values: { savings: 200, principal: 1000, interest: 70, fine: 0 } });
    const r = replay(g, log);
    expect(log.filter((e) => e.type === 'turn')).toHaveLength(2);
    expect(log.find((e) => e.id === first.id)!.values.savings).toBe(100);
    expect(r.meetings[0].turns[lakshmi.id].values.savings).toBe(200);
    expect(r.members[lakshmi.id].savingsTotal).toBe(3500);
    expect(r.meetings[0].totals.savings).toBe(200);
  });
});

describe('hash chain', () => {
  it('verifies an untouched log', async () => {
    const { log } = await meeting();
    expect((await verifyChain(log)).ok).toBe(true);
  });
  it('a hand-edited entry breaks the chain', async () => {
    const { log, add } = await meeting();
    await add({ ...base, meetingId: 'M1', type: 'turn', member: lakshmi.id, values: { savings: 100, principal: 1000, interest: 70, fine: 0 } });
    const edited = log.map((e) => ({ ...e, values: { ...e.values } }));
    edited[edited.length - 1].values.savings = 1000;
    const r = await verifyChain(edited);
    expect(r).toEqual({ ok: false, brokenAt: edited.length - 1 });
  });
  it('removing an entry breaks the chain', async () => {
    const { log } = await meeting();
    expect((await verifyChain([log[0], ...log.slice(2)])).ok).toBe(false);
  });
});

describe('outstanding loan warning', () => {
  it('Lakshmi in the sample still owes, so the loan screen warns', async () => {
    const { sampleGroup } = await import('../src/sample');
    const { str } = await import('../src/screens/strings');
    const { owedOf, replay } = await import('../src/ledger');
    const g = sampleGroup();
    const id = g.members.find((m) => m.name === 'Lakshmi')!.id;
    const owed = owedOf(replay(g, []).members[id]);
    expect(owed).toBe(7000);
    for (const l of ['te', 'hi', 'en'] as const) expect(str('loanOwes', l, { name: 'Lakshmi', x: owed.toLocaleString('en-IN') })).toContain('7,000');
    expect(str('loanOwes', 'en', { name: 'Lakshmi', x: '7,000' })).toBe('Lakshmi already owes ₹7,000');
  });
});

describe('loan left on the confirm card', () => {
  it('shows the balance before and after a turn and a new loan', () => {
    const m = { savingsTotal: 0, loanOutstanding: 2000, instalment: 500 };
    expect(loanLeftTurn(m, { savings: 100, principal: 500, interest: 20, fine: 0 })).toEqual({ from: 2000, to: 1500 });
    // more than owed is capped, the same as commitTurn
    expect(loanLeftTurn(m, { savings: 100, principal: 3000, interest: 20, fine: 0 })).toEqual({ from: 2000, to: 0 });
    expect(loanLeftGive({ ...m, loanOutstanding: 0 }, 10000, 10)).toEqual({ from: 0, to: 10000 });
  });
});

describe('source badge', () => {
  it('sample, AI, keypad, typed box, else voice', async () => {
    const { sourceOf } = await import('../src/ledger');
    expect(sourceOf({ mode: 'voice', values: {} })).toBe('voice');
    expect(sourceOf({ mode: 'voice', values: { via: 'text' } })).toBe('typed');
    expect(sourceOf({ mode: 'keypad', values: { via: 'text' } })).toBe('keypad');
    expect(sourceOf({ mode: 'voice', values: { via: 'ai' } })).toBe('ai');
    expect(sourceOf({ mode: 'voice', values: { via: 'ai' } }, true)).toBe('sample');
  });
});
