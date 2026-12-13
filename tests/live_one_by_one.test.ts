// One member at a time: the screen moves on by itself, and nothing said after that may reach the wrong member.
import { expect, test } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { createLiveRun } from '../src/live/run';
import { nextPayer } from '../src/live/understand';
import { sampleGroup } from '../src/sample';
import { shownAfter } from '../src/screens/Live';

const ALL = { en: 'everyone is present', te: 'అందరూ ఉన్నారు', hi: 'सब आए हैं' };

/** Says the lines and moves the screen the way Live does: to the member a line was about, then on when she has paid. */
async function screen(lang: 'en' | 'te' | 'hi', lines: string[]) {
  const group = { ...sampleGroup(), lang };
  const log: Entry[] = [await seal([], { id: 'start', time: '0', meetingId: 'm', type: 'start', member: null, values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null })];
  const run = createLiveRun({
    onChange() {}, speak() {}, reader: () => Promise.resolve(null),
    getCtx: () => ({ group, log, lang, append: async (b) => { const e = await seal(log, { ...b, id: String(log.length), time: String(log.length) }); log.push(e); return e; } }),
  });
  let n = 0;
  for (const text of [ALL[lang], ...lines]) {
    run.enqueue({ id: ++n, alts: [text], via: 'typed', from: n * 3000, to: n * 3000 + 800 });
    for (let i = 0; i < 400 && (i < 4 || run.view().thinking || run.view().reason === 'acts'); i++) await new Promise(r => setTimeout(r, 2));
    const view = run.view();
    const next = ['saved', 'question', 'no action'].includes(view.reason) ? shownAfter(view) : null;
    if (!next || next === 'end' || view.state.ask) continue;
    run.look(next, false);
    if (view.reason === 'saved' && view.acts.every(a => a.do === 'pay') && run.view().state.meeting.turns[next]) run.look(nextPayer(run.view().state, next), false);
  }
  const { meeting } = run.view().state;
  const id = (name: string) => group.members.find(m => m.name === name)!.id;
  return {
    sum: (name: string) => { const v = meeting.turns[id(name)]?.values; return v ? Number(v.savings) + Number(v.principal) + Number(v.interest) + Number(v.fine) : null; },
    mark: (name: string) => meeting.attendance[id(name)],
  };
}

test.each([['en', 'paid', 'ok'], ['en', 'paid', 'yes'], ['te', 'కట్టింది', 'సరే'], ['hi', 'दे दिया', 'ठीक है']] as const)('%s: "%s" then "%s" does not pay the next member', async (lang, ...lines) => {
  const m = await screen(lang, lines);
  expect(m.sum('Saraswathi')).toBe(100);
  expect(m.sum('Lakshmi')).toBeNull();
});

test.each([['en', 'paid', ['chatting', 'no, 75']], ['en', 'paid', ['ok no 75']], ['en', 'paid', ['that was 75']], ['te', 'కట్టింది', ['అరే కాదు, 75']], ['te', 'కట్టింది', ['లేదు, 75']], ['hi', 'दे दिया', ['अरे नहीं, 75']]] as const)('%s: a late correction after "%s" (%j) stays with the member who paid', async (lang, first, rest) => {
  const m = await screen(lang, [first, ...rest]);
  expect(m.sum('Saraswathi')).toBe(75);
  expect(m.sum('Lakshmi')).toBeNull();
});

test('a bare "not there" in Telugu does not mark the next member absent', async () => {
  expect((await screen('te', ['కట్టింది', 'లేదు'])).mark('Lakshmi')).toBe('present');
});

test('an amount after "wait" is for the member on the screen', async () => {
  const m = await screen('en', ['paid', 'wait', '100']);
  expect(m.sum('Saraswathi')).toBe(100);
  expect(m.sum('Lakshmi')).toBe(100);
});

test('"no" after two same amounts takes back only the second', async () => {
  const m = await screen('en', ['100', '100', 'no']);
  expect(m.sum('Saraswathi')).toBe(100);
  expect(m.sum('Lakshmi')).toBe(0);
});

test.each([['en', 'she is absent'], ['te', 'ఆమె రాలేదు'], ['hi', 'वह नहीं आई']] as const)('%s: "%s" is about the member on the screen', async (lang, line) => {
  expect((await screen(lang, [line])).mark('Saraswathi')).toBe('absent');
});
