import { afterEach, describe, expect, it, vi } from 'vitest';
import { replay, toCSV, type Entry } from '../src/ledger';
import { seal } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { minutes } from '../src/reports/minutes';
import { checkNotes, templateNotes, tidyNotes } from '../src/features/aob';
import { resetSarvam } from '../src/sarvam';

const g = sampleGroup();
const [a] = g.members;
const members = g.members.map((m) => m.name);

describe('notes as said', () => {
  it('one line per sentence, at most five, trimmed and capitalised', () => {
    expect(templateNotes('next meeting on the 15th. ' + a.name + ' goes to the bank!  new member next time')).toEqual(['Next meeting on the 15th.', a.name + ' goes to the bank!', 'New member next time']);
    expect(templateNotes('a. b. c. d. e. f. g')).toHaveLength(5);
    expect(templateNotes('అవును। లక్ష్మి బ్యాంకుకి')).toEqual(['అవును।', 'లక్ష్మి బ్యాంకుకి']);
    expect(templateNotes('  ')).toEqual([]);
    expect(templateNotes('x'.repeat(400))[0].length).toBeLessThanOrEqual(160);
  });
});

describe('checking tidied lines', () => {
  const heard = `next meeting on 15th, ${a.name} goes to the bank with 500 rupees`;
  it('keeps lines that only reuse what was said', () => {
    expect(checkNotes(['Next meeting on 15th', `${a.name} takes ₹500 to the bank`], heard, members)).toEqual(['Next meeting on 15th', `${a.name} takes ₹500 to the bank`]);
  });
  it('refuses an amount that was not said', () => {
    expect(checkNotes([`${a.name} takes ₹5000 to the bank`], heard, members)).toBeNull();
  });
  it('refuses a member who was not named', () => {
    expect(checkNotes([`${g.members[1].name} goes to the bank`], heard, members)).toBeNull();
  });
  it('refuses a bad shape', () => {
    for (const x of [null, 'line', [], [1], [''], ['a\nb'], Array(6).fill('ok'), ['x'.repeat(161)]]) expect(checkNotes(x, heard, members)).toBeNull();
  });
});

describe('tidyNotes', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetSarvam(); });
  const caps = (parse: string | null) => new Response(JSON.stringify({ sarvam: false, voices: [], parse }), { status: 200 });
  it('uses the server lines when they pass the check', async () => {
    const f = vi.fn(async (url: string) => (url.includes('caps') ? caps('gemini') : new Response(JSON.stringify({ lines: ['Next meeting on 15th'] }), { status: 200 })));
    vi.stubGlobal('fetch', f);
    const { loadCaps } = await import('../src/sarvam');
    await loadCaps();
    expect(await tidyNotes('um next meeting on 15th', 'en', members)).toEqual({ lines: ['Next meeting on 15th'], via: 'gemini' });
  });
  it('falls back to the notes as said when the server invents an amount, fails, or there is no key', async () => {
    const { loadCaps } = await import('../src/sarvam');
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('caps') ? caps('gemini') : new Response(JSON.stringify({ lines: ['Pay 900'] }), { status: 200 }))));
    await loadCaps();
    expect(await tidyNotes('next meeting on 15th', 'en', members)).toEqual({ lines: ['Next meeting on 15th'], via: 'template' });
    resetSarvam();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('caps') ? caps('gemini') : new Response('{}', { status: 502 }))));
    await loadCaps();
    expect((await tidyNotes('next meeting', 'en', members)).via).toBe('template');
    resetSarvam();
    const f = vi.fn(async () => caps(null));
    vi.stubGlobal('fetch', f);
    await loadCaps();
    expect((await tidyNotes('next meeting', 'en', members)).via).toBe('template');
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('notes in the books', () => {
  async function closed(notes?: unknown) {
    const log: Entry[] = [];
    const add = async (x: Pick<Entry, 'type' | 'member' | 'values'>) => {
      log.push(await seal(log, { alternatives: [], chosenText: '', mode: 'voice', corrects: null, ...x, meetingId: 'M1', id: 'e' + log.length, time: '2026-11-14T10:00:00Z' }));
    };
    await add({ type: 'start', member: null, values: { date: '2026-11-14' } });
    await add({ type: 'attendance', member: a.id, values: { status: 'present' } });
    await add({ type: 'turn', member: a.id, values: { savings: 100, principal: 0, interest: 0, fine: 0 } });
    await add({ type: 'close', member: null, values: notes === undefined ? {} : { notes } });
    return log;
  }
  it('replay keeps the notes; minutes and CSV show them; money is the same', async () => {
    const plain = replay(g, await closed());
    const s = replay(g, await closed(['Next meeting on 15th', '', 7]));
    const M = s.meetings[0];
    expect(M.notes).toEqual(['Next meeting on 15th']);
    expect(M.totals).toEqual(plain.meetings[0].totals);
    expect(minutes(g, M, 'en')).toContain('Other business: Next meeting on 15th');
    expect(minutes(g, M, 'te')).toContain('ఇతర విషయాలు: Next meeting on 15th');
    expect(minutes(g, plain.meetings[0], 'en')).not.toContain('Other business');
    const csv = toCSV(g, M, true);
    expect(csv).toContain('other business');
    expect(csv).toContain('Next meeting on 15th');
  });
});
