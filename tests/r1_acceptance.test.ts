import { describe, expect, it } from 'vitest';
import { seal, verifyChain } from '../src/chain';
import { say, shortfalls } from '../src/i18n';
import { commitTurn, effective, expectedFor, flagsFor, replay, toCSV, type Entry, type TurnValues } from '../src/ledger';
import { hasCmd, parseLoanRequest, parseMonths, parseUtterance } from '../src/parser';
import { sampleGroup } from '../src/sample';
import { applyUtterance, missCount, type ChipRef } from '../src/screens/turnLogic';

// The nine voice steps promised in Round 1 (.build r1 activity 1), in the Telugu phrasing written there,
// run through the same parser and ledger the app uses, as one sealed meeting of the sample group.
const g = sampleGroup();
const id = (name: string) => g.members.find((m) => m.name === name)!.id;
const chips: ChipRef[] = [{ f: 'savings', pf: 'savings' }, { f: 'principal', pf: 'instalment' }, { f: 'interest', pf: 'interest' }, { f: 'fine', pf: 'fine' }];
const zero: TurnValues = { savings: 0, principal: 0, interest: 0, fine: 0 };
const log: Entry[] = [];
let clock = 0;
async function add(type: Entry['type'], member: string | null, values: Record<string, unknown>, chosenText = '', corrects: string | null = null) {
  const e = await seal(log, { id: 'e' + log.length, meetingId: 'mt1', time: new Date(Date.UTC(2026, 10, 14, 10, 0, clock++)).toISOString(),
    type, member, values, alternatives: [chosenText], chosenText, mode: 'voice', corrects });
  log.push(e);
  return e;
}
const state = () => replay(g, log);
const meeting = () => state().meetings[0];
const turnOf = (said: string, base: TurnValues = zero) => {
  const p = parseUtterance(said);
  const r = applyUtterance(base, p.fields, p.corrections, chips);
  if (r.kind !== 'ok') throw new Error('not applied: ' + said);
  return { ...base, ...r.h } as TurnValues;
};

describe('Round 1 voice steps, Telugu', () => {
  it('sample group is the R1 group: 12 members, savings 100, 1% a month, Lakshmi 3,300 / 7,000 / 1,000', () => {
    expect(g.name).toBe('Sri Lakshmi Podupu Sangham');
    expect(g.members).toHaveLength(12);
    expect(g).toMatchObject({ savingsAmount: 100, rate: 0.01, absenceFine: 0 });
    expect(g.members.find((m) => m.name === 'Lakshmi')).toMatchObject({ openingSavings: 3300, openingLoan: 7000, instalment: 1000 });
  });

  it('1. "meeting modalu pettu" starts; "Lakshmi garu?" is called; "unnanu" and "raaledu" mark the roll of 12', async () => {
    expect(parseUtterance('meeting modalu pettu').cmds).toContain('start');
    await add('start', null, { date: '2026-11-14' }, 'meeting modalu pettu');
    expect(say.rollName('Lakshmi').te).toBe('Lakshmi గారు?');
    const absent = new Set(['Mary', 'Bhavani']);
    for (const m of g.members) {
      const said = absent.has(m.name) ? 'raaledu' : 'unnanu';
      const status = hasCmd(said, 'present') ? 'present' : hasCmd(said, 'absent') ? 'absent' : null;
      expect(status).not.toBeNull();
      await add('attendance', m.id, { status }, said);
    }
    expect(Object.keys(meeting().attendance)).toHaveLength(12);
    expect(meeting().totals.present).toBe(10);
    expect(meeting().attendance[id('Mary')]).toBe('absent');
  });

  it('2. "podupu vanda, vaayida veyyi, vaddi debbai" fills savings 100, instalment 1,000, interest 70, all as due', () => {
    const v = turnOf('podupu vanda, vaayida veyyi, vaddi debbai');
    expect(v).toEqual({ savings: 100, principal: 1000, interest: 70, fine: 0 });
    const exp = expectedFor(g, state().members[id('Lakshmi')]);
    expect(exp).toEqual({ savings: 100, instalment: 1000, interest: 70, fine: 0 });
    expect(flagsFor(exp, v, 7000)).toEqual([]);
  });

  it('3. read-back "Lakshmi garu, mottham podupu 3,400, migilina appu 6,000"; "sare" saves it', async () => {
    const v = turnOf('podupu vanda, vaayida veyyi, vaddi debbai');
    const after = commitTurn(state().members[id('Lakshmi')], v);
    expect(say.balance('Lakshmi', after.savingsTotal, after.loanOutstanding).te).toBe('Lakshmi గారు, మొత్తం పొదుపు 3,400, మిగిలిన అప్పు 6,000');
    expect(parseUtterance('sare').cmds).toContain('yes');
    await add('turn', id('Lakshmi'), { ...v, applied: 1000, flags: [] }, 'podupu vanda, vaayida veyyi, vaddi debbai');
    expect(state().members[id('Lakshmi')]).toMatchObject({ savingsTotal: 3400, loanOutstanding: 6000 });
  });

  it('4. "vanda kaadu, rendu vandalu" after saving is a new entry; the old one stays in the log', async () => {
    const old = meeting().turns[id('Lakshmi')];
    const v = turnOf('vanda kaadu, rendu vandalu', old.values as unknown as TurnValues);
    expect(v.savings).toBe(200);
    expect(v.principal).toBe(1000);
    await add('turn', id('Lakshmi'), { ...v, applied: 1000, flags: [] }, 'vanda kaadu, rendu vandalu', old.id);
    expect(log.some((e) => e.id === old.id)).toBe(true);
    expect(effective(log).some((e) => e.id === old.id)).toBe(false);
    expect(state().members[id('Lakshmi')]).toMatchObject({ savingsTotal: 3500, loanOutstanding: 6000 });
  });

  it('5. "podupu yabhai" is flagged at once: savings 50, short by 50', async () => {
    const padma = state().members[id('Padma')];
    const exp = expectedFor(g, padma);
    const v = { ...turnOf('podupu yabhai'), principal: exp.instalment, interest: exp.interest };
    expect(v.savings).toBe(50);
    const flags = flagsFor(exp, v, padma.loanOutstanding);
    expect(flags).toEqual(['savings_short']);
    expect(shortfalls(exp, v).te).toContain('పొదుపు 50 తక్కువ');
    await add('turn', id('Padma'), { ...v, applied: v.principal, flags }, 'podupu yabhai');
  });

  it('6. "naaku padi vela appu kavali, mekala kosam" asks 10,000 for goats; "ivvandi" gives it and the ledger updates', async () => {
    const req = parseLoanRequest('naaku padi vela appu kavali, mekala kosam');
    expect(req).toMatchObject({ amount: 10000, purpose: 'goats' });
    expect(say.askMonths().te).toBe('ఎన్ని నెలలు?');
    const months = parseMonths('padi nelalu')!;
    expect(months).toBe(10);
    expect(parseUtterance('ivvandi').cmds).toContain('given');
    expect(parseUtterance('vachhe nela').cmds).toContain('nextmonth');
    expect(parseUtterance('vaddu').cmds).toContain('refuse');
    const before = state().members[id('Anjamma')].loanOutstanding;
    await add('loan', id('Anjamma'), { amount: req.amount, purpose: req.purpose, months, decision: 'given', rate: g.rate }, 'ivvandi');
    expect(state().members[id('Anjamma')]).toMatchObject({ loanOutstanding: before + 10000, instalment: 1000 });
    expect(meeting().loans[0].values).toMatchObject({ amount: 10000, purpose: 'goats', decision: 'given' });
  });

  it('7. "naa balance entha?" reads her savings and loan left', () => {
    expect(parseUtterance('naa balance entha?').cmds).toContain('balance');
    const m = state().members[id('Lakshmi')];
    expect(say.balance('Lakshmi', m.savingsTotal, m.loanOutstanding).te).toBe('Lakshmi గారు, మొత్తం పొదుపు 3,500, మిగిలిన అప్పు 6,000');
  });

  it('8. "meeting mugimpu" reads totals that equal the entries; "sare" locks; the file has one row per member', async () => {
    expect(parseUtterance('meeting mugimpu').cmds).toContain('close');
    const t = meeting().totals;
    const turns = Object.values(meeting().turns).map((e) => e.values as unknown as TurnValues);
    expect(t.savings).toBe(turns.reduce((n, v) => n + v.savings, 0));
    expect(t.principal).toBe(turns.reduce((n, v) => n + v.principal, 0));
    expect(t).toMatchObject({ present: 10, savings: 250, principal: 1500, interest: 120, fines: 0, loansGiven: 10000, cash: 250 + 1500 + 120 - 10000 });
    expect(say.totals(t).te).toContain('హాజరు 10');
    expect(parseUtterance('sare').cmds).toContain('yes');
    await add('close', null, { totals: t }, 'sare');
    expect(meeting().locked).toBe(true);
    expect(parseUtterance('file pampu').cmds).toContain('sendfile');
    const csv = toCSV(g, meeting(), (await verifyChain(log)).ok).trim().split('\n');
    expect(csv).toHaveLength(13);
    expect(csv.find((r) => r.includes(',Anjamma,'))).toContain(',10000,goats,');
    expect(csv.find((r) => r.includes(',Padma,'))).toContain('savings_short');
  });

  it('9. two failed tries point to the keypad: "signal ledu, keypad vaadandi"', () => {
    const first = missCount(0, false);
    expect(first.steer).toBe(false);
    expect(missCount(first.n, false).steer).toBe(true);
    expect(missCount(first.n, true).n).toBe(0);
    expect(say.noSignal().te).toBe('సిగ్నల్ లేదు, కీప్యాడ్ వాడండి');
  });

  it('the meeting chain is intact, and a hand edit breaks it', async () => {
    expect((await verifyChain(log)).ok).toBe(true);
    const bad = log.map((e) => (e.id === 'e14' ? { ...e, values: { ...e.values, savings: 100 } } : e));
    expect((await verifyChain(bad)).ok).toBe(false);
  });
});
