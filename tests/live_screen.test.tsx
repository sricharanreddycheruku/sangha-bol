import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { seal } from '../src/chain';
import { replay } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import Live from '../src/screens/Live';
import { liveAskLine, liveChoicesFor, paidLabel, setMicLevel, syncLiveLanguage, typeLiveChoice } from '../src/screens/Live';
import { understand } from '../src/live/understand';
import { liveMicReturnAction } from '../src/live/return';
import type { Ctx } from '../src/app/ctx';
import type { Ear } from '../src/live/types';
import type { Heard, LiveState } from '../src/live/types';
import { t } from '../src/i18n';
import type { Entry } from '../src/ledger';

describe('live meeting screen', () => {
  it('starts with one question, one member, and Back and Next', async () => {
    const group = sampleGroup();
    const log = [await seal([], {
      id: 'start-1', time: '2026-12-12T10:00:00.000Z', meetingId: 'meeting-1', type: 'start', member: null,
      values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
    })];
    const books = replay(group, log);
    const meeting = books.meetings[0];
    const ear: Ear = {
      start: async () => 'listening', stop: () => {}, setLang: () => {}, state: () => 'off', speaking: () => {}, type: () => {},
    };
    const ctx = {
      group, log, lang: 'en', mode: 'voice', meeting, members: books.members, session: null,
      setSession: () => {}, speakT: () => {}, append: async () => { throw new Error('not used by server render'); },
    } as unknown as Ctx;
    const priorLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
    Object.defineProperty(globalThis, 'location', { configurable: true, value: { search: '' } });
    let html = '';
    try {
      html = renderToStaticMarkup(<Live ctx={ctx} getEar={() => ear} earState="off" subscribeLevel={() => () => {}} interim="" speak={() => {}} onCloseSpoken={() => {}} bindRunner={() => {}}
        onRecords={() => {}} />);
    } finally {
      if (priorLocation) Object.defineProperty(globalThis, 'location', priorLocation);
      else delete (globalThis as { location?: Location }).location;
    }

    expect(html).toContain(group.name);
    expect(html).not.toContain('demo');
    expect(html).not.toContain('Say:');
    expect(html).toContain('Who is here today?');
    expect(html).not.toContain('#old-steps');
    expect(html).toContain(`<h2>${group.members[0].name}</h2>`);
    expect(html).toContain('class="live-member-list"');
    expect(html).toContain('1 / 12');
    expect(html).toMatch(/disabled="">‹ Back</);
    expect(html).toContain('Next ›');
    expect(html.match(/aria-label="Listen"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Home"');
    expect(html).toContain('aria-label="Keyboard"');
    expect(html).not.toContain('Sample group, not real data');
    expect(html).not.toContain('tips');
  });

  it('uses readable amount questions and field buttons that the real interpreter accepts in te, hi, and en', async () => {
    const group = sampleGroup();
    const log = [await seal([], {
      id: 'start-1', time: '2026-12-12T10:00:00.000Z', meetingId: 'meeting-1', type: 'start', member: null,
      values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
    })];
    const books = replay(group, log);
    const ask = { kind: 'amount' as const, member: 'm2', values: { savings: 0, principal: 0, interest: 0, fine: 0 }, why: ['pick:100'] };
    const ear: Ear = { start: async () => 'listening', stop: () => {}, setLang: () => {}, state: () => 'off', speaking: () => {}, type: () => {} };

    for (const lang of ['te', 'hi', 'en'] as const) {
      const state: LiveState = { group, members: books.members, meeting: books.meetings[0], log, lang, current: 'm2', ask, last: null };
      const line = liveAskLine(ask, lang);
      expect(line).not.toMatch(/pick:|unsure|overpay|undone/);
      const choices = liveChoicesFor(ask, lang);
      expect(choices.map((choice) => choice.label)).toEqual(['savings', 'instalment', 'fine'].map((key) => t(key as 'savings' | 'instalment' | 'fine', lang)));
      for (const [index, choice] of choices.entries()) {
        let typed = '';
        typeLiveChoice({ ...ear, type: (text: string) => { typed = text; } }, choice);
        expect(typed).toBe(choice.text);
        const heard: Heard = { id: index + 1, alts: [typed], from: 0, to: 1, via: 'typed' };
        const result = understand(heard, state);
        expect(result.acts.some((act) => act.do === 'pay' && act.values[['savings', 'principal', 'fine'][index] as 'savings' | 'principal' | 'fine'] === 100), `${lang}: ${choice.text} ${JSON.stringify(result)}`).toBe(true);
      }
    }
  });

  it('offers yes and no for doubtful amounts and no buttons for an undone turn', () => {
    const doubtful = { kind: 'amount' as const, member: 'm1', values: { savings: 100, principal: 0, interest: 0, fine: 0 }, why: ['savings', 'unsure'] };
    const undone = { ...doubtful, why: ['undone'] };

    expect(liveChoicesFor(doubtful, 'en').map((choice) => choice.label)).toEqual([t('yes', 'en'), t('no', 'en')]);
    expect(liveChoicesFor(undone, 'en')).toEqual([]);
    expect(liveAskLine(doubtful, 'en')).not.toMatch(/savings|unsure/);
  });

  it('asks who in a which question and offers every candidate name', () => {
    const ask = { kind: 'which' as const, names: ['A', 'B', 'C', 'D'], heard: 'paid 100' };

    expect(liveAskLine(ask, 'en')).not.toContain('paid 100');
    expect(liveChoicesFor(ask, 'en').map((choice) => choice.label)).toEqual(ask.names);
  });

  it('shows no unpaid amount before a turn and localizes attendance labels', async () => {
    const group = sampleGroup();
    const log = [await seal([], {
      id: 'start-1', time: '2026-12-12T10:00:00.000Z', meetingId: 'meeting-1', type: 'start', member: null,
      values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
    })];
    const books = replay(group, log);
    const ctx = {
      group, log, lang: 'en', mode: 'voice', meeting: books.meetings[0], members: books.members, session: null,
      setSession: () => {}, speakT: () => {}, append: async () => { throw new Error('not used by server render'); },
    } as unknown as Ctx;
    const priorLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
    Object.defineProperty(globalThis, 'location', { configurable: true, value: { search: '' } });
    let html = '';
    try {
      html = renderToStaticMarkup(<Live ctx={ctx} getEar={() => ({ start: async () => 'listening', stop: () => {}, setLang: () => {}, state: () => 'off', speaking: () => {}, type: () => {} })} earState="off" subscribeLevel={() => () => {}} interim="" speak={() => {}} onCloseSpoken={() => {}} bindRunner={() => {}}
        onRecords={() => {}} />);
    } finally {
      if (priorLocation) Object.defineProperty(globalThis, 'location', priorLocation);
      else delete (globalThis as { location?: Location }).location;
    }
    expect(html).not.toContain('₹0');
    expect(html).toContain('Unmarked');
    expect(paidLabel(undefined)).toBe('');
    const saved = { values: { savings: 100, principal: 0, interest: 0, fine: 0 } } as unknown as Entry;
    expect(paidLabel(saved)).toBe('₹100');
  });

  it('updates the mic circle directly and refreshes the runner when language changes', () => {
    const setProperty = vi.fn();
    setMicLevel({ style: { setProperty } }, 0.5);
    expect(setProperty).toHaveBeenCalledWith('--mic-scale', '1.07');
    const ear = { setLang: vi.fn() } as unknown as Ear;
    const runner = { refresh: vi.fn() };
    syncLiveLanguage(ear, runner, 'hi');
    expect(ear.setLang).toHaveBeenCalledWith('hi');
    expect(runner.refresh).toHaveBeenCalledOnce();
  });

  it('keeps an already reopened mic running when returning to Live', () => {
    expect(liveMicReturnAction(false, false)).toBe('stop');
    expect(liveMicReturnAction(true, false)).toBe('start');
    expect(liveMicReturnAction(true, true)).toBe('keep');
  });
});
