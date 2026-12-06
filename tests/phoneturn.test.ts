import { describe, expect, it } from 'vitest';
import { replay, type Entry } from '../src/ledger';
import { seal } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { phoneStill, phoneTurn } from '../src/features/phoneTurn';

const g = sampleGroup();
const [a, b] = g.members;

async function log(opts: { presentA?: boolean; turnA?: boolean; closed?: boolean } = {}) {
  const l: Entry[] = [];
  const add = async (x: Pick<Entry, 'type' | 'member' | 'values'>) => {
    l.push(await seal(l, { alternatives: [], chosenText: '', mode: 'voice', corrects: null, ...x, meetingId: 'M1', id: 'e' + l.length, time: '2026-11-14T10:00:00Z' }));
  };
  await add({ type: 'start', member: null, values: { date: '2026-11-14' } });
  await add({ type: 'attendance', member: a.id, values: { status: opts.presentA === false ? 'absent' : 'present' } });
  if (opts.turnA) await add({ type: 'turn', member: a.id, values: { savings: 100, principal: 0, interest: 0, fine: 0 } });
  if (opts.closed) await add({ type: 'close', member: null, values: {} });
  return l;
}

describe('a phone line becomes a normal turn only after the secretary says yes', () => {
  it('builds a savings turn with the usual flags and it replays into the books', async () => {
    const l = await log();
    const r = replay(g, l);
    const t = phoneTurn(g, r.members, r.meetings[0], { member: a.name, savings: 100 });
    if (!t.ok) throw new Error(t.reason);
    expect(t.body.type).toBe('turn');
    expect(t.body.values).toMatchObject({ savings: 100, principal: 0, interest: 0, fine: 0 });
    l.push(await seal(l, { ...t.body, id: 'e9', time: '2026-11-14T10:05:00Z' }));
    expect(replay(g, l).meetings[0].totals.savings).toBe(100);
  });

  it('refuses when there is no open meeting, she is absent, unknown, or already has a turn', async () => {
    const pick = async (o: Parameters<typeof log>[0], name = a.name) => {
      const r = replay(g, await log(o));
      return phoneTurn(g, r.members, r.meetings[0], { member: name, savings: 100 });
    };
    expect(await pick({ presentA: false })).toEqual({ ok: false, reason: 'noMeeting' });
    expect(await pick({ closed: true })).toEqual({ ok: false, reason: 'noMeeting' });
    expect(await pick({}, 'Nobody Here')).toEqual({ ok: false, reason: 'notFound' });
    expect((await pick({}, a.name.toLowerCase())).ok).toBe(true);
    expect(await pick({}, b.name)).toEqual({ ok: false, reason: 'noMeeting' });
    expect(await pick({ turnA: true })).toEqual({ ok: false, reason: 'already' });
    expect(phoneTurn(g, replay(g, []).members, undefined, { member: a.name, savings: 100 })).toEqual({ ok: false, reason: 'noMeeting' });
  });
});

describe('two quick taps on Yes for one phone line', () => {
  it('save one turn: the second is checked again in the save queue and refused', async () => {
    const l = await log();
    const r = replay(g, l);
    const line = { member: a.name, savings: 100 };
    // both taps built their turn from the same screen, before either was saved
    const t1 = phoneTurn(g, r.members, r.meetings[0], line), t2 = phoneTurn(g, r.members, r.meetings[0], line);
    if (!t1.ok || !t2.ok) throw new Error('not ok');
    let queue = Promise.resolve();
    const save = (body: typeof t1.body) => (queue = queue.then(async () => {
      if (!phoneStill(g, l, body.meetingId, line)) return;
      l.push(await seal(l, { ...body, id: 'p' + l.length, time: '2026-11-14T10:05:00Z' }));
    }));
    await Promise.all([save(t1.body), save(t2.body)]);
    expect(l.filter((e) => e.type === 'turn' && e.member === a.id)).toHaveLength(1);
  });
});
