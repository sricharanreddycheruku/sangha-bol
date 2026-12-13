// Short and half-heard lines a room really says. Each must move the meeting on, and none may save a wrong amount.
import { describe, expect, test } from 'vitest';
import { seal } from '../src/chain';
import type { Entry } from '../src/ledger';
import { createLiveRun } from '../src/live/run';
import { sampleGroup } from '../src/sample';
import { nextStepFor } from '../src/screens/Live';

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
  const { state } = run.view();
  const id = (name: string) => group.members.find(m => m.name === name)!.id;
  const sum = (name: string) => { const v = state.meeting.turns[id(name)]?.values; return v ? Number(v.savings) + Number(v.principal) + Number(v.interest) + Number(v.fine) : null; };
  return { state, sum, id, here: Object.values(state.meeting.attendance).filter(a => a === 'present').length, turns: Object.keys(state.meeting.turns).length,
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
describe('the next step is always on the screen', () => {
  const step = async (lang: 'en' | 'te' | 'hi', lines: string[]) => nextStepFor((await meeting(lang, lines)).state, lang);
  test('roll call first, then each woman who still owes, then the close', async () => {
    expect((await step('en', []))?.text).toBe('everyone is present');
    expect(await step('en', [ALL])).toMatchObject({ text: 'Saraswathi paid in full' });
    expect(await step('en', [ALL, 'Saraswathi savings 100'])).toEqual({ label: 'Next: Lakshmi ✓ ₹1,170', text: 'Lakshmi paid in full' });
    expect((await step('en', [ALL, 'everyone paid 100']))?.text).toBe('close the meeting');
    expect(await step('en', [ALL, 'close the meeting'])).toBeNull();
  });
  test('an absent woman is passed over, and a payment taken back comes up again', async () => {
    expect((await step('en', ['everyone is present except Lakshmi', 'Saraswathi savings 100']))?.text).toBe('Padma paid in full');
    expect((await step('en', [ALL, 'Saraswathi savings 100', 'undo', 'next', 'Lakshmi paid in full']))?.text).toBe('Saraswathi paid in full');
  });
  test.each(['en', 'te', 'hi'] as const)('pressing it all the way ends the meeting: %s', async (lang) => {
    const lines: string[] = [];
    for (let i = 0; i < 16; i++) { const s = await step(lang, lines); if (!s) break; lines.push(s.text); }
    expect(lines).toHaveLength(14); expect(lines.at(-1)).toBe('close the meeting');
    expect((await meeting(lang, [...lines, 'yes'])).closed).toBe(true);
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
