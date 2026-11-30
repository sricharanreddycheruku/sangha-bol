import { describe, expect, it, vi } from 'vitest';
import { g, id, meeting } from './features.helpers';
import { replay, type Entry } from '../src/ledger';
import { bankReadiness, panchaHtml, panchaSpoken } from '../src/features/bankReady';
import { balanceOf, monthSpoken, monthSummary, myBalance, nextDue, overdueAtStart, overdueSpoken } from '../src/features/summary';
import { bankReminder, loadWarning, monthlyLoad, parseOtherLoans } from '../src/features/loanGuards';
import { reminders, waNumber } from '../src/features/reminders';
import { receiptSpeech, shareReceipt } from '../src/features/voiceReceipt';
import { MAX_ROUNDS, numbersSaid, teachHear, teachStart } from '../src/features/teachBack';
import { disputedEntry, loanVoteCarried, needsReask, votesNeeded } from '../src/features/reask';
import { pickMember, sharedFirstNames } from '../src/features/surnames';
import { wilson } from '../src/features/wilson';
import { fs, say } from '../src/features/strings';
import { verifyChain } from '../src/chain';

const build = async (n: number, o: Parameters<typeof meeting>[3] = {}) => {
  const log: Entry[] = [];
  for (let i = 1; i <= n; i++) await meeting(log, 'mt' + i, `2026-0${i}-10`, i === n ? o : { counted: 'cash' });
  return log;
};

describe('E2 bank readiness', () => {
  it('passes all five on three clean monthly meetings', async () => {
    const log = await build(3);
    const r = bankReadiness(g, log, true, new Date('2026-03-20'));
    expect(r.checks.map((c) => [c.id, c.pass])).toEqual([['meetings', true], ['savings', true], ['lending', true], ['repayment', true], ['books', true]]);
    expect(r.passed).toBe(5);
    expect(r.checks[0].evidence).toEqual({ closed: 3, longestGapDays: 31, daysSinceLast: 10 });
    expect(r.checks[1].evidence).toMatchObject({ paidFull: 36, presentTurns: 36, pct: 100 });
  });
  it('fails meetings when the last close is old or there are too few', async () => {
    const log = await build(3);
    expect(bankReadiness(g, log, true, new Date('2026-06-01')).checks[0].pass).toBe(false);
    expect(bankReadiness(g, await build(2), true, new Date('2026-02-20')).checks[0].pass).toBe(false);
  });
  it('fails savings, repayment and books with the numbers that explain it', async () => {
    const log = await build(3, { saveLess: { Lakshmi: 50, Padma: 0, Mary: 0, Rani: 0 }, pay: { Lakshmi: 0, Padma: 0, Ramanamma: 0 } });
    const r = bankReadiness(g, log, false, new Date('2026-03-20'));
    const by = Object.fromEntries(r.checks.map((c) => [c.id, c]));
    expect(by.savings.evidence.pct).toBeLessThan(100);
    expect(by.repayment.pass).toBe(false);
    expect(by.repayment.evidence.got).toBeLessThan(by.repayment.evidence.due as number);
    expect(by.books.pass).toBe(false);
  });
  it('fails books while a meeting is still open', async () => {
    const r = bankReadiness(g, await build(3, { close: false }), true, new Date('2026-03-20'));
    expect(r.checks[4].evidence).toMatchObject({ openMeetings: 1 });
    expect(r.checks[4].pass).toBe(false);
  });
  it('with no meetings nothing passes but lending (opening loans)', () => {
    const r = bankReadiness(g, [], true);
    expect(r.checks.filter((c) => c.pass).map((c) => c.id)).toEqual(['lending']);
  });
  it('speaks and prints in three languages, never says eligible', async () => {
    const r = bankReadiness(g, await build(3, { pay: { Lakshmi: 0, Padma: 0, Ramanamma: 0 } }), true, new Date('2026-03-20'));
    for (const l of ['te', 'hi', 'en']) {
      const s = panchaSpoken(r, l);
      expect(s).toContain(say(fs.pNote, l));
      expect(s.toLowerCase()).not.toContain('eligible');
      expect(panchaHtml(g, r, l, '2026-03-20')).toContain('<table>');
    }
    expect(panchaSpoken(r, 'en')).toMatch(/^4 of 5 checks pass\. To improve: Timely repayment\./);
  });
});

describe('E5 / E8 / E18 / E19', () => {
  it('summarises the month and says whether cash matches', async () => {
    const log = await build(1, { absent: ['Rani', 'Mary'], loan: ['Saraswathi', 2000, 5], counted: 'cash' });
    const s = monthSummary(g, log, 'mt1')!;
    expect(s).toMatchObject({ present: 10, members: 12, loans: 1, loanTotal: 2000, cash: 'match' });
    expect(s.saved).toBe(1000);
    expect(monthSpoken(s).en).toBe('10 of 12 present, ₹1,000 saved, 1 loan. Cash matches the book.');
    expect(monthSpoken(s).te).toContain('10');
    const off = monthSummary(g, await build(1, { counted: 1 }), 'mt1')!;
    expect(off.cash).toBe('off');
    expect(monthSummary(g, await build(1), 'mt1')!.cash).toBe('uncounted');
    expect(monthSummary(g, await build(1, { close: false }), 'mt1')!.cash).toBe('uncounted');
    expect(monthSummary(g, [], 'x')).toBeNull();
  });
  it('next due is savings + instalment + interest on what is left', async () => {
    const log = await build(1);
    const d = nextDue(g, log).find((x) => x.name === 'Lakshmi')!;
    // opening 7000, 1000 paid -> 6000 left, interest 1%
    expect(d).toMatchObject({ savings: 100, instalment: 1000, interest: 60, total: 1160 });
    expect(nextDue(g, log).find((x) => x.name === 'Saraswathi')!.total).toBe(100);
  });
  it('my balance by voice: spoken savings, loan left, next due', async () => {
    const log = await build(1);
    const a = myBalance(g, log, 'Lakshmi');
    expect(a.kind).toBe('ok');
    if (a.kind === 'ok') {
      expect(a.balance).toMatchObject({ savings: 3400, loanLeft: 6000, nextDue: 1160 });
      expect(a.text.en).toBe('Lakshmi, your savings are ₹3,400. You still owe ₹6,000. Next month you pay ₹1,160.');
      expect(a.text.te).toContain('3,400');
    }
    expect(myBalance(g, log, 'zzzzzz').kind).toBe('none');
    expect(balanceOf(g, log, 'nope')).toBeNull();
  });
  it('overdue list names who, how much and how many months', async () => {
    const log: Entry[] = [];
    await meeting(log, 'a', '2026-01-10', { pay: { Lakshmi: 0, Padma: 0 } });
    await meeting(log, 'b', '2026-02-10', { pay: { Lakshmi: 0 } });
    const o = overdueAtStart(g, log);
    expect(o.map((x) => [x.name, x.missed, x.late])).toEqual([['Lakshmi', 2, 2000], ['Padma', 1, 500]]);
    expect(overdueSpoken(o).en).toBe('Instalments overdue: Lakshmi ₹2,000, 2 months; Padma ₹500, 1 month');
    expect(overdueSpoken([]).en).toBe('No instalment is overdue');
  });
});

describe('E21 / E22 loan guards', () => {
  it('reads the other-loans answer', () => {
    expect(parseOtherLoans('no')).toEqual({ has: false, monthly: 0 });
    expect(parseOtherLoans('ledu')).toEqual({ has: false, monthly: 0 });
    expect(parseOtherLoans('నెలకు ఐదు వందలు')).toEqual({ has: true, monthly: 500 });
    expect(parseOtherLoans('hmm maybe')).toBeNull();
  });
  it('warns when total monthly repayment is heavy against savings', () => {
    const heavy = monthlyLoad({ otherMonthly: 1000, groupInstalment: 500, newInstalment: 1000, savings: 4000 });
    expect(heavy).toEqual({ monthly: 2500, savings: 4000, heavy: true });
    expect(loadWarning(heavy)!.en).toContain('₹2,500');
    expect(loadWarning(monthlyLoad({ otherMonthly: 0, groupInstalment: 0, newInstalment: 500, savings: 4000 }))).toBeNull();
    expect(monthlyLoad({ otherMonthly: 0, groupInstalment: 0, newInstalment: 100, savings: 0 }).heavy).toBe(true);
  });
  it('bank due reminder counts days and promises nothing', () => {
    const today = new Date('2026-11-20T10:00:00');
    const r = bankReminder({ date: '2026-11-25', amount: 4000 }, today)!;
    expect(r).toMatchObject({ overdue: false, days: 5 });
    expect(r.text.en).toBe("Bank instalment ₹4,000 is due by 2026-11-25 (5 days). Pay on time and check the bank's terms for interest support.");
    expect(bankReminder({ date: '2026-11-18', amount: 4000 }, today)).toMatchObject({ overdue: true, days: 2 });
    expect(bankReminder(null)).toBeNull();
    expect(bankReminder({ date: 'soon', amount: 1 })).toBeNull();
    for (const l of ['te', 'hi', 'en']) expect(say(r.text, l)).not.toMatch(/3%|guarantee|assured/i);
  });
});

describe('E4 reminders', () => {
  it('writes one wa.me link per absent or short member', async () => {
    const log = await build(1, { absent: ['Rani'], saveLess: { Padma: 40 }, pay: { Mary: 0 } });
    const r = reminders(g, log, 'mt1', 'en');
    expect(r.map((x) => [x.name, x.kind, x.amount])).toEqual([['Padma', 'short', 60], ['Rani', 'absent', 500], ['Mary', 'short', 600]].sort((a, b) => g.members.findIndex((m) => m.name === a[0]) - g.members.findIndex((m) => m.name === b[0])));
    expect(r[0].url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(r[0].url)).toContain('₹60');
  });
  it('uses the number when one is given', async () => {
    const log = await build(1, { absent: ['Rani'] });
    const r = reminders(g, log, 'mt1', 'te', { [id('Rani')]: '98765 43210' });
    expect(r[0].url.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    expect(waNumber('+91 98765-43210')).toBe('919876543210');
    expect(waNumber('12345')).toBeNull();
    expect(reminders(g, log, 'none', 'en')).toEqual([]);
  });
});

describe('E3 voice receipt', () => {
  it('speaks a receipt from the saved turn', async () => {
    const log = await build(1);
    const M = replay(g, log).meetings[0];
    const s = receiptSpeech(g, M, id('Lakshmi'), 6000, 'en')!;
    expect(s).toMatch(/^Lakshmi, receipt for 2026-01-10\. Savings ₹100, instalment ₹1,000, interest ₹70, fine ₹0\. Loan left ₹6,000\. Code [0-9A-Z]{3}-[0-9A-Z]{3}\.$/);
    expect(receiptSpeech(g, { ...M, turns: {} }, id('Lakshmi'), 0, 'en')).toBeNull();
  });
  const file = new Blob(['x'], { type: 'audio/mpeg' });
  it('shares the audio file when the phone takes files', async () => {
    const share = vi.fn(async () => {});
    const r = await shareReceipt({ text: 't', title: 'T', tts: async () => file, nav: { share, canShare: () => true } });
    expect(r).toBe('voice');
    expect((share.mock.calls[0] as any)[0].files[0].name).toBe('receipt.mp3');
  });
  it('falls back to text without a voice or without file sharing', async () => {
    const share = vi.fn(async () => {});
    expect(await shareReceipt({ text: 't', title: 'T', nav: { share } })).toBe('text');
    expect(await shareReceipt({ text: 't', title: 'T', tts: async () => file, nav: { share, canShare: () => false } })).toBe('text');
    expect(await shareReceipt({ text: 't', title: 'T', tts: async () => { throw new Error('down'); }, nav: { share, canShare: () => true } })).toBe('text');
    const writeText = vi.fn(async () => {});
    expect(await shareReceipt({ text: 't', title: 'T', nav: { clipboard: { writeText } } })).toBe('copied');
    expect(await shareReceipt({ text: 't', title: 'T', nav: {} })).toBe('none');
  });
  it('a cancelled share sheet is not an error', async () => {
    const abort = Object.assign(new Error('x'), { name: 'AbortError' });
    expect(await shareReceipt({ text: 't', title: 'T', tts: async () => file, nav: { share: async () => { throw abort; }, canShare: () => true } })).toBe('none');
  });
});

describe('P2-15 teach-back', () => {
  const want = { amount: 10000, months: 10, instalment: 1000 };
  it('finishes when all three are said back', () => {
    const { state } = teachStart(want);
    const r = teachHear(state, 'ten thousand, ten months, one thousand');
    expect(r.state.status).toBe('done');
    expect(r.say.en).toContain('All correct');
  });
  it('works in Telugu and Hindi', () => {
    expect(teachHear(teachStart(want).state, 'పది వేలు, పది నెలలు, వెయ్యి').state.status).toBe('done');
    expect(teachHear(teachStart(want).state, 'das hazaar, das mahine, ek hazaar').state.status).toBe('done');
  });
  it('re-asks only what was missed, then finishes', () => {
    let r = teachHear(teachStart(want).state, 'ten thousand, twelve months, one thousand');
    expect(r.state.pending).toEqual(['months']);
    expect(r.say.en).toBe('Say again: 10 months.');
    expect(r.say.te).toContain('10 నెలలు');
    expect(r.say.hi).toContain('10 महीने');
    r = teachHear(r.state, 'ten');
    expect(r.state.status).toBe('done');
  });
  it('gives up after the allowed rounds and reads the terms out', () => {
    let r = teachHear(teachStart(want).state, 'no idea');
    for (let i = 1; i < MAX_ROUNDS; i++) r = teachHear(r.state, 'no idea');
    expect(r.state.status).toBe('gaveUp');
    expect(r.state.pending).toHaveLength(3);
    expect(teachHear(r.state, 'ten').state.status).toBe('gaveUp');
  });
  it('splits numbers at pauses', () => expect(numbersSaid('5000, 6 months and 900')).toEqual(expect.arrayContaining([5000, 6, 900])));
});

describe('P1-10 re-ask, vote, dispute', () => {
  it('asks again once when confidence is below 0.85 or the reading is ambiguous', () => {
    expect(needsReask({ confidence: 0.8, asked: 0 })).toBe(true);
    expect(needsReask({ confidence: 0.85, asked: 0 })).toBe(false);
    expect(needsReask({ confidence: 0.95, ambiguous: true, asked: 0 })).toBe(true);
    expect(needsReask({ confidence: 0.2, ambiguous: true, asked: 1 })).toBe(false);
    expect(needsReask({ asked: 0 })).toBe(false);
    expect(say(fs.reask, 'en')).toBe('Please say it once more');
  });
  it('two-thirds of those present approve a loan (14 present: 10)', () => {
    expect(votesNeeded(14)).toBe(10);
    expect(votesNeeded(12)).toBe(8);
    expect(loanVoteCarried(10, 14)).toBe(true);
    expect(loanVoteCarried(9, 14)).toBe(false);
    expect(loanVoteCarried(0, 0)).toBe(false);
  });
  it('a disputed entry is a new chained line and keeps both values', async () => {
    const log = await build(1, { close: false });
    const old = log.find((e) => e.type === 'turn' && e.member === id('Padma'))!;
    const e = await disputedEntry(log, old, { ...old.values, savings: 300 }, 'fix1', 't-fix');
    const next = [...log, e];
    expect(e.corrects).toBe(old.id);
    expect((e.values.disputed as any).was.savings).toBe(100);
    expect(e.values.savings).toBe(300);
    expect(log.find((x) => x.id === old.id)!.values.savings).toBe(100);
    expect((await verifyChain(next)).ok).toBe(true);
    expect(replay(g, next).meetings[0].turns[id('Padma')].values.savings).toBe(300);
  });
});

describe('P2-21 surnames', () => {
  const names = ['Gorantla Lakshmi', 'Kothapalli Lakshmi', 'Padma', 'Sunitha Devi'];
  it('finds shared first names', () => expect(sharedFirstNames(names.map((n) => n.split(' ').reverse().join(' ')))).toEqual(['lakshmi']));
  it('asks which one when only the shared name is said, picks one with the surname', () => {
    const shared = ['Lakshmi Gorantla', 'Lakshmi Kothapalli', 'Padma'];
    expect(pickMember('Lakshmi', shared)).toEqual({ best: null, ask: ['Lakshmi Gorantla', 'Lakshmi Kothapalli'] });
    expect(pickMember('Lakshmi Kothapalli', shared).best).toBe('Lakshmi Kothapalli');
    expect(pickMember('Lakshmi gorantla ki', shared).best).toBe('Lakshmi Gorantla');
    expect(pickMember('Padma', shared).best).toBe('Padma');
    expect(pickMember('zzz', shared).best).toBeNull();
  });
});

describe('P2-17 Wilson interval', () => {
  it('matches known values', () => {
    const w = wilson(0, 352);
    expect(w.lo).toBeCloseTo(0, 6);
    expect(w.hi).toBeCloseTo(0.0108, 3);
    const m = wilson(5, 100);
    expect(m.lo).toBeCloseTo(0.0215, 3);
    expect(m.hi).toBeCloseTo(0.1118, 3);
    expect(wilson(0, 0)).toEqual({ lo: 0, hi: 1 });
  });
});
