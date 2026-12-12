import { describe, expect, it } from 'vitest';
import { seal } from '../src/chain';
import { replay, type Entry } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { createLiveRun } from '../src/live/run';
import type { Heard, Understand } from '../src/live/types';
import type { Texts } from '../src/lang';
import type { Ctx } from '../src/app/ctx';

const heard = (id: number, words: string): Heard => ({ id, alts: [words], from: id * 100, to: id * 100 + 50, via: 'server' });

async function openLog(): Promise<Entry[]> {
  return [await seal([], {
    id: 'start-1', time: '2026-12-12T10:00:00.000Z', meetingId: 'meeting-1', type: 'start', member: null,
    values: { date: '2026-12-12' }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
  })];
}

async function until(test: () => boolean) {
  for (let i = 0; i < 500; i++) {
    if (test()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('live runner did not settle');
}

const line = (en: string): Texts => ({ te: en, hi: en, en, bn: en, mr: en, ta: en, kn: en, od: en, ml: en, gu: en });
const values = (savings = 0) => ({ savings, principal: 0, interest: 0, fine: 0 });

describe('live runner', () => {
  it('handles sentences in order and understands each against the books after the prior save', async () => {
    const group = sampleGroup();
    let log = await openLog();
    const seenLogLengths: number[] = [];
    const understand: Understand = (h, state) => {
      seenLogLengths.push(state.log.length);
      const member = h.id === 1 ? 'm1' : 'm2';
      return { acts: [{ do: 'mark', present: [member], absent: [] }], ask: null, current: member, say: null, ignored: false };
    };
    const append: Ctx['append'] = async (body) => {
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const runner = createLiveRun({
      getCtx: () => ({ group, log, lang: 'en', append }),
      onChange: () => {}, speak: () => {}, understand,
    });

    runner.enqueue(heard(1, 'Saraswathi is here'));
    runner.enqueue(heard(2, 'Lakshmi is here'));
    await until(() => log.length === 3 && seenLogLengths.length === 2);

    expect(seenLogLengths).toEqual([1, 2]);
    expect(log.slice(1).map((entry) => entry.member)).toEqual(['m1', 'm2']);
    expect(log.slice(1).every((entry) => entry.values.status === 'present')).toBe(true);
  });

  it('holds each entry once when the screen refreshes while it is being saved', async () => {
    const group = sampleGroup();
    let log = await openLog();
    let refresh = () => {};
    const append: Ctx['append'] = async (body) => {
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      refresh();
      return entry;
    };
    const understand: Understand = () => ({ acts: [{ do: 'pay', member: 'm2', values: { savings: 100, principal: 1000, interest: 70, fine: 0 }, corrects: null }], ask: null, current: 'm2', say: null, ignored: false });
    const runner = createLiveRun({ getCtx: () => ({ group, log, lang: 'en', append }), onChange: () => {}, speak: () => {}, understand });
    refresh = () => runner.refresh();
    runner.enqueue(heard(1, 'Lakshmi paid'));
    await until(() => runner.view().reason === 'saved');
    expect(runner.view().state.log.map((e) => e.id)).toEqual(log.map((e) => e.id));
    expect(runner.view().state.members.m2.loanOutstanding).toBe(6000);
  });

  it('retries the failed bulk mark once without duplicating the mark already saved', async () => {
    const group = sampleGroup();
    let log = await openLog();
    let appendCount = 0;
    let understoodCount = 0;
    const append: Ctx['append'] = async (body) => {
      appendCount++;
      if (appendCount === 2) throw new Error('write failed');
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const understand: Understand = () => {
      understoodCount++;
      return { acts: [{ do: 'mark', present: ['m1', 'm2'], absent: [], event: 'late' }], ask: null, current: 'm1', say: null, ignored: false };
    };
    const runner = createLiveRun({
      getCtx: () => ({ group, log, lang: 'en', append }),
      onChange: () => {}, speak: () => {}, understand,
    });

    runner.enqueue(heard(1, 'Saraswathi and Lakshmi came late'));
    await until(() => !runner.view().thinking && runner.view().reason === 'saved' && log.length === 3);

    expect(understoodCount).toBe(1);
    expect(appendCount).toBe(3);
    expect(log.filter((entry) => entry.type === 'attendance' && entry.member === 'm1')).toHaveLength(1);
    expect(log.filter((entry) => entry.type === 'attendance' && entry.member === 'm2')).toHaveLength(1);
  });

  it('reports a second failure once, drops the rest of that sentence, and continues', async () => {
    const group = sampleGroup();
    let log = await openLog();
    let m2Failures = 0;
    let interpreted = 0;
    const spoken: Texts[] = [];
    const append: Ctx['append'] = async (body) => {
      if (body.member === 'm2' && m2Failures < 2) { m2Failures++; throw new Error('write failed'); }
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const understand: Understand = () => {
      interpreted++;
      return interpreted === 1
        ? { acts: [{ do: 'mark', present: ['m1', 'm2', 'm3'], absent: [] }], ask: null, current: 'm1', say: null, ignored: false }
        : { acts: [{ do: 'mark', present: ['m3'], absent: [] }], ask: null, current: 'm3', say: null, ignored: false };
    };
    const runner = createLiveRun({ getCtx: () => ({ group, log, lang: 'en', append }), onChange: () => {}, speak: (text) => spoken.push(text), understand });

    runner.enqueue(heard(1, 'mark three members'));
    await until(() => runner.view().failed && runner.view().reason === 'save failed');
    runner.enqueue(heard(2, 'mark the next member'));
    await until(() => runner.view().reason === 'saved' && log.some((entry) => entry.member === 'm3'));

    expect(m2Failures).toBe(2);
    expect(interpreted).toBe(2);
    expect(log.filter((entry) => entry.type === 'attendance' && entry.member === 'm1')).toHaveLength(1);
    expect(log.filter((entry) => entry.type === 'attendance' && entry.member === 'm2')).toHaveLength(0);
    expect(log.filter((entry) => entry.type === 'attendance' && entry.member === 'm3')).toHaveLength(1);
    expect(spoken.filter((text) => text.en === 'Not saved. Say it again.')).toHaveLength(1);
  });

  it('shows that chatter was not written down, without speaking', async () => {
    const group = sampleGroup();
    let log = await openLog();
    const spoken: Texts[] = [];
    const append: Ctx['append'] = async (body) => {
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const understand: Understand = (h) => h.id === 1
      ? { acts: [{ do: 'mark', present: ['m1'], absent: [] }], ask: null, current: 'm1', say: line('Saraswathi is present'), ignored: false }
      : { acts: [], ask: null, current: 'm1', say: line('No book entry'), ignored: true };
    const runner = createLiveRun({
      getCtx: () => ({ group, log, lang: 'en', append }),
      onChange: () => {}, speak: (text) => spoken.push(text), understand,
    });

    runner.enqueue(heard(1, 'Saraswathi is here'));
    await until(() => runner.view().reason === 'saved' && log.length === 2);
    const answer = runner.view().say;
    runner.enqueue(heard(2, 'How was the bus?'));
    await until(() => runner.view().reason === 'ignored' && runner.view().heardId === 2);

    expect(runner.view().say?.en).toBe('No book entry');
    expect(spoken).toEqual([answer]);
  });

  it('summarizes all saved acts in a sentence', async () => {
    const group = sampleGroup();
    let log = await openLog();
    const spoken: Texts[] = [];
    const append: Ctx['append'] = async (body) => {
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const act = [
      { do: 'mark' as const, present: group.members.slice(0, 10).map((m) => m.id), absent: group.members.slice(10).map((m) => m.id) },
      { do: 'pay' as const, member: 'm2', values: values(100), corrects: null },
      { do: 'pay' as const, member: 'm9', values: values(200), corrects: null },
      { do: 'loan' as const, member: 'm1', amount: 500, months: 5, purpose: 'business' },
    ];
    const understand: Understand = () => ({ acts: act, ask: null, current: 'm1', say: null, ignored: false });
    const runner = createLiveRun({ getCtx: () => ({ group, log, lang: 'en', append }), onChange: () => {}, speak: (text) => spoken.push(text), understand });

    runner.enqueue(heard(1, 'one sentence with several things'));
    await until(() => runner.view().reason === 'saved' && log.length === 16);

    expect(runner.view().say?.en).toContain('2 paid: ₹300');
    expect(runner.view().say?.en).toContain('10 present');
    expect(runner.view().say?.en).toContain('Fathima');
    expect(runner.view().say?.en).toContain('Bhavani');
    expect(runner.view().say?.en).toContain('Loan for Saraswathi: ₹500');
    expect(spoken.at(-1)).toEqual(runner.view().say);
  });

  it('uses the totals saved in the close entry', async () => {
    const group = sampleGroup();
    let log = await openLog();
    const append: Ctx['append'] = async (body) => {
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const understand: Understand = () => ({
      acts: [
        { do: 'pay', member: 'm1', values: values(100), corrects: null },
        { do: 'close' },
      ], ask: null, current: 'm1', say: null, ignored: false,
    });
    const runner = createLiveRun({ getCtx: () => ({ group, log, lang: 'en', append }), onChange: () => {}, speak: () => {}, understand });

    runner.enqueue(heard(1, 'save and close'));
    await until(() => !!runner.view().closed);

    const closeEntry = log[log.length - 1];
    expect(runner.view().closed?.entry).toEqual(closeEntry);
    expect(runner.view().closed?.meetingId).toBe(closeEntry.meetingId);
    expect(runner.view().closed?.totals).toEqual(closeEntry.values.totals);
    expect(runner.view().closed?.totals.savings).toBe(100);
  });

  it('restores the close card when returning to Live after a legacy close', async () => {
    const group = sampleGroup();
    const start = await openLog();
    const totals = replay(group, start).meetings[0].totals;
    const closeEntry = await seal(start, {
      id: 'legacy-close', time: '2026-12-12T10:05:00.000Z', meetingId: 'meeting-1', type: 'close', member: null,
      values: { totals }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
    });
    let log = [...start, closeEntry];
    const runner = createLiveRun({
      getCtx: () => ({ group, log, lang: 'en', append: async () => { throw new Error('unused'); } }),
      onChange: () => {}, speak: () => {},
    });

    expect(runner.view().closed).toMatchObject({ meetingId: 'meeting-1', totals, entry: closeEntry });
  });

  it('stops the mic and releases close handling after the closing line ends', async () => {
    const group = sampleGroup();
    let log = await openLog();
    let finishSpeech: (() => void) | undefined;
    let ended = 0;
    const append: Ctx['append'] = async (body) => {
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const understand: Understand = () => ({ acts: [{ do: 'close' }], ask: null, current: null, say: null, ignored: false });
    const runner = createLiveRun({
      getCtx: () => ({ group, log, lang: 'en', append }), onChange: () => {},
      speak: (_text, onEnd) => { finishSpeech = onEnd; }, onCloseSpoken: () => { ended++; }, understand,
    });

    runner.enqueue(heard(1, 'close meeting'));
    await until(() => !!runner.view().closed);
    expect(ended).toBe(0);
    finishSpeech?.();
    expect(ended).toBe(1);
  });

  it('does not call an empty or no-op act list saved', async () => {
    const group = sampleGroup();
    let log = await openLog();
    const spoken: Texts[] = [];
    const append: Ctx['append'] = async (body) => {
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const understand: Understand = (h) => h.id === 1
      ? { acts: [{ do: 'loan', member: 'm1', amount: 0, months: 0, purpose: 'business' }], ask: null, current: 'm1', say: line('Saved'), ignored: false }
      : { acts: [], ask: null, current: 'm1', say: line('Saved'), ignored: false };
    const runner = createLiveRun({ getCtx: () => ({ group, log, lang: 'en', append }), onChange: () => {}, speak: (text) => spoken.push(text), understand });

    runner.enqueue(heard(1, 'no-op'));
    await until(() => runner.view().reason === 'no action');

    expect(log).toHaveLength(1);
    expect(runner.view().say?.en).not.toBe('Saved');
    expect(spoken.some((text) => text.en === 'Saved')).toBe(false);

    runner.enqueue(heard(2, 'empty action list'));
    await until(() => runner.view().heardId === 2 && runner.view().reason === 'no action');
    expect(log).toHaveLength(1);
    expect(runner.view().say).toBeNull();
    expect(spoken.some((text) => text.en === 'Saved')).toBe(false);
  });

  it('keeps the runner log when refresh receives an older outer log', async () => {
    const group = sampleGroup();
    const outer = await openLog();
    let log = outer;
    const append: Ctx['append'] = async (body) => {
      const entry = await seal(log, { ...body, id: `entry-${log.length}`, time: `time-${log.length}` });
      log = [...log, entry];
      return entry;
    };
    const understand: Understand = () => ({ acts: [{ do: 'mark', present: ['m1'], absent: [] }], ask: null, current: 'm1', say: null, ignored: false });
    const runner = createLiveRun({ getCtx: () => ({ group, log: outer, lang: 'en', append }), onChange: () => {}, speak: () => {}, understand });

    runner.enqueue(heard(1, 'Saraswathi is here'));
    await until(() => log.length === 2);
    runner.refresh();

    expect(runner.view().state.log).toHaveLength(2);
    expect(runner.view().state.log[1].member).toBe('m1');
  });
});
