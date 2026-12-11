import { describe, expect, it } from 'vitest';
import { seal, verifyChain } from '../src/chain';
import { cashToDeposit, effective, expectedFor, replay, type Entry, type Group, type TurnValues } from '../src/ledger';
import { shareOut } from '../src/reports/shareout';

// Random meetings from a fixed seed: attendance, short and over payments, loans, corrections of corrections.
// Whatever the secretary does, the money rules below must hold. A failure prints the seed to replay it.
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

async function randomBooks(seed: number, meetings: number) {
  const r = rng(seed);
  const int = (n: number) => Math.floor(r() * n);
  const size = 3 + int(10);
  const g: Group = {
    name: 'Fuzz ' + seed, lang: 'te', savingsAmount: [50, 100, 200][int(3)], rate: [0.01, 0.015, 0.02][int(3)], absenceFine: [0, 10, 20][int(3)],
    // every other seed is a flat-interest group; picked without a draw so the reducing groups stay as they were
    ...(seed % 2 ? { interest: 'flat' as const } : {}),
    members: Array.from({ length: size }, (_, i) => {
      const loan = r() < 0.4 ? (1 + int(20)) * 1000 : 0;
      return { id: 'm' + i, name: 'Member ' + i, code: 'M' + i, openingSavings: int(50) * 100, openingLoan: loan, instalment: loan ? Math.max(100, loan / 10) : 0 };
    }),
  };
  const log: Entry[] = [];
  let n = 0;
  const add = async (meetingId: string, b: Partial<Entry> & Pick<Entry, 'type'>) => {
    const e = await seal(log, { ...base, meetingId, member: null, values: {}, ...b, id: 'e' + n++, time: 't' + n } as Omit<Entry, 'hash' | 'prevHash' | 'seq'>);
    log.push(e);
    return e;
  };
  for (let k = 0; k < meetings; k++) {
    const mid = 'mt' + k;
    await add(mid, { type: 'start', values: { date: `2026-${String(k + 1).padStart(2, '0')}-10` } });
    const state = replay(g, log).members;
    const turns: Entry[] = [];
    for (const m of g.members) {
      const here = r() < 0.85;
      await add(mid, { type: 'attendance', member: m.id, values: { status: here ? 'present' : 'absent' } });
      if (!here && r() < 0.7) continue;
      const exp = expectedFor(g, state[m.id]);
      const vary = (x: number) => (r() < 0.7 ? x : r() < 0.5 ? Math.max(0, x - int(5) * 10) : x + int(5) * 100);
      const v: TurnValues = { savings: vary(exp.savings), principal: vary(exp.instalment), interest: vary(exp.interest), fine: r() < 0.1 ? 10 * int(5) : exp.fine };
      turns.push(await add(mid, { type: 'turn', member: m.id, values: { ...v } }));
    }
    // "kaadu": some turns are corrected, sometimes twice
    for (let c = int(4); c > 0 && turns.length; c--) {
      const last = effective(log).filter((e) => e.type === 'turn' && e.meetingId === mid);
      const old = last[int(last.length)];
      const v = old.values as unknown as TurnValues;
      await add(mid, { type: 'turn', member: old.member, corrects: old.id, values: { ...v, savings: v.savings + (r() < 0.5 ? 10 : -Math.min(10, v.savings)), principal: int(3) * 500 } });
    }
    for (let l = int(3); l > 0; l--) {
      const who = g.members[int(size)];
      const given = r() < 0.75;
      const amount = (1 + int(30)) * 1000, months = 6 + int(13);
      await add(mid, { type: 'loan', member: who.id, values: { amount, months, purpose: 'goats', decision: given ? 'given' : 'refused', instalment: Math.round(amount / months / 10) * 10 } });
    }
    await add(mid, { type: 'close' });
  }
  return { g, log };
}

// FUZZ_N=20000 runs that many random groups (5 meetings each); the default stays at 100
const GROUPS = Number(process.env.FUZZ_N) || 100;
const SEEDS = Array.from({ length: GROUPS }, (_, i) => 1000 + i * 7919);

describe('random meetings: money rules hold whatever is said', () => {
  it(`${GROUPS * 5} meetings over ${GROUPS} random groups`, async () => {
    let checked = 0, flats = 0;
    for (const seed of SEEDS) {
      const { g, log } = await randomBooks(seed, 5);
      const why = 'seed ' + seed;
      expect((await verifyChain(log)).ok, why).toBe(true);
      const a = replay(g, log), b = replay(g, log);
      expect(JSON.stringify(a), why).toBe(JSON.stringify(b));
      const eff = effective(log);
      let interest = 0, fines = 0;
      for (const M of a.meetings) {
        const mine = eff.filter((e) => e.meetingId === M.id);
        const tv = mine.filter((e) => e.type === 'turn').map((e) => e.values as unknown as TurnValues);
        const sum = (f: keyof TurnValues) => tv.reduce((s, v) => s + v[f], 0);
        const given = mine.filter((e) => e.type === 'loan' && e.values.decision === 'given').reduce((s, e) => s + Number(e.values.amount), 0);
        // one turn per member a meeting, and the totals are exactly the sum of what counts
        expect(new Set(mine.filter((e) => e.type === 'turn').map((e) => e.member)).size, why).toBe(tv.length);
        expect(M.totals, why).toMatchObject({ savings: sum('savings'), principal: sum('principal'), interest: sum('interest'), fines: sum('fine'), loansGiven: given });
        expect(M.totals.cash, why).toBe(cashToDeposit(M.totals));
        expect(M.locked, why).toBe(true);
        interest += M.totals.interest; fines += M.totals.fines;
        checked++;
      }
      for (const m of g.members) {
        const st = a.members[m.id];
        const paid = eff.filter((e) => e.type === 'turn' && e.member === m.id).reduce((s, e) => s + Number(e.values.savings), 0);
        const lent = eff.filter((e) => e.type === 'loan' && e.member === m.id && e.values.decision === 'given').reduce((s, e) => s + Number(e.values.amount), 0);
        expect(st.savingsTotal, why).toBe(m.openingSavings + paid);
        // a loan never goes below zero and never above what was lent
        expect(st.loanOutstanding, why).toBeGreaterThanOrEqual(0);
        expect(st.loanOutstanding, why).toBeLessThanOrEqual(m.openingLoan + lent);
        // flat interest is never below reducing on what is owed, and nothing is due on a closed loan
        const due = expectedFor(g, st).interest, owed = Math.max(0, st.loanOutstanding);
        if (owed === 0) expect(due, why).toBe(0);
        else if (g.interest === 'flat') expect(due, why).toBe(Math.round(Math.max(owed, st.loanAmount ?? 0) * (st.rate ?? g.rate)));
        else expect(due, why).toBe(Math.round(owed * (st.rate ?? g.rate)));
        if (g.interest === 'flat' && owed > 0) expect(due, why).toBeGreaterThanOrEqual(Math.round(owed * (st.rate ?? g.rate)));
      }
      if (g.interest === 'flat') flats++;
      const so = shareOut(g, log);
      expect(so.income, why).toBe(interest + fines);
      expect(so.rows.reduce((s, x) => s + x.share, 0), why).toBe(so.savings > 0 ? so.income : 0);
      // any one amount changed by hand breaks the chain
      const i = 1 + Math.floor(rng(seed)() * (log.length - 1));
      const bad = log.map((e, k) => (k === i ? { ...e, values: { ...e.values, savings: 99999 } } : e));
      expect((await verifyChain(bad)).ok, why).toBe(false);
    }
    expect(checked).toBe(GROUPS * 5);
    expect(flats).toBe(Math.floor(GROUPS / 2));
  }, GROUPS > 100 ? 3_600_000 : 120_000);
});
