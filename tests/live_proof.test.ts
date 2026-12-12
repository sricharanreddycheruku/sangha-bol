import { describe, expect, it } from 'vitest';
import { seal } from '../src/chain';
import { STEPS, dueLine, tamperCopy, writtenBy } from '../src/live/ProofPanel';
import type { Entry } from '../src/ledger';
import { LANGS } from '../src/lang';

const body = (id: string, type: Entry['type'], values: Entry['values'], chosenText = 'x') => ({ id, meetingId: 'M1', time: 't', type, member: type === 'turn' ? 'm3' : null, values, alternatives: [], chosenText, mode: 'voice' as const, corrects: null });
const book = async () => {
  const log: Entry[] = [];
  log.push(await seal(log, body('a', 'start', {})));
  log.push(await seal(log, body('b', 'turn', { savings: 80, principal: 0, interest: 0, fine: 0, expected: { savings: 100, instalment: 500, interest: 0, fine: 0 } }, 'Padma savings 80')));
  log.push(await seal(log, body('c', 'turn', { savings: 70, principal: 0, interest: 0, fine: 0 }, 'Padma savings 80')));
  return log;
};

describe('steps behind the last answer', () => {
  it('finds the entries the sentence wrote', async () => {
    const log = await book();
    expect(writtenBy(log, 'Padma savings 80').map((e) => e.id)).toEqual(['b', 'c']);
    expect(writtenBy(log, 'something else')).toEqual([]);
  });
  it('shows paid against due, also for a missed instalment', async () => {
    const line = dueLine((await book())[1], 'en');
    expect(line).toMatch(/₹80 \(due ₹100\)/);
    expect(line).toMatch(/₹0 \(due ₹500\)/);
  });
  it('catches a changed number in the copy and leaves the book alone', async () => {
    const log = await book();
    const before = JSON.stringify(log);
    expect(await tamperCopy(log)).toEqual({ ok: true, entry: 3, was: 70, now: 570, count: 3 });
    expect(JSON.stringify(log)).toBe(before);
  });
  it('says so when the real book is already broken', async () => {
    const log = await book();
    log[1] = { ...log[1], values: { ...log[1].values, savings: 580 } };
    expect(await tamperCopy(log)).toMatchObject({ ok: false, entry: 2 });
  });
  it('has every line in every language, with the same blanks', () => {
    const blanks = (s: string) => (s.match(/\{\w\}/g) ?? []).sort().join();
    for (const l of LANGS) for (const [k, v] of Object.entries(STEPS.en)) expect(blanks(STEPS[l][k as keyof typeof STEPS.en]), `${l} ${k}`).toBe(blanks(v));
  });
});
