import { seal } from '../src/chain';
import { expectedFor, replay, type Entry, type Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';

export const g: Group = sampleGroup();
export const id = (name: string) => g.members.find((m) => m.name === name)!.id;
export const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

/** One meeting appended to log; pay overrides the principal a member paid, close false leaves it open. */
export async function meeting(log: Entry[], mid: string, date: string,
  o: { absent?: string[]; pay?: Record<string, number>; saveLess?: Record<string, number>; skip?: string[]; close?: boolean; counted?: number | 'cash'; loan?: [string, number, number] } = {}) {
  const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => { log.push(await seal(log, { ...b, id: 'e' + log.length, time: 't' + log.length })); };
  await add({ ...base, meetingId: mid, type: 'start', member: null, values: { date } });
  const absent = new Set((o.absent ?? []).map(id));
  for (const m of g.members) await add({ ...base, meetingId: mid, type: 'attendance', member: m.id, values: { status: absent.has(m.id) ? 'absent' : 'present' } });
  for (const m of g.members.filter((x) => !absent.has(x.id) && !(o.skip ?? []).includes(x.name))) {
    const e = expectedFor(g, replay(g, log).members[m.id]);
    await add({ ...base, meetingId: mid, type: 'turn', member: m.id, values: { savings: o.saveLess?.[m.name] ?? e.savings, principal: o.pay?.[m.name] ?? e.instalment, interest: e.interest, fine: 0, flags: [], expected: e } });
  }
  if (o.loan) await add({ ...base, meetingId: mid, type: 'loan', member: id(o.loan[0]), values: { amount: o.loan[1], months: o.loan[2], decision: 'given' } });
  if (o.close !== false) {
    const cash = replay(g, log).meetings.find((m) => m.id === mid)!.totals.cash;
    await add({ ...base, meetingId: mid, type: 'close', member: null, values: o.counted === undefined ? {} : { counted: o.counted === 'cash' ? cash : o.counted } });
  }
}
