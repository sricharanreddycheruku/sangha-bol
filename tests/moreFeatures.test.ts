import { describe, expect, it } from 'vitest';
import { g, id, meeting } from './features.helpers';
import { groupDigest, seal } from '../src/chain';
import { goodGroup } from '../src/validate';
import { LANGS, pickText } from '../src/lang';
import { expectedFor, replay, type Entry, type Group } from '../src/ledger';
import { gradeOf, groupGrade } from '../src/features/grade';
import { defaultWatch, watchSpoken } from '../src/features/defaultWatch';
import { asClosed } from '../src/features/closeView';
import { qrPath, upiLink, validUpi } from '../src/features/upi';
import { reminders } from '../src/features/reminders';
import { cleanExtras, extrasOf } from '../src/features/GroupExtras';
import { privacyAnswer, privacyAsk, privateBalanceText } from '../src/features/privateBalance';
import { balanceOf } from '../src/features/summary';
import { consentLine, more } from '../src/features/moreStrings';
import { ui } from '../src/app/uiStrings';
import { loadCorpus, runEval, sliceOf, type Item } from '../src/features/corpusEval';
import { ABOUT_FACTS } from '../src/about';

const build = async (n: number, o: Parameters<typeof meeting>[3] = {}) => {
  const log: Entry[] = [];
  for (let i = 1; i <= n; i++) await meeting(log, 'mt' + i, `2026-0${i}-10`, i === n ? o : {});
  return log;
};
/** marks the saved turn of a member in a meeting as short on the instalment, as the Turn screen does */
const flagShort = (log: Entry[], mid: string, name: string) =>
  log.map((e) => (e.meetingId === mid && e.type === 'turn' && e.member === id(name) ? { ...e, values: { ...e.values, flags: ['instalment_short'] } } : e));

describe('group grade', () => {
  it('is null before any meeting is closed', async () => {
    expect(groupGrade(g, [])).toBeNull();
    expect(groupGrade(g, await build(1, { close: false }))).toBeNull();
  });
  it('is A with full attendance, all paid on time and full savings', async () => {
    const r = groupGrade(g, await build(3))!;
    expect(r).toMatchObject({ grade: 'A', meetings: 3, attendance: 100, savings: 100 });
    expect(r.repayment).toBe(100);
  });
  it('takes each factor from the books', async () => {
    // two of the 12 members absent in the last of 2 meetings: attendance 22/24
    const r = groupGrade(g, await build(2, { absent: ['Padma', 'Mary'] }))!;
    expect(r.attendance).toBe(Math.round((22 / 24) * 100));
    expect(r.savings).toBe(Math.round((22 / 24) * 100));
    // an instalment of 0 from Lakshmi and Padma drops repayment
    const miss = groupGrade(g, await build(2, { pay: { Lakshmi: 0, Padma: 0 } }))!;
    expect(miss.repayment!).toBeLessThan(100);
  });
  it('a member who joined later counts only from the meetings she was in', async () => {
    const log = await build(2);
    const later = { ...g, members: [...g.members, { id: 'm99', name: 'Sunitha', code: 'M99', openingSavings: 0, openingLoan: 0, instalment: 0 }] };
    expect(groupGrade(later, log)).toEqual(groupGrade(g, log));
  });
  it('the lowest factor sets the letter', () => {
    expect(gradeOf([100, 95, 90])).toBe('A');
    expect(gradeOf([100, 95, 89])).toBe('B');
    expect(gradeOf([100, 75, 90])).toBe('B');
    expect(gradeOf([100, 74, 90])).toBe('C');
  });
  it('a meeting seen through asClosed counts before the lock and the real lock gives the same numbers', async () => {
    const open = await build(2, { close: false });
    expect(groupGrade(g, open)!.meetings).toBe(1);
    const view = asClosed(g, open, 'mt2');
    expect(groupGrade(g, view)!.meetings).toBe(2);
    expect(open).toHaveLength(view.length - 1);
    const real = await build(2);
    expect(groupGrade(g, real)).toEqual(groupGrade(g, view));
  });
});

describe('early default warning', () => {
  it('flags no one on clean meetings or a single miss', async () => {
    expect(defaultWatch(g, await build(3))).toEqual([]);
    expect(defaultWatch(g, await build(3, { pay: { Lakshmi: 0 } }))).toEqual([]);
  });
  it('flags two missed instalments', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10', { pay: { Lakshmi: 0 } });
    await meeting(log, 'mt2', '2026-02-10', { pay: { Lakshmi: 0 } });
    expect(defaultWatch(g, log)).toEqual([{ memberId: id('Lakshmi'), name: 'Lakshmi', count: 2 }]);
  });
  it('counts a short instalment with a missed one, and absent months count as missed', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10', { absent: ['Padma'] });
    await meeting(log, 'mt2', '2026-02-10', { pay: { Padma: 10 } });
    const w = defaultWatch(g, flagShort(log, 'mt2', 'Padma'));
    expect(w).toEqual([{ memberId: id('Padma'), name: 'Padma', count: 2 }]);
  });
  it('counts only misses in a row up to the last meeting, so a member who caught up is not flagged', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10', { pay: { Lakshmi: 0 } });
    await meeting(log, 'mt2', '2026-02-10', { pay: { Lakshmi: 0 } });
    await meeting(log, 'mt3', '2026-03-10');
    expect(defaultWatch(g, log)).toEqual([]);
    await meeting(log, 'mt4', '2026-04-10', { pay: { Lakshmi: 0 } });
    expect(defaultWatch(g, log)).toEqual([]);
    await meeting(log, 'mt5', '2026-05-10', { pay: { Lakshmi: 0 } });
    expect(defaultWatch(g, log)).toEqual([{ memberId: id('Lakshmi'), name: 'Lakshmi', count: 2 }]);
  });
  it('ignores a meeting that is not closed yet, and a loan that is paid off', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10', { pay: { Lakshmi: 0 } });
    await meeting(log, 'mt2', '2026-02-10', { pay: { Lakshmi: 0 }, close: false });
    expect(defaultWatch(g, log)).toEqual([]);
    expect(defaultWatch(g, asClosed(g, log, 'mt2')).map((x) => x.name)).toEqual(['Lakshmi']);
  });
  it('is spoken in every language, with the names, and not at all when nobody is flagged', () => {
    expect(watchSpoken([])).toBeNull();
    const t = watchSpoken([{ memberId: 'x', name: 'Lakshmi', count: 2 }])!;
    for (const l of LANGS) expect(pickText(t, l)).toContain('Lakshmi (2)');
  });
});

describe('UPI pay link', () => {
  const grp = { name: 'Sri Lakshmi Sangham', upi: 'sangham@okbank' };
  it('builds the upi:// link with the amount', () => {
    expect(upiLink(grp, 150)).toBe('upi://pay?pa=sangham@okbank&pn=Sri%20Lakshmi%20Sangham&am=150&cu=INR');
  });
  it('gives nothing without a valid UPI ID or a positive whole amount', () => {
    expect(upiLink({ name: 'A' }, 100)).toBeNull();
    expect(upiLink({ name: 'A', upi: 'bad id@x' }, 100)).toBeNull();
    expect(upiLink({ name: 'A', upi: 'a@b' }, 100)).toBeNull();
    expect(upiLink(grp, 0)).toBeNull();
    expect(upiLink(grp, 12.5)).toBeNull();
    expect(validUpi('9876543210@ybl')).toBe(true);
  });
  it('rides on the reminder only when the group set a UPI ID', async () => {
    const log = await build(1, { absent: ['Padma'] });
    const plain = reminders(g, log, 'mt1', 'en');
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.every((r) => !r.text.includes('upi://'))).toBe(true);
    const withUpi = reminders({ ...g, upi: 'sangham@okbank' }, log, 'mt1', 'en');
    const r = withUpi.find((x) => x.memberId === id('Padma'))!;
    expect(r.text).toContain(`upi://pay?pa=sangham@okbank&pn=${encodeURIComponent(g.name)}&am=${r.amount}&cu=INR`);
    expect(decodeURIComponent(r.url)).toContain('upi://pay');
    expect(r.upi).toBe(`upi://pay?pa=sangham@okbank&pn=${encodeURIComponent(g.name)}&am=${r.amount}&cu=INR`);
    expect(plain.every((x) => x.upi === undefined)).toBe(true);
  });
  it('draws the pay link as a QR code with its three corner squares', () => {
    const { size, d } = qrPath(upiLink(grp, 150)!);
    expect(size).toBeGreaterThanOrEqual(25);
    expect((size - 17) % 4).toBe(0);
    const dark = new Set(d.match(/M\d+ \d+/g)!.map((m) => m.slice(1)));
    // each finder square: a dark 7x7 ring with a dark 3x3 centre and a light ring between
    for (const [x, y] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
      expect(dark.has(`${x} ${y}`) && dark.has(`${x + 6} ${y + 6}`) && dark.has(`${x + 3} ${y + 3}`)).toBe(true);
      expect(dark.has(`${x + 1} ${y + 1}`)).toBe(false);
    }
    expect(qrPath(upiLink(grp, 150)!).d).toBe(d);
  });
  it('is kept by the setup extras, dropped when invalid, and leaves the books fingerprint alone', async () => {
    expect(cleanExtras({ phones: {}, bankDue: null, upi: ' sangham@okbank ' }).upi).toBe('sangham@okbank');
    expect(cleanExtras({ phones: {}, bankDue: null, upi: 'nonsense' }).upi).toBeUndefined();
    expect(extrasOf({ upi: 'a1@okbank' }).upi).toBe('a1@okbank');
    expect(await groupDigest({ ...g, upi: 'sangham@okbank' })).toBe(await groupDigest(g));
    expect(goodGroup({ ...g, upi: 'sangham@okbank' })).toBe(true);
    expect(goodGroup({ ...g, upi: 5 })).toBe(false);
  });
});

describe('absent member reminder amount', () => {
  const absentGroup = (loan: number): Group => ({
    name: 'Sri Lakshmi Sangham', lang: 'en', savingsAmount: 100, rate: 0.01, absenceFine: 0,
    members: [{ id: 'm1', name: 'Padma', code: 'P1', openingSavings: 0, openingLoan: loan, instalment: loan ? 100 : 0 }],
    upi: 'sangham@okbank',
  });
  const absentLog = async (group: Group) => {
    const log: Entry[] = [];
    const add = async (entry: Omit<Entry, 'hash' | 'prevHash' | 'seq'>) => { log.push(await seal(log, entry)); };
    const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };
    await add({ ...base, id: 'start', time: 't1', meetingId: 'm1', type: 'start', member: null, values: { date: '2026-12-01' } });
    await add({ ...base, id: 'absent', time: 't2', meetingId: 'm1', type: 'attendance', member: 'm1', values: { status: 'absent' } });
    await add({ ...base, id: 'close', time: 't3', meetingId: 'm1', type: 'close', member: null, values: {} });
    return log;
  };

  it.each([{ loan: 1000, due: 210 }, { loan: 0, due: 100 }])('uses the ledger total for a $loan loan', async ({ loan, due }) => {
    const group = absentGroup(loan);
    const log = await absentLog(group);
    const member = replay(group, log).members.m1;
    const expected = expectedFor(group, member);
    const total = expected.savings + expected.instalment + expected.interest + expected.fine;
    const reminder = reminders(group, log, 'm1', 'en').find((x) => x.memberId === 'm1')!;
    expect(total).toBe(due);
    expect(reminder.amount).toBe(total);
    expect(reminder.text).toContain(String(total));
    expect(reminder.upi).toContain(`&am=${total}&`);
    expect(qrPath(reminder.upi!).d).toBe(qrPath(upiLink(group, total)!).d);
  });
});

describe('private balance', () => {
  it('asks before reading aloud, in every language', () => {
    const q = privacyAsk();
    for (const l of LANGS) expect(pickText(q, l).length).toBeGreaterThan(5);
    expect(q.en).toBe('This will be read aloud. OK?');
  });
  it('reads only her savings and loan left, from the books', async () => {
    const log = await build(2);
    const b = balanceOf(g, log, id('Lakshmi'))!;
    const t = privateBalanceText(g, log, id('Lakshmi'))!;
    for (const l of LANGS) {
      const s = pickText(t, l);
      expect(s).toContain('Lakshmi');
      expect(s).toContain(b.savings.toLocaleString('en-IN'));
      expect(s).not.toContain(String(b.nextDue));
    }
    expect(t.en).toMatch(/^Lakshmi: savings ₹[\d,]+\. Loan left ₹[\d,]+\.$/);
    expect(privateBalanceText(g, log, 'nobody')).toBeNull();
  });
  it('says no loan when nothing is owed', async () => {
    const log = await build(1);
    const none = g.members.find((m) => balanceOf(g, log, m.id)!.loanLeft === 0)!;
    expect(privateBalanceText(g, log, none.id)!.en).toContain('No loan.');
  });
  it('takes yes and no in the group languages and nothing else as an answer', () => {
    expect(privacyAnswer('yes')).toBe('yes');
    expect(privacyAnswer('అవును')).toBe('yes');
    expect(privacyAnswer('हाँ')).toBe('yes');
    expect(privacyAnswer('no')).toBe('no');
    expect(privacyAnswer('కాదు')).toBe('no');
    expect(privacyAnswer('hundred rupees')).toBeNull();
  });
});

describe('consent with the speech-tools line', () => {
  it('keeps the short consent and adds one sentence in all ten languages', () => {
    for (const l of LANGS) {
      const c = consentLine(l);
      expect(c).toContain(ui('consentShort', l).replace(/[.।]$/, ''));
      expect(c).toContain(more('disclosure', l));
      expect(more('disclosure', l)).not.toBe(more('disclosure', l === 'en' ? 'te' : 'en'));
    }
    expect(more('disclosure', 'en')).toBe('This app uses speech tools; every line is read back and saved only after you say yes.');
  });
});

describe('live check on About', () => {
  it('runs the slice and counts every phrase once', async () => {
    const sets = await loadCorpus();
    const slice = sliceOf(sets, ABOUT_FACTS.evalStep);
    const r = runEval(slice);
    expect(r.total).toBe(Object.values(slice).reduce((n, s) => n + s.length, 0));
    expect(r.total).toBe(Object.values(sets).reduce((n, s) => n + Math.ceil(s.length / ABOUT_FACTS.evalStep), 0));
    expect(r.understood + r.missed + r.wrong).toBe(r.total);
    expect(r.understood / r.total).toBeGreaterThanOrEqual(ABOUT_FACTS.corpusFloor / 100);
  });
  it('the full corpus through the same checks keeps the 95% gate and the slice is part of it', async () => {
    const sets = await loadCorpus();
    expect(Object.values(sets).reduce((n, s) => n + s.length, 0)).toBe(ABOUT_FACTS.corpus);
    const all = runEval(sets);
    expect(all.understood / all.total).toBeGreaterThanOrEqual(0.95);
  });
  it('tells a wrong value from nothing found', () => {
    const wrong: Item = { l: 'en', say: 'fifty', n: 60 };
    const none: Item = { l: 'en', say: 'banana', n: 60 };
    expect(runEval({ numbers: [wrong] })).toMatchObject({ wrong: 1, missed: 0 });
    expect(runEval({ numbers: [none] })).toMatchObject({ wrong: 0, missed: 1 });
  });
  it('is computed, not typed in: a different slice gives a different total', async () => {
    const sets = await loadCorpus();
    expect(runEval(sliceOf(sets, 2)).total).toBeGreaterThan(runEval(sliceOf(sets, 8)).total);
  });
});
