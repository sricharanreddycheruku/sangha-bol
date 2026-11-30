import { describe, expect, it } from 'vitest';
import { seal } from '../src/chain';
import { expectedFor, replay, type Entry, type Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { booksBehind, daysSinceClose, groupAnswer, groupAsk, groupSay, overdueList, unpaidNames } from '../src/groupAsk';
import { chooseAlternative } from '../src/parser';

const g: Group = sampleGroup();
const id = (name: string) => g.members.find((m) => m.name === name)!.id;
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

async function meeting(log: Entry[], mid: string, date: string, o: { absent?: string[]; pay?: Record<string, number>; skip?: string[]; close?: boolean } = {}) {
  const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => { log.push(await seal(log, { ...b, id: 'e' + log.length, time: 't' + log.length })); };
  await add({ ...base, meetingId: mid, type: 'start', member: null, values: { date } });
  const absent = new Set((o.absent ?? []).map(id));
  for (const m of g.members) await add({ ...base, meetingId: mid, type: 'attendance', member: m.id, values: { status: absent.has(m.id) ? 'absent' : 'present' } });
  for (const m of g.members.filter((x) => !absent.has(x.id) && !(o.skip ?? []).includes(x.name))) {
    const e = expectedFor(g, replay(g, log).members[m.id]);
    await add({ ...base, meetingId: mid, type: 'turn', member: m.id, values: { savings: e.savings, principal: o.pay?.[m.name] ?? e.instalment, interest: e.interest, fine: 0, flags: [] } });
  }
  if (o.close !== false) await add({ ...base, meetingId: mid, type: 'close', member: null, values: {} });
}

describe('group questions by voice', () => {
  it('knows the three questions in Telugu, Hindi and English', () => {
    for (const t of ['ఎవరు ఇవ్వలేదు?', 'evaru ivvaledu', 'किसने नहीं दिया?', 'kaun baaki hai', "Who hasn't paid?"]) expect(groupAsk(t)).toBe('unpaid');
    for (const t of ['ఈ నెల ఎంత వచ్చింది?', 'ee nela entha vachindi', 'आज कितना आया?', 'how much collected so far']) expect(groupAsk(t)).toBe('collected');
    for (const t of ['ఎవరి వాయిదా బాకీ?', 'किसकी किस्त बाकी है', 'who is overdue']) expect(groupAsk(t)).toBe('overdue');
  });
  it('leaves money sentences and plain commands alone', () => {
    for (const t of ['పొదుపు వంద వాయిదా వెయ్యి', 'बचत सौ किस्त हज़ार', 'సరే', 'savings 100', 'nahi', 'Lakshmi 500 baaki']) expect(groupAsk(t)).toBeNull();
  });
  it('names present members who have not paid yet, never absent ones', async () => {
    const log: Entry[] = [];
    await meeting(log, 'M1', '2026-11-14', { absent: ['Padma'], skip: ['Lakshmi'], close: false });
    expect(unpaidNames(g, log, 'M1')).toEqual(['Lakshmi']);
    expect(groupSay.unpaid(['Lakshmi']).te).toContain('Lakshmi');
    expect(groupSay.unpaid([]).en).toBe('Everyone present has paid');
  });
  it('totals what came in today from the books', async () => {
    const log: Entry[] = [];
    await meeting(log, 'M1', '2026-11-14', { close: false });
    const t = replay(g, log).meetings[0].totals;
    const s = groupSay.collected(t);
    expect(s.en).toContain('Total ' + (t.savings + t.principal + t.interest + t.fines).toLocaleString('en-IN'));
    expect(s.te.startsWith('ఈ రోజు పొదుపు')).toBe(true);
  });
  it('lists overdue instalments from closed meetings, most missed first', async () => {
    const log: Entry[] = [];
    await meeting(log, 'M1', '2026-10-14', { pay: { Padma: 0 } });
    await meeting(log, 'M2', '2026-11-14', { absent: ['Padma'], pay: { Lakshmi: 0 } });
    const rows = overdueList(g, log);
    expect(rows.map((r) => [r.name, r.missed])).toEqual([['Padma', 2], ['Lakshmi', 1]]);
    expect(groupSay.overdue(rows).en).toBe('Instalments overdue: Padma 2 months, Lakshmi 1 month');
    expect(groupSay.overdue([]).hi).toBe('किसी की किस्त बाकी नहीं');
  });
  it('counts days since the books were last closed', async () => {
    const log: Entry[] = [];
    expect(daysSinceClose(g, log)).toBeNull();
    await meeting(log, 'M1', '2026-10-14');
    await meeting(log, 'M2', '2026-11-14', { close: false });
    expect(daysSinceClose(g, log, new Date('2026-11-30T10:00:00Z'))).toBe(47);
    expect(booksBehind(47)).toBe(true);
    expect(booksBehind(20)).toBe(false);
    expect(groupSay.booksAge(0).en).toBe('Books closed today');
  });
  it('answers from the open meeting, else the last one held', async () => {
    const log: Entry[] = [];
    expect(groupAnswer('unpaid', g, log).en).toBe('No meeting closed yet');
    await meeting(log, 'M1', '2026-10-14', { pay: { Padma: 0 } });
    await meeting(log, 'M2', '2026-11-14', { skip: ['Rani'], close: false });
    expect(groupAnswer('unpaid', g, log, 'M2').en).toBe('Still to pay, 1: Rani');
    expect(groupAnswer('unpaid', g, log).en).toBe('Still to pay, 1: Rani');
    expect(groupAnswer('collected', g, log, 'M1')).toEqual(groupSay.collected(replay(g, log).meetings[0].totals));
    expect(groupAnswer('overdue', g, log, 'M2').en).toBe('Instalments overdue: Padma 1 month');
  });
  it('the questions carry no amount for the turn parser to save', () => {
    for (const t of ['evaru ivvaledu', 'ఈ రోజు ఎంత వచ్చింది', 'किसने नहीं दिया', 'ఎవరి వాయిదా బాకీ?', 'kist baaki', 'how much collected']) {
      const p = chooseAlternative([t], {}).parsed;
      expect(groupAsk(t)).not.toBeNull();
      expect([Object.keys(p.fields).length, p.loose.length, p.corrections.length]).toEqual([0, 0, 0]);
    }
  });
});
