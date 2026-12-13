// Short and half-heard lines a room really says. Each must move the meeting on, and none may save a wrong amount.
import { describe, expect, test, vi } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { createLiveRun } from '../src/live/run';
import { sampleGroup } from '../src/sample';
import { nextPayer } from '../src/live/understand';
import { shownAfter } from '../src/screens/Live';

const ALL = 'everyone is present';
async function meeting(lang: 'en' | 'te' | 'hi', lines: string[]) {
  const group = { ...sampleGroup(), lang };
  const log: Entry[] = [await seal([], { id: 'start', time: '0', meetingId: 'm', type: 'start', member: null, values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null })];
  const run = createLiveRun({
    onChange() {}, speak() {}, reader: () => Promise.resolve(null),
    getCtx: () => ({ group, log, lang, append: async (b) => { const e = await seal(log, { ...b, id: String(log.length), time: String(log.length) }); log.push(e); return e; } }),
  });
  let n = 0;
  for (const text of lines) {
    run.enqueue({ id: ++n, alts: [text], via: 'typed', from: n * 1000, to: n * 1000 + 800 });
    for (let i = 0; i < 400 && (i < 4 || run.view().thinking || run.view().reason === 'acts'); i++) await new Promise(r => setTimeout(r, 5));
  }
  const view = run.view(), { state } = view;
  const id = (name: string) => group.members.find(m => m.name === name)!.id;
  const sum = (name: string) => { const v = state.meeting.turns[id(name)]?.values; return v ? Number(v.savings) + Number(v.principal) + Number(v.interest) + Number(v.fine) : null; };
  return { run, view, state, sum, id, here: Object.values(state.meeting.attendance).filter(a => a === 'present').length, turns: Object.keys(state.meeting.turns).length,
    loans: log.filter(e => e.type === 'loan'), closed: log.some(e => e.type === 'close') };
}

test.each(['All are 1000 next step.', 'all are present next step', 'all are press end', 'everyone is president'])('roll call: %s', async (line) => {
  expect((await meeting('en', [line])).here).toBe(12);
});
test('roll call with a next word, Telugu and Hindi', async () => {
  expect((await meeting('te', ['అందరూ ఉన్నారు తర్వాత'])).here).toBe(12);
  expect((await meeting('hi', ['सब आए हैं अगला'])).here).toBe(12);
});
test.each([['en', 'next', 'paid'], ['en', 'next step', '100'], ['en', 'next', 'yes'], ['te', 'తర్వాత', 'వంద'], ['te', 'నెక్స్ట్', 'కట్టింది'], ['hi', 'अगला', 'सौ']] as const)('%s: %s, then %s', async (lang, a, b) => {
  const m = await meeting(lang, [ALL, a, b]);
  expect(m.sum('Saraswathi')).toBe(100); expect(m.turns).toBe(1);
});
describe('a name and "paid"', () => {
  test('asks first', async () => { const m = await meeting('en', [ALL, 'Lakshmi paid']); expect(m.turns).toBe(0); expect(m.state.ask).toMatchObject({ kind: 'amount', member: m.id('Lakshmi') }); });
  test('full', async () => expect((await meeting('en', [ALL, 'Lakshmi paid', 'full'])).sum('Lakshmi')).toBe(1170));
  test('someone else speaks', async () => { const m = await meeting('en', [ALL, 'Lakshmi paid', 'Mary 100 savings']); expect(m.sum('Mary')).toBe(100); expect(m.sum('Lakshmi')).toBeNull(); });
  test.each(['Lakshmi will pay tomorrow', 'did Lakshmi pay', 'Saraswati saved 100 last month', 'all paid 500'])('saves nothing: %s', async (x) => expect((await meeting('en', [ALL, x])).turns).toBe(0));
});
test('saved, and a fine in the same line', async () => {
  expect((await meeting('en', [ALL, 'Saraswati saved 100 rupees'])).sum('Saraswathi')).toBe(100);
  expect((await meeting('en', [ALL, 'Bhavani paid 100 fine 10'])).sum('Bhavani')).toBe(110);
});
test.each([['en', 'everyone paid 100'], ['te', 'అందరూ వంద కట్టారు'], ['hi', 'सबने 100 दिया']] as const)('%s: %s', async (lang, x) => {
  const m = await meeting(lang, [ALL, x]); expect(m.turns).toBe(12); expect(m.sum('Lakshmi')).toBe(100);
});
test.each([['en', 'loan of 2000 for Anjamma', '10', 'approved'], ['en', 'loan of 2000 for Anjamma', '10', 'yes give it'], ['te', 'అంజమ్మకి రెండు వేలు అప్పు కావాలి', '10', 'ఇవ్వండి'], ['hi', 'अंजम्मा को 2000 का लोन चाहिए', '10', 'हाँ']] as const)('%s loan: a bare number is the months, never the amount', async (lang, ...x) => {
  const m = await meeting(lang, [ALL, ...x]);
  expect(m.loans).toHaveLength(1); expect(m.loans[0].values).toMatchObject({ amount: 2000, months: 10, decision: 'given' });
});
test.each(['finish', 'we are done', "that's all", 'close', 'stop the meeting'])('%s asks, then closes', async (x) => {
  const m = await meeting('en', [ALL, x]); expect(m.closed).toBe(false); expect(m.state.ask?.kind).toBe('close');
  expect((await meeting('en', [ALL, x, 'yes'])).closed).toBe(true);
});
describe('one member at a time on the screen', () => {
  const shown = async (lines: string[]) => { const m = await meeting('en', lines); const at = shownAfter(m.view); return at === 'end' ? at : m.state.group.members.find((x) => x.id === at)?.name ?? null; };
  test('the screen follows what was said', async () => {
    expect(await shown([ALL])).toBe('Saraswathi');
    expect(await shown([ALL, 'Lakshmi paid in full'])).toBe('Lakshmi');
    expect(await shown([ALL, 'Padma savings 100 and Lakshmi savings 50'])).toBe('Lakshmi');
    expect(await shown([ALL, 'Saraswathi savings 100', 'next'])).toBe('Lakshmi');
    expect(await shown(['Padma is present'])).toBe('Padma');
    expect(await shown([ALL, 'close the meeting'])).toBe('end');
  });
  test('after stepping to a member by hand, words without a name are about her', async () => {
    const m = await meeting('en', [ALL]);
    m.run.look(m.id('Padma'));
    expect(m.run.view()).toMatchObject({ heard: '', say: null });
    m.run.enqueue({ id: 50, alts: ['paid'], via: 'typed', from: 9000, to: 9800 });
    await vi.waitFor(() => expect(Object.keys(m.run.view().state.meeting.turns)).toEqual([m.id('Padma')]));
  });
  test.each([['en', 'paid', 'no, 75'], ['te', 'కట్టింది', 'కాదు 75'], ['hi', 'दे दिया', 'नहीं 75']] as const)('%s: the screen moves on by itself, "%s" is the next one, "%s" the one before', async (lang, paid, fix) => {
    const m = await meeting(lang, [ALL, 'Saraswathi paid in full']);
    const say = async (text: string, id: number) => { m.run.enqueue({ id, alts: [text], via: 'browser', from: id * 1000, to: id * 1000 + 800 }); await new Promise((r) => setTimeout(r, 300)); };
    const sum = (name: string) => (['savings', 'principal', 'interest', 'fine'] as const).reduce((a, k) => a + Number(m.run.view().state.meeting.turns[m.id(name)]?.values[k] ?? 0), 0);
    m.run.look(m.id('Lakshmi'), false);
    await say('the weather is nice today', 50);
    expect(sum('Lakshmi')).toBe(0);
    m.run.look(m.id('Lakshmi'), false);
    await say(fix, 51);
    expect(sum('Saraswathi')).toBe(75); expect(sum('Lakshmi')).toBe(0);
    m.run.look(m.id('Lakshmi'), false);
    await say(paid, 120);
    expect(sum('Lakshmi')).toBe(1170);
  });
  test('stepping away drops the open question, so a late yes saves nothing', async () => {
    const m = await meeting('en', [ALL, 'close the meeting']);
    m.run.look(m.id('Padma'));
    m.run.enqueue({ id: 50, alts: ['yes'], via: 'typed', from: 9000, to: 9800 });
    await new Promise((r) => setTimeout(r, 300));
    expect(m.run.view().closed).toBeNull();
  });
  test.each(['en', 'te', 'hi'] as const)('the buttons alone end the meeting: %s', async (lang) => {
    const names = sampleGroup().members.map((m) => m.name);
    const m = await meeting(lang, [...names.map((n) => `${n} is present`), ...names.map((n) => `${n} paid in full`)]);
    expect(m.here).toBe(12); expect(m.turns).toBe(12); expect(nextPayer(m.state)).toBeNull();
    expect((await meeting(lang, [ALL, 'close the meeting', 'yes'])).closed).toBe(true);
  }, 60000);
});
test.each([['en', 'paid', 'yes'], ['te', 'కట్టింది', 'అవును'], ['hi', 'दे दिया', 'हाँ']] as const)('%s: "%s" with no name asks for the next woman before saving', async (lang, a, b) => {
  const asked = await meeting(lang, [ALL, 'Saraswathi savings 100', a]);
  expect(asked.turns).toBe(1); expect(asked.state.ask).toMatchObject({ kind: 'amount', member: asked.id('Lakshmi') });
  expect((await meeting(lang, [ALL, 'Saraswathi savings 100', a, b])).sum('Lakshmi')).toBe(1170);
});
test('a correction or an extra amount still goes to the woman who just paid', async () => {
  expect((await meeting('en', [ALL, 'Saraswathi savings 100', 'no 75'])).sum('Saraswathi')).toBe(75);
  const m = await meeting('en', [ALL, 'Saraswathi savings 100', '100 rupees interest']);
  expect(m.sum('Saraswathi')).toBe(200); expect(m.sum('Lakshmi')).toBeNull();
});
