// One member at a time: the screen moves on by itself, and nothing said after that may reach the wrong member.
import { expect, test } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { createLiveRun } from '../src/live/run';
import { nextPayer } from '../src/live/understand';
import { sampleGroup } from '../src/sample';
import { paidUp, shownAfter } from '../src/screens/Live';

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
    if (view.reason === 'saved' && paidUp(view, next)) run.look(nextPayer(run.view().state, next), false);
  }
  const { meeting } = run.view().state;
  const id = (name: string) => group.members.find(m => m.name === name)!.id;
  return {
    sum: (name: string) => { const v = meeting.turns[id(name)]?.values; return v ? Number(v.savings) + Number(v.principal) + Number(v.interest) + Number(v.fine) : null; },
    mark: (name: string) => meeting.attendance[id(name)],
    loan: (member: string) => meeting.loans.find((x) => x.member === member)?.values.amount,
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

test.each([['en', 'Lakshmi savings 100', 'paid'], ['en', 'Lakshmi savings 100', 'Lakshmi paid'], ['te', 'లక్ష్మి పొదుపు వంద', 'లక్ష్మి కట్టింది'], ['te', 'లక్ష్మి పొదుపు వంద', 'కట్టింది'], ['hi', 'लक्ष्मी बचत सौ', 'लक्ष्मी ने दे दिया']] as const)('%s: "%s" then "%s" settles the rest of her dues', async (lang, first, then) => {
  const m = await screen(lang, [first, then]);
  expect(m.sum('Lakshmi')).toBe(1170);
  expect(m.sum('Padma')).toBeNull();
});

test('a fine already taken stays when the rest is paid', async () => {
  expect((await screen('en', ['Lakshmi fine 10', 'Lakshmi paid'])).sum('Lakshmi')).toBe(1180);
});

test.each([['en', 'Venkayamma', 'new loan'], ['te', 'వెంకాయమ్మ', 'కొత్త అప్పు'], ['hi', 'वेंकायम्मा', 'नया कर्ज़']] as const)('%s: "new loan" is for the member called by name, and asks before saving', async (lang, name, words) => {
  const group = { ...sampleGroup(), lang }, id = group.members.find((m) => m.name === 'Venkayamma')!.id;
  expect((await screen(lang, [name, words])).loan(id)).toBeUndefined();
  expect((await screen(lang, [name, words, '2000', '10', { en: 'yes', te: 'సరే', hi: 'हाँ' }[lang]])).loan(id)).toBe(2000);
});

test('"new loan" is refused while she still owes one', async () => {
  const id = sampleGroup().members.find((m) => m.name === 'Lakshmi')!.id;
  expect((await screen('en', ['Lakshmi', 'new loan', '2000', '10', 'yes'])).loan(id)).toBeUndefined();
});

test.each(['Has Lakshmi paid?', 'has Lakshmi paid', 'did Lakshmi pay'])('"%s" after a part payment saves nothing', async (line) => {
  expect((await screen('en', ['Lakshmi savings 100', line])).sum('Lakshmi')).toBe(100);
});

test('paying the rest keeps the extra savings already given', async () => {
  expect((await screen('en', ['Lakshmi savings 170', 'paid'])).sum('Lakshmi')).toBe(1240);
});

test('"she needs a new loan?" is a question, not a request', async () => {
  const id = sampleGroup().members.find((m) => m.name === 'Venkayamma')!.id;
  expect((await screen('en', ['Venkayamma', 'she needs a new loan?', '2000', '10', 'yes'])).loan(id)).toBeUndefined();
});

test('a member tapped while a sentence is still being read gets the next words', async () => {
  const group = sampleGroup(), log: Entry[] = [await seal([], { id: 'start', time: '0', meetingId: 'm', type: 'start', member: null, values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null })];
  let answer: (v: null) => void = () => {};
  const run = createLiveRun({
    onChange() {}, speak() {}, reader: () => new Promise((r) => { answer = r; }),
    getCtx: () => ({ group, log, lang: 'en', append: async (b) => { const e = await seal(log, { ...b, id: String(log.length), time: String(log.length) }); log.push(e); return e; } }),
  });
  const id = (name: string) => group.members.find((m) => m.name === name)!.id;
  const wait = () => new Promise((r) => setTimeout(r, 30));
  run.enqueue({ id: 1, alts: ['everyone is present'], via: 'typed', from: 0, to: 1 }); await wait(); answer(null); await wait();
  run.look(id('Lakshmi'));
  run.enqueue({ id: 2, alts: ['the bank officer told her about some payment for the school committee'], via: 'typed', from: 2, to: 3 }); await wait();
  const reading = run.view().thinking;
  run.look(id('Padma'));
  run.enqueue({ id: 3, alts: ['fine 20'], via: 'typed', from: 4, to: 5 });
  answer(null); await wait(); answer(null); await wait();
  expect(reading).toBe(true);
  expect(run.view().state.meeting.turns[id('Lakshmi')]).toBeUndefined();
  expect(Number(run.view().state.meeting.turns[id('Padma')]?.values.fine)).toBe(20);
});
