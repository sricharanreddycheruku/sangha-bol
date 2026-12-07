import { describe, expect, it } from 'vitest';
import { hasCmd, parseUtterance } from '../src/parser';
import { exitSettlement, replay, type Entry, type Group } from '../src/ledger';
import { groupDigest, seal } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { loanWalk } from '../src/reports/loans';
import { groupHealth } from '../src/reports/health';
import { parseArrival } from '../src/rollcall';
import { closesLoan, saysNo } from '../src/screens/turnLogic';

describe('S1: "no change" is a yes only when nothing else follows', () => {
  for (const t of ['no change', 'yes no change', 'no change ok', 'marpu ledu', 'sare marpu ledu', 'कोई बदलाव नहीं', 'हाँ बदलाव नहीं', 'అవును మార్పు లేదు', 'badlav nahi haan']) {
    it('yes: ' + t, () => { expect(hasCmd(t, 'yes')).toBe(true); expect(saysNo(t)).toBe(false); });
  }
  for (const t of ['no change it', 'no change the amount', 'no change savings to 200', 'marpu ledu savings 200', 'badlav nahi savings 200 karo', 'बदलाव नहीं बचत 200', 'మార్పు లేదు పొదుపు 200']) {
    it('still a correction: ' + t, () => {
      const yes = hasCmd(t, 'yes') && !saysNo(t) && Object.keys(parseUtterance(t).fields).length === 0;
      expect(yes).toBe(false);
    });
  }
});

describe('S1 detail', () => {
  it('a correction after no change reads as no', () => {
    for (const t of ['no change it', 'no change the amount', 'no change savings to 200']) expect(hasCmd(t, 'no') || parseUtterance(t).fields.savings === 200).toBe(true);
  });
});

describe('S2: an instalment word never closes the loan', () => {
  for (const t of ['लोन की पूरी किस्त दी', 'appu kisti motham kattindi', 'అప్పు వాయిదా పూర్తిగా కట్టింది', 'loan instalment pura diya', 'full loan instalment paid']) {
    it('not a close: ' + t, () => { expect(closesLoan(t)).toBe(false); });
  }
  for (const t of ['appu motham kattesindi', 'poora loan chuka diya', 'close her loan']) {
    it('still a close: ' + t, () => { expect(closesLoan(t)).toBe(true); });
  }
});

const g: Group = sampleGroup();
const by = (n: string) => g.members.find((m) => m.name === n)!;
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };
type Add = (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => Promise<Entry>;
async function meeting(run: (add: Add, log: Entry[]) => Promise<void>) {
  const log: Entry[] = [];
  const add: Add = async (b) => { const e = await seal(log, { ...b, id: 'e' + log.length, time: '2026-11-14T10:00:00Z' }); log.push(e); return e; };
  await add({ ...base, meetingId: 'M1', type: 'start', member: null, values: { date: '2026-11-14', groupHash: await groupDigest(g) } });
  for (const m of g.members) await add({ ...base, meetingId: 'M1', type: 'attendance', member: m.id, values: { status: 'present' } });
  await run(add, log);
  return log;
}
const turn = (add: Add, id: string, v: Record<string, unknown>) => add({ ...base, meetingId: 'M1', type: 'turn', member: id, values: { savings: 100, principal: 0, interest: 0, fine: 0, ...v } });

describe('S3: the exit meeting does not count a missed instalment', () => {
  it('a member settled by payout in the meeting she leaves is not missed', async () => {
    const padma = by('Padma');
    const log = await meeting(async (add, log) => {
      for (const m of g.members) if (m.id !== padma.id) { const s = replay(g, log).members[m.id]; await turn(add, m.id, { principal: Math.min(s.instalment, s.loanOutstanding), interest: Math.round(s.loanOutstanding * 0.01) }); }
      await add({ ...base, meetingId: 'M1', type: 'exit', member: padma.id, values: exitSettlement(replay(g, log).members[padma.id]) });
      await add({ ...base, meetingId: 'M1', type: 'close', member: null, values: {} });
    });
    const row = loanWalk(g, log).rows.find((r) => r.memberId === padma.id)!;
    expect(row.missed).toBe(0);
    expect(groupHealth(g, log).repaymentPct).toBe(100);
  });
});

describe('S4: any inflected months word keeps the loan amount', () => {
  for (const t of ['appu 20000 lo 12 nelalaki', 'appu 20000 lo 12 nelallo', 'appu 20000 lo 12 నెలలకు', 'appu 20000 lo 12 నెలలో', 'loan 20000 mein 12 mahino', 'loan 20000 mein 12 mahinon', 'loan 20000 mein 12 महीनों', 'loan 20000 in 12 months', 'loan 20000 in 12 monthly']) {
    it(t, () => { expect(parseUtterance(t).fields.loan).toBe(20000); });
  }
});

describe('S6: a turn or correction after exit does not change the meeting', () => {
  const padma = by('Padma');
  async function run(after: (add: Add, log: Entry[], first: Entry) => Promise<void>) {
    return meeting(async (add, log) => {
      const first = await turn(add, padma.id, { savings: 100 });
      await add({ ...base, meetingId: 'M1', type: 'exit', member: padma.id, values: exitSettlement(replay(g, log).members[padma.id]) });
      await after(add, log, first);
      await add({ ...base, meetingId: 'M1', type: 'close', member: null, values: {} });
    });
  }
  const plain = () => run(async () => {});
  it('a correction after exit leaves her turn and the meeting cash as they were', async () => {
    const want = replay(g, await plain()).meetings[0];
    const log = await run(async (add, _l, first) => { await add({ ...base, meetingId: 'M1', type: 'turn', member: padma.id, corrects: first.id, values: { savings: 300, principal: 0, interest: 0, fine: 0 } }); });
    const M = replay(g, log).meetings[0];
    expect(M.turns[padma.id].values.savings).toBe(100);
    expect(M.totals).toEqual(want.totals);
  });
  it('a correction of a turn made after exit does not replace her real turn', async () => {
    const log = await run(async (add) => {
      const late = await turn(add, padma.id, { savings: 50 });
      await add({ ...base, meetingId: 'M1', type: 'turn', member: padma.id, corrects: late.id, values: { savings: 70, principal: 0, interest: 0, fine: 0 } });
    });
    const M = replay(g, log).meetings[0];
    expect(M.turns[padma.id].values.savings).toBe(100);
    expect(M.totals).toEqual(replay(g, await plain()).meetings[0].totals);
  });
});

describe('M3: "what" and a bare loan word are not money questions', () => {
  const names = ['Padma', 'Rani', 'Lakshmi'];
  it('"Padma took loan and left" is a leaving', () => { expect(parseArrival('Padma took loan and left', names)).toEqual({ kind: 'left', name: 'Padma' }); });
  it('"Padma left, what about Rani" is no longer swallowed by the money check', () => { expect(parseArrival('Padma left what about Rani', names)).not.toBeNull(); });
  for (const t of ['how much loan left', 'what loan does Padma have left', 'Padma balance left', 'kitna loan baaki Padma chali gayi', 'Padma loan entha left']) {
    it('still a question: ' + t, () => { expect(parseArrival(t, names)).toBeNull(); });
  }
});

describe('A2 S1: a harmless no-word is a yes only at the end or before a yes word', () => {
  for (const t of ['no problem', 'parvaledu', 'పర్వాలేదు', 'koi baat nahi', 'कोई बात नहीं', 'no problem ok', 'koi baat nahi theek hai', 'sare parvaledu']) {
    it('yes: ' + t, () => { expect(hasCmd(t, 'yes')).toBe(true); expect(saysNo(t)).toBe(false); });
  }
  for (const t of ['పర్వాలేదు తప్పు', 'koi baat nahi bhool ho gayi', 'कोई बात नहीं भूल हो गई', 'कोई बात नहीं ठीक करो', 'no problem that is not right', 'no problem fix it']) {
    it('not a save: ' + t, () => {
      const save = hasCmd(t, 'yes') && !saysNo(t) && Object.keys(parseUtterance(t).fields).length === 0;
      expect(save).toBe(false);
    });
  }
});

describe('A2 S6: a correction after exit of an already corrected turn keeps the at-exit turn', () => {
  const padma = by('Padma');
  const fix = (add: Add, first: Entry, savings: number) => add({ ...base, meetingId: 'M1', type: 'turn', member: padma.id, corrects: first.id, values: { savings, principal: 0, interest: 0, fine: 0 } });
  it('cash and payout agree with the corrected turn', async () => {
    const run = async (post: boolean) => meeting(async (add, log) => {
      const first = await turn(add, padma.id, { savings: 100 });
      await fix(add, first, 150);
      await add({ ...base, meetingId: 'M1', type: 'exit', member: padma.id, values: exitSettlement(replay(g, log).members[padma.id]) });
      if (post) await fix(add, first, 400);
      await add({ ...base, meetingId: 'M1', type: 'close', member: null, values: {} });
    });
    const want = replay(g, await run(false)).meetings[0];
    const M = replay(g, await run(true)).meetings[0];
    expect(M.turns[padma.id].values.savings).toBe(150);
    expect(M.totals).toEqual(want.totals);
    expect(M.exits).toEqual(want.exits);
  });
});
