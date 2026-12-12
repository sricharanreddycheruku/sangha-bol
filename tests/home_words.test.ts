// The three lines Home tells people to say must do what they promise on the sample books, with the AI reader off.
import { expect, test } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { createLiveRun } from '../src/live/run';
import { sampleGroup } from '../src/sample';
import { homeWord } from '../src/screens/homeWords';
import { groupAsk } from '../src/groupAsk';

for (const lang of ['en', 'te', 'hi'] as const) {
  test(`home examples, ${lang}`, async () => {
    const group = { ...sampleGroup(), lang };
    const id = (name: string) => group.members.find(m => m.name === name)!.id;
    const log: Entry[] = [await seal([], { id: 'start', time: '0', meetingId: 'm', type: 'start', member: null, values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null })];
    const run = createLiveRun({
      onChange() {}, speak() {}, reader: () => Promise.resolve(null),
      getCtx: () => ({ group, log, lang, append: async (b) => { const e = await seal(log, { ...b, id: String(log.length), time: String(log.length) }); log.push(e); return e; } }),
    });
    let n = 0;
    const say = async (text: string) => {
      run.enqueue({ id: ++n, alts: [text], via: 'typed', from: n * 1000, to: n * 1000 + 800 });
      for (let i = 0; i < 400 && (i < 4 || run.view().thinking || run.view().reason === 'acts'); i++) await new Promise(r => setTimeout(r, 5));
      return run.view();
    };
    expect(Object.values((await say(homeWord('all', lang))).state.meeting.attendance).filter(a => a === 'present')).toHaveLength(12);
    expect((await say(homeWord('pay', lang))).state.meeting.turns[id('Mary')]?.values.savings).toBe(100);
    const loan = await say(homeWord('loan', lang));
    expect(loan.state.ask).toMatchObject({ kind: 'loan', member: id('Anjamma'), amount: 2000 });
    expect(groupAsk(homeWord('askEg', lang))).toBe('overdue');
  });
}
