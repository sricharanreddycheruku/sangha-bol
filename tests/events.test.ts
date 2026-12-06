import { describe, expect, it } from 'vitest';
import { activeMembers, bankBook, cashToDeposit, exitSettlement, isHere, meetingGaps, replay, type Entry, type Group } from '../src/ledger';
import { groupDigest, seal, verifyChain } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { goodGroup, goodValues } from '../src/validate';
import { parseBackup } from '../src/reports/restore';
import { hasQuorum, quorumNeeded, QUORUM_CHOICES } from '../src/loanRules';
import { parseArrival, parseExit } from '../src/rollcall';
import { closesLoan, saysPrevious } from '../src/screens/turnLogic';
import { hasCmd, parseUtterance, partPaid } from '../src/parser';
import { minutes } from '../src/reports/minutes';
import { ev, evT, hhmm } from '../src/features/eventStrings';
import { LANGS } from '../src/lang';

const g: Group = sampleGroup();
const by = (n: string) => g.members.find((m) => m.name === n)!;
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };
const names = g.members.map((m) => m.name);

async function books(extra: (add: (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>, time?: string) => Promise<Entry>) => Promise<void>) {
  const log: Entry[] = [];
  const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>, time = '2026-11-14T10:00:00Z') => {
    const e = await seal(log, { ...b, id: 'e' + log.length, time });
    log.push(e); return e;
  };
  await add({ ...base, meetingId: 'M1', type: 'start', member: null, values: { date: '2026-11-14', groupHash: await groupDigest(g) } });
  for (const m of g.members) await add({ ...base, meetingId: 'M1', type: 'attendance', member: m.id, values: { status: m.name === 'Rani' ? 'absent' : 'present' } });
  await extra(add);
  return log;
}

describe('late arrival and early leave', () => {
  it('a late member is marked present with her time; one who left keeps her time and is no longer here', async () => {
    const rani = by('Rani'), padma = by('Padma');
    const log = await books(async (add) => {
      await add({ ...base, meetingId: 'M1', type: 'attendance', member: rani.id, values: { status: 'present', event: 'late' } }, '2026-11-14T10:40:00Z');
      await add({ ...base, meetingId: 'M1', type: 'attendance', member: padma.id, values: { status: 'present', event: 'left' } }, '2026-11-14T11:05:00Z');
    });
    const M = replay(g, log).meetings[0];
    expect(M.attendance[rani.id]).toBe('present');
    expect(M.late).toEqual({ [rani.id]: '2026-11-14T10:40:00Z' });
    expect(M.left).toEqual({ [padma.id]: '2026-11-14T11:05:00Z' });
    expect(isHere(M, rani.id)).toBe(true);
    expect(isHere(M, padma.id)).toBe(false);
    // she went home before her turn: not counted as unpaid
    expect(meetingGaps(g, M).unpaid).not.toContain(padma.id);
    expect((await verifyChain(log)).ok).toBe(true);
  });
  it('a later absent mark clears the late time', async () => {
    const rani = by('Rani');
    const log = await books(async (add) => {
      await add({ ...base, meetingId: 'M1', type: 'attendance', member: rani.id, values: { status: 'present', event: 'late' } });
      await add({ ...base, meetingId: 'M1', type: 'attendance', member: rani.id, values: { status: 'absent' } });
    });
    expect(replay(g, log).meetings[0].late?.[rani.id]).toBeUndefined();
  });
  it('the validator takes only late or left, and only with present', () => {
    const ids = new Set(g.members.map((m) => m.id));
    const e = (values: Record<string, unknown>) => ({ type: 'attendance', member: g.members[0].id, values }) as unknown as Entry;
    expect(goodValues(e({ status: 'present', event: 'late' }), ids)).toBe(true);
    expect(goodValues(e({ status: 'present', event: 'left' }), ids)).toBe(true);
    expect(goodValues(e({ status: 'absent', event: 'late' }), ids)).toBe(false);
    expect(goodValues(e({ status: 'present', event: 'gone' }), ids)).toBe(false);
  });
  it('reads "came" and "left" in Telugu, Hindi and English, and asks or ignores when unsure', () => {
    for (const s of ['Padma vachindi', 'పద్మ వచ్చింది', 'Padma aa gayi', 'पद्मा आ गई', 'Padma just came']) expect(parseArrival(s, names), s).toEqual({ kind: 'late', name: 'Padma' });
    for (const s of ['Rani velipoyindi', 'Rani chali gayi', 'Rani had to leave', 'Rani left']) expect(parseArrival(s, names), s).toEqual({ kind: 'left', name: 'Rani' });
    for (const s of ['who is left', 'Padma raaledu', 'Padma nahi aayi', 'Padma vachindi 500 ichindi', 'Padma group nunchi velipotundi']) expect(parseArrival(s, names), s).toBeNull();
  });
});

describe('member exit settlement', () => {
  it('she gets back her savings minus what she owes; her balances end and cash to deposit drops by the payout', async () => {
    const lakshmi = by('Lakshmi');
    let before: number;
    const log = await books(async (add) => {
      await add({ ...base, meetingId: 'M1', type: 'close', member: null, values: {} });
    });
    const st = replay(g, log).members[lakshmi.id];
    const s = exitSettlement(st);
    expect(s).toEqual({ savings: st.savingsTotal, loan: st.loanOutstanding, payout: st.savingsTotal - st.loanOutstanding });
    log.pop();
    before = replay(g, log).meetings[0].totals.cash;
    await (async () => {
      const e = await seal(log, { ...base, meetingId: 'M1', type: 'exit', member: lakshmi.id, values: s, id: 'x1', time: 't' });
      log.push(e);
    })();
    const r = replay(g, log);
    expect(r.members[lakshmi.id]).toMatchObject({ savingsTotal: 0, loanOutstanding: 0, exited: true });
    expect(r.meetings[0].exits).toEqual({ [lakshmi.id]: s.payout });
    expect(r.meetings[0].totals.cash).toBe(before - s.payout);
    expect(cashToDeposit(r.meetings[0].totals)).toBe(before - s.payout);
    expect(activeMembers(g, r.members).some((m) => m.id === lakshmi.id)).toBe(false);
    expect(meetingGaps(g, r.meetings[0], [lakshmi.id]).unpaid).not.toContain(lakshmi.id);
  });
  it('a meeting with no exit keeps the same totals object as before', async () => {
    const log = await books(async () => {});
    expect('exits' in replay(g, log).meetings[0].totals).toBe(false);
  });
  it('the validator wants payout = savings - loan', () => {
    const ids = new Set(g.members.map((m) => m.id));
    const e = (values: Record<string, unknown>) => ({ type: 'exit', member: g.members[0].id, values }) as unknown as Entry;
    expect(goodValues(e({ savings: 3000, loan: 1000, payout: 2000 }), ids)).toBe(true);
    expect(goodValues(e({ savings: 1000, loan: 3000, payout: -2000 }), ids)).toBe(true);
    expect(goodValues(e({ savings: 3000, loan: 1000, payout: 2500 }), ids)).toBe(false);
    expect(goodValues({ type: 'exit', member: null, values: { savings: 0, loan: 0, payout: 0 } } as unknown as Entry, ids)).toBe(false);
  });
  it('restore accepts a backup with an exit, late, left and bank figure', async () => {
    const lakshmi = by('Lakshmi'), rani = by('Rani');
    const log = await books(async (add) => {
      await add({ ...base, meetingId: 'M1', type: 'attendance', member: rani.id, values: { status: 'present', event: 'late' } });
      await add({ ...base, meetingId: 'M1', type: 'exit', member: lakshmi.id, values: { savings: 3300, loan: 7000, payout: -3700 } });
      await add({ ...base, meetingId: 'M1', type: 'close', member: null, values: { bank: 52000 } });
    });
    const back = await parseBackup(JSON.stringify({ group: { ...g, quorum: 75 }, log }));
    expect(back.log.length).toBe(log.length);
    expect(replay(back.group, back.log).meetings[0].bankSaid).toBe(52000);
  });
  it('reads "leaving the group" and asks when two names fit', () => {
    expect(parseExit('Lakshmi group nunchi velipotundi', names)).toEqual({ name: 'Lakshmi' });
    expect(parseExit('Lakshmi samooh chhod rahi hai', names)).toEqual({ name: 'Lakshmi' });
    expect(parseExit('Lakshmi is leaving the group', names)).toEqual({ name: 'Lakshmi' });
    expect(parseExit('Lakshmi vachindi', names)).toBeNull();
  });
});

describe('loan quorum', () => {
  it('unset stays two thirds; a group can pick its own percent', () => {
    expect(quorumNeeded(14)).toBe(10);
    expect(quorumNeeded(14, 50)).toBe(7);
    expect(quorumNeeded(14, 75)).toBe(11);
    expect(quorumNeeded(10, 60)).toBe(6);
    expect(quorumNeeded(14, 100)).toBe(14);
    expect(hasQuorum(7, 14, 50)).toBe(true);
    expect(hasQuorum(9, 14)).toBe(false);
    expect(QUORUM_CHOICES).toContain(undefined);
  });
  it('quorum is a group setting that does not change the setup fingerprint', async () => {
    expect(await groupDigest({ ...g, quorum: 75 })).toBe(await groupDigest(g));
    expect(goodGroup({ ...g, quorum: 75 })).toBe(true);
    expect(goodGroup({ ...g, quorum: 0 })).toBe(false);
    expect(goodGroup({ ...g, quorum: 120 })).toBe(false);
  });
});

describe('bank passbook check', () => {
  it('books = the passbook balance said at an earlier close plus the cash since; nothing to compare before the first', async () => {
    const date2 = { date: '2026-12-14', groupHash: await groupDigest(g) }, date3 = { date: '2027-01-14', groupHash: await groupDigest(g) };
    const log = await books(async (add) => {
      await add({ ...base, meetingId: 'M1', type: 'turn', member: by('Lakshmi').id, values: { savings: 100, principal: 1000, interest: 70, fine: 0 } });
      await add({ ...base, meetingId: 'M1', type: 'close', member: null, values: { bank: 40000 } });
      await add({ ...base, meetingId: 'M2', type: 'start', member: null, values: date2 });
      await add({ ...base, meetingId: 'M2', type: 'attendance', member: by('Lakshmi').id, values: { status: 'present' } });
      await add({ ...base, meetingId: 'M2', type: 'turn', member: by('Lakshmi').id, values: { savings: 100, principal: 1000, interest: 60, fine: 0 } });
      await add({ ...base, meetingId: 'M2', type: 'close', member: null, values: {} });
      await add({ ...base, meetingId: 'M3', type: 'start', member: null, values: date3 });
    });
    const ms = replay(g, log).meetings;
    expect(bankBook(ms, 'M1')).toBeNull();
    expect(bankBook(ms, 'M2')).toBe(40000 + ms[0].totals.cash);
    expect(bankBook(ms, 'M3')).toBe(40000 + ms[0].totals.cash + ms[1].totals.cash);
  });
  it('the validator takes a money figure or nothing', () => {
    const ids = new Set<string>();
    const e = (values: Record<string, unknown>) => ({ type: 'close', member: null, values }) as unknown as Entry;
    expect(goodValues(e({ bank: 52000 }), ids)).toBe(true);
    expect(goodValues(e({}), ids)).toBe(true);
    expect(goodValues(e({ bank: -5 }), ids)).toBe(false);
  });
});

describe('meeting words', () => {
  it('more ways to say yes, no and say again', () => {
    for (const s of ['sariga undi', 'raasukondi', 'save karo', 'likh lo', 'save it', 'haan sahi hai']) expect(hasCmd(s, 'yes'), s).toBe(true);
    for (const s of ['not that', 'change it', 'badal do', 'maarchandi', 'adi kaadu', 'vo nahi']) expect(hasCmd(s, 'no'), s).toBe(true);
    for (const s of ['inkosari', 'phir bolo', 'dobara', 'come again', 'pardon']) expect(hasCmd(s, 'repeat'), s).toBe(true);
    expect(hasCmd('save the savings 100', 'yes')).toBe(false);
  });
  it('part payments keep the amount paid', () => {
    expect(partPaid('500 of the 1000')).toContain('500');
    expect(partPaid('500 of the 1000')).not.toContain('1000');
    expect(parseUtterance('kist 500 out of 1000').fields.instalment).toBe(500);
    expect(parseUtterance('kist 1000 mein se 500').fields.instalment).toBe(500);
    expect(parseUtterance('savings 100 kist 1000').fields).toMatchObject({ savings: 100, instalment: 1000 });
  });
  it('closing the whole loan and going back to the last entry', () => {
    expect(closesLoan('loan motham kattesindi')).toBe(true);
    expect(closesLoan('pura loan chuka diya')).toBe(true);
    expect(closesLoan('pura loan chahiye')).toBe(false);
    expect(saysPrevious('undo')).toBe(true);
    expect(saysPrevious('mundudi')).toBe(true);
  });
});

describe('event strings and minutes', () => {
  it('every key has all ten languages', () => {
    for (const k of ['lateAsk', 'leftAsk', 'exitAsk', 'bankMatch', 'quorumLabel'] as const) {
      const t = evT(k, { name: 'X', time: '10:40', savings: '1', loan: '2', pay: '3', bank: '4', books: '5', diff: '6', names: 'A' });
      for (const l of LANGS) expect(t[l], k + ' ' + l).toMatch(/\S/);
    }
  });
  it('minutes show the late time beside her name', async () => {
    const rani = by('Rani');
    const log = await books(async (add) => {
      await add({ ...base, meetingId: 'M1', type: 'attendance', member: rani.id, values: { status: 'present', event: 'late' } }, '2026-11-14T10:40:00Z');
    });
    const M = replay(g, log).meetings[0];
    expect(minutes(g, M, 'en')).toContain('Rani (' + ev('lateTag', 'en', { time: hhmm('2026-11-14T10:40:00Z') }) + ')');
  });
});

describe('came for something else is not a late arrival', () => {
  it('reads only the arrival', () => {
    const n = ['Padma', 'Lakshmi'];
    for (const s of ['Lakshmi came to collect', 'Lakshmi came for the loan']) expect(parseArrival(s, n), s).toBeNull();
    for (const s of ['Padma came', 'Padma came just now', 'Padma came late']) expect(parseArrival(s, n), s).toEqual({ kind: 'late', name: 'Padma' });
  });
});
