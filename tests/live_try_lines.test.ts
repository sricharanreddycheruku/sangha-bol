// Every line on the "Try to break it" card must do what the card says, in order, with the AI reader off.
import { expect, test } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { createLiveRun } from '../src/live/run';
import { TRY_LINES } from '../src/live/proof';
import { sampleGroup } from '../src/sample';

for (const lang of ['en', 'te', 'hi'] as const) {
  test(`try to break it, ${lang}`, async () => {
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
    const paid = (v: ReturnType<typeof run.view>, name: string) => Number(v.state.meeting.turns[id(name)]?.values.savings ?? 0);
    const lines = TRY_LINES[lang]!.map(([text]) => text);
    expect(Object.values((await say(lines[0])).state.meeting.attendance).filter(a => a === 'present')).toHaveLength(12);
    let v = await say(lines[1]);
    expect([paid(v, 'Mary'), v.how]).toEqual([150, { via: 'typed', read: 'rules' }]);
    v = await say(lines[2]);
    expect([paid(v, 'Mary'), paid(v, 'Rani')]).toEqual([0, 150]);
    v = await say(lines[3]);
    expect([paid(v, 'Padma'), v.state.ask?.kind]).toEqual([0, 'amount']);
    const before = log.length;
    v = await say(lines[4]);
    expect(paid(v, 'Mary')).toBe(0);
    v = await say(lines[5]);
    expect([paid(v, 'Padma'), v.state.ask?.kind]).toEqual([0, 'amount']);
    v = await say(lines[6]);
    expect(v.state.ask?.kind).not.toBe('loan');
    v = await say(lines[7]);
    expect(v.say?.en).toMatch(/left|not paid|still/i);
    expect(log).toHaveLength(before);
  });
}
