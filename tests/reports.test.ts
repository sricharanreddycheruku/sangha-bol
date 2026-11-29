import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { seal } from '../src/chain';
import { expectedFor, meetingGaps, toCSV, replay, type Entry, type Group } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { loadAll } from '../src/store';
import { loanBook } from '../src/reports/loans';
import { groupHealth } from '../src/reports/health';
import { rt } from '../src/reports/strings';
import { closedEvidence, evidenceText, practiceRows, PRACTICE_SOURCE, evidenceReadback } from '../src/reports/evidence-report';
import { memberStatement } from '../src/reports/member-statement.mjs';
import { cashbookRows } from '../src/reports/cashbook.mjs';
import { minutes, shareText, shortMinutes, receiptLine, reconciliationLine, reportLabels, aggregateMinutes, exactWaLink, waLink, WA, WA_MAX } from '../src/reports/minutes';
import { receiptCode } from '../src/reports/receipts';
import { BackupError, parseBackup, restoreBackup } from '../src/reports/restore';

const g: Group = sampleGroup();
const id = (name: string) => g.members.find((m) => m.name === name)!.id;
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

interface Opts { absent?: string[]; pay?: Record<string, number>; loans?: [string, number, number][]; close?: boolean }

/** Adds one meeting: everyone pays what is due unless `pay` says otherwise. */
async function addMeeting(log: Entry[], mid: string, date: string, o: Opts = {}) {
  const add = async (b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>) => {
    log.push(await seal(log, { ...b, id: 'e' + log.length, time: 't' + log.length }));
  };
  await add({ ...base, meetingId: mid, type: 'start', member: null, values: { date } });
  const absent = new Set((o.absent ?? []).map(id));
  for (const m of g.members) await add({ ...base, meetingId: mid, type: 'attendance', member: m.id, values: { status: absent.has(m.id) ? 'absent' : 'present' } });
  for (const m of g.members.filter((x) => !absent.has(x.id))) {
    const e = expectedFor(g, replay(g, log).members[m.id]);
    const principal = o.pay?.[m.name] ?? e.instalment;
    const interest = e.interest;
    await add({ ...base, meetingId: mid, type: 'turn', member: m.id, values: { savings: e.savings, principal, interest, fine: 0, flags: [] } });
  }
  for (const [name, amount, months] of o.loans ?? []) {
    await add({ ...base, meetingId: mid, type: 'loan', member: id(name), values: { amount, purpose: 'goats', months, decision: 'given', instalment: Math.round(amount / months / 10) * 10 } });
  }
  if (o.close !== false) await add({ ...base, meetingId: mid, type: 'close', member: null, values: {} });
}

async function twoMeetings() {
  const log: Entry[] = [];
  await addMeeting(log, 'M1', '2026-10-14', { pay: { Lakshmi: 600, Padma: 0 }, loans: [['Saraswathi', 1000, 10]] });
  await addMeeting(log, 'M2', '2026-11-14', { absent: ['Padma'], pay: { Saraswathi: 1000 } });
  return log;
}

describe('loan book', () => {
  it('partial pay keeps the balance and the replay agrees', async () => {
    const log = await twoMeetings();
    const rows = loanBook(g, log);
    const l = rows.find((r) => r.name === 'Lakshmi')!;
    expect(l).toMatchObject({ principal: 7000, instalment: 1000, paid: 1600, balance: 5400, missed: 0, status: 'active' });
    expect(l.interestDue).toBe(54);
    expect(l.interestPaid).toBe(134);
    for (const r of rows) expect(r.balance).toBe(replay(g, log).members[r.memberId].loanOutstanding);
  });
  it('a missed meeting and an absence both count as missed', async () => {
    const rows = loanBook(g, await twoMeetings());
    expect(rows.find((r) => r.name === 'Padma')).toMatchObject({ paid: 0, balance: 5000, missed: 2 });
  });
  it('closing early is told apart from closing on time', async () => {
    const rows = loanBook(g, await twoMeetings());
    expect(rows.find((r) => r.name === 'Saraswathi')).toMatchObject({ principal: 1000, months: 10, paid: 1000, balance: 0, status: 'closedEarly' });
  });
  it('members who never had a loan are not listed; an open meeting is not counted as missed', async () => {
    const log: Entry[] = [];
    await addMeeting(log, 'M1', '2026-10-14', { close: false, pay: { Padma: 0 } });
    const rows = loanBook(g, log);
    expect(rows.find((r) => r.name === 'Anjamma')).toBeUndefined();
    expect(rows.find((r) => r.name === 'Padma')!.missed).toBe(0);
  });
});

describe('group health', () => {
  it('reports actual applied principal and the minimum instalment consistently with the ledger', async () => {
    const log: Entry[] = [];
    await addMeeting(log, 'M1', '2026-10-14', { loans: [['Saraswathi', 100, 50]] });
    const row = loanBook(g, log).find((r) => r.name === 'Saraswathi')!;
    expect(row.instalment).toBe(replay(g, log).members[id('Saraswathi')].instalment);
    expect(row.instalment).toBe(10);
  });
  it('pool, outstanding, repayment, attendance, at-risk, cash', async () => {
    const log = await twoMeetings();
    const h = groupHealth(g, log);
    const st = replay(g, log).members;
    expect(h.savingsPool).toBe(Object.values(st).reduce((s, m) => s + m.savingsTotal, 0));
    expect(h.loansOutstanding).toBe(Object.values(st).reduce((s, m) => s + m.loanOutstanding, 0));
    expect(h.repaymentPct).toBe(Math.round((8300 / 9700) * 100));
    expect(h.meetings.map((m) => m.attendancePct)).toEqual([100, 92]);
    expect(h.atRisk).toEqual([{ memberId: id('Padma'), name: 'Padma', missed: 2 }]);
    const { meetings } = replay(g, log);
    expect(h.cashTotal).toBe(meetings[0].totals.cash + meetings[1].totals.cash);
  });
  it('no repayment rate before a meeting is closed', async () => {
    const log: Entry[] = [];
    await addMeeting(log, 'M1', '2026-10-14', { close: false });
    expect(groupHealth(g, log).repaymentPct).toBeNull();
  });
});

describe('minutes', () => {
  it('lists present, totals, loans with months and rate, cash, chain status in te/hi/en', async () => {
    const log = await twoMeetings();
    const M1 = replay(g, log).meetings[0];
    const en = minutes(g, M1, 'en');
    expect(en).toContain('Present 12 of 12');
    expect(en).toContain('Saraswathi: ₹1,000, 10 months, 1% interest a month (goats)');
    expect(en).toContain('Cash to deposit in bank');
    expect(en).toContain('Records intact');
    expect(minutes(g, M1, 'te')).toContain('10 నెలలు, నెలకు 1% వడ్డీ');
    expect(minutes(g, M1, 'hi')).toContain('10 महीने, 1% प्रति माह ब्याज');
    expect(minutes(g, M1, 'en', false)).toContain('Records were changed');
    expect(minutes(g, replay(g, log).meetings[1], 'en')).toContain('Absent: Padma');
  });
  it('says withdrawn when the loans are bigger than the money coming in', async () => {
    const log: Entry[] = [];
    await addMeeting(log, 'M1', '2026-10-14', { loans: [['Anjamma', 90000, 10]] });
    expect(minutes(g, replay(g, log).meetings[0], 'en')).toContain('Cash to withdraw from bank');
  });
});

describe('whatsapp link', () => {
  const text = (u: string) => decodeURIComponent(u.slice(WA.length));
  it('starts with wa.me and decodes back to the Telugu text', () => {
    const te = 'పొదుపు ₹1,000, అసలు ₹500\nరసీదు కోడ్: 7K2-9QF';
    const u = waLink([te]);
    expect(u.startsWith('https://wa.me/?text=')).toBe(true);
    expect(text(u)).toBe(te);
  });
  it('sends the totals and the short members when the minutes are too long', async () => {
    const log = await twoMeetings();
    const M2 = replay(g, log).meetings[1];
    const full = minutes(g, M2, 'te'), short = shortMinutes(g, M2, 'te');
    expect(text(waLink([full, short]))).toBe(full);
    const max = encodeURIComponent(full).length - 1;
    const u = waLink([full, short], max);
    expect(text(u)).toBe(short);
    expect(u.length - WA.length).toBeLessThanOrEqual(max);
    expect(short).toContain('Padma');
    expect(shortMinutes(g, M2, 'en')).toContain('Paid short or not paid: Padma');
  });
  it('cuts a text that is still too long, without breaking a letter', () => {
    const u = waLink(['వడ్డీ '.repeat(400)]);
    expect(u.length - WA.length).toBeLessThanOrEqual(WA_MAX);
    expect(text(u).endsWith('…')).toBe(true);
    expect(text(u).startsWith('వడ్డీ వడ్డీ')).toBe(true);
  });
  it('a receipt line has her payment and receipt code', async () => {
    const log = await twoMeetings();
    const M1 = replay(g, log).meetings[0];
    const id = Object.keys(M1.turns)[0];
    const name = g.members.find((m) => m.id === id)!.name;
    const te = receiptLine(g, M1, id, 'te');
    expect(te).toContain(name);
    expect(te).toContain('రసీదు కోడ్: ' + receiptCode(M1.turns[id]));
    expect(text(waLink([te]))).toBe(te);
    expect(receiptLine(g, M1, 'nobody', 'en')).toBe('');
  });
});

describe('share', () => {
  it('uses Web Share when there is one, else the clipboard', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    expect(await shareText('t', 'x')).toBe('shared');
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await shareText('t', 'x')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('x');
    vi.unstubAllGlobals();
  });
});

describe('restore from backup', () => {
  const file = (log: Entry[], extra = {}) => JSON.stringify({ group: g, log, chainOk: true, ...extra }, null, 1);

  it('a valid backup parses and replaces the books', async () => {
    const log = await twoMeetings();
    const b = await parseBackup(file(log));
    expect(b.log).toHaveLength(log.length);
    await restoreBackup(b);
    const now = await loadAll();
    expect(now.group?.name).toBe(g.name);
    expect(now.log.map((e) => e.hash)).toEqual(log.map((e) => e.hash));
  });
  it('a changed amount is refused and the entry number is reported', async () => {
    const log = await twoMeetings();
    const i = log.findIndex((e) => e.type === 'turn');
    const bad = log.map((e, k) => (k === i ? { ...e, values: { ...e.values, savings: 9999 } } : e));
    await expect(parseBackup(file(bad))).rejects.toMatchObject({ kind: 'tamper', brokenAt: i });
  });
  it('a removed entry breaks the chain', async () => {
    const log = await twoMeetings();
    const bad = log.filter((_, k) => k !== 5);
    await expect(parseBackup(file(bad))).rejects.toBeInstanceOf(BackupError);
  });
  it('files that are not backups are refused as a bad file', async () => {
    for (const text of ['not json', '{}', '[]', JSON.stringify({ group: g }), JSON.stringify({ group: { ...g, rate: 'x' }, log: [] }), JSON.stringify({ group: g, log: [{ id: 1 }] })]) {
      await expect(parseBackup(text)).rejects.toMatchObject({ kind: 'file' });
    }
  });
});


describe('meeting completeness and export wording', () => {
  it('distinguishes absent, unmarked, missing and explicit zero payments', async () => {
    const log: Entry[] = [];
    await addMeeting(log, 'M1', '2026-11-14', { absent: ['Padma'], close: false });
    const M = replay(g, log).meetings[0];
    delete M.attendance[id('Lakshmi')];
    delete M.turns[id('Lakshmi')];
    delete M.turns[id('Saraswathi')];
    M.turns[id('Ramanamma')].values = { savings: 0, principal: 0, interest: 0, fine: 0 };
    expect(meetingGaps(g, M)).toEqual({ unmarked: [id('Lakshmi')], unpaidPresent: [id('Saraswathi')] });
    const report = minutes(g, M, 'en');
    expect(report).toContain('Attendance not marked: Lakshmi');
    expect(report).toContain('Payment not recorded: Saraswathi');
    expect(report).not.toMatch(/Cash deposited|Cash withdrawn/);
    const csv = toCSV(g, M, true);
    expect(csv.split('\n').find((line) => line.includes(',Lakshmi,'))).toContain('attendance_unmarked');
    expect(csv.split('\n').find((line) => line.includes(',Saraswathi,'))).toContain('payment_unrecorded');
    expect(csv.split('\n').find((line) => line.includes(',Ramanamma,'))).not.toContain('payment_unrecorded');
  });
});

it('cash count is preserved in replay and the minutes without changing member-ledger CSV', async () => {
  const log: Entry[] = [];
  await addMeeting(log, 'M1', '2026-11-29', { close: false });
  const M = replay(g, log).meetings[0];
  const actual = M.totals.cash - 5;
  log.push(await seal(log, { ...base, id: 'cash-close', meetingId: 'M1', time: 't', type: 'close', member: null, values: { reconciliation: { status: 'difference', actual, difference: -5, note: 'Count short' } } }));
  const closed = replay(g, log).meetings[0];
  expect(reconciliationLine(closed, 'en')).toContain('Count short');
  expect(minutes(g, closed, 'en')).toContain('₹5 below expected net settlement');
  expect(shortMinutes(g, closed, 'en')).not.toContain('Count short');
  const cashbook = cashbookRows(g, [closed], log);
  expect(cashbook?.rows[0]).toMatchObject({ countStatus: 'difference', countedNetCash: actual, difference: -5, note: 'Count short' });
  expect(toCSV(g, M, true).replace(/ ?draft_meeting_not_closed/g, '')).toEqual(toCSV(g, closed, true));
});

it('member statements and the group cashbook agree with the real ledger replay', async () => {
  const log = await twoMeetings();
  const state = replay(g, log);
  for (const member of g.members) {
    const statement = memberStatement(g, log, member.id, state.members[member.id]);
    expect(statement).not.toBeNull();
    expect(statement!.closingSavings).toBe(state.members[member.id].savingsTotal);
    expect(statement!.closingLoan).toBe(state.members[member.id].loanOutstanding);
    expect(statement!.allMeetingsClosed).toBe(true);
  }
  const cashbook = cashbookRows(g, state.meetings, log);
  expect(cashbook).not.toBeNull();
  expect(cashbook!.rows).toHaveLength(2);
  expect(cashbook!.rows.map(row => row.expectedNetCash)).toEqual(state.meetings.map(meeting => meeting.totals.cash));
  expect(cashbook!.rows.every(row => row.countStatus === 'not_counted')).toBe(true);
});

it('financial evidence uses the closed prefix and excludes open meeting cash and balances', async () => {
  const log = await twoMeetings();
  const first = closedEvidence(g, log)!;
  await addMeeting(log, 'open', '2026-12-14', { close: false });
  expect(closedEvidence(g, log)).toEqual(first);
  expect(first.entries).toBeLessThan(log.length);
  expect(first.summary.closedMeetings).toBe(2);
  expect(evidenceText(g, first, 'en')).toContain(first.head);
  expect(evidenceText(g, first, 'en')).toContain('not a credit score');
  expect(closedEvidence(g, log.filter(e => e.meetingId === 'open'))).toBeNull();
});

it('all five practice indicators and their limitations survive print/share in every supported language', async () => {
  const report = closedEvidence(g, await twoMeetings())!;
  expect(report.summary.meetingGapDays).toEqual({ min: 31, max: 31 });
  expect(report.summary.loansDisbursedCount).toBe(1);
  expect(report.summary.membersAtRisk).toBe(1);
  for (const lang of ['en', 'hi', 'te'] as const) {
    const rows = practiceRows(report, lang);
    const text = evidenceText(g, report, lang);
    expect(rows).toHaveLength(5);
    expect(new Set(rows.map(([key]) => key)).size).toBe(5);
    for (const [key, value, detail] of rows) {
      expect(text).toContain(rt(key, lang) + ': ' + value + ' — ' + detail);
    }
    for (const key of ['panchasutraIntro', 'panchasutraVoluntaryLimit', 'panchasutraNoScore', 'evidenceDisclaimer'] as const) {
      expect(text).toContain(rt(key, lang));
    }
    expect(text).toContain(PRACTICE_SOURCE);
    expect(text).toContain(report.head);
    expect(text).toContain(rt('evidenceSample', lang));
  }
});

it('one meeting reports unknown cadence rather than a zero-day interval', async () => {
  const log: Entry[] = [];
  await addMeeting(log, 'M1', '2026-10-14');
  const report = closedEvidence(g, log)!;
  expect(report.summary.meetingGapDays).toBeNull();
  for (const lang of ['en', 'hi', 'te'] as const) {
    expect(evidenceText(g, report, lang)).toContain(rt('panchasutraNotEnough', lang));
    expect(evidenceText(g, report, lang)).toContain(rt('panchasutraLegacy', lang));
  }
});

it('spoken financial summary uses only verified-prefix aggregates and preserves sample and bank disclaimers', async () => {
  const log = await twoMeetings();
  const report = closedEvidence(g, log)!;
  await addMeeting(log, 'open-readback', '2026-12-14', { close: false });
  for (const lang of ['en', 'hi', 'te'] as const) {
    const text = evidenceReadback(g, report, lang);
    expect(text).toContain(rt('evidenceSample', lang));
    expect(text).toContain(rt('evidenceDisclaimer', lang));
    expect(text).toContain(rt('pool', lang));
    expect(text).toContain(rt('outstanding', lang));
    expect(text).toContain(rt('evidenceCashCounted', lang));
    expect(text).not.toContain(report.head);
    for (const member of g.members) expect(text).not.toContain(member.name);
    expect(evidenceReadback(g, closedEvidence(g, log)!, lang)).toEqual(text);
  }
});

it('sample, draft and unverified provenance precedes amounts in every language and survives WhatsApp fallback', async () => {
  const log: Entry[] = [];
  await addMeeting(log, 'draft', '2026-11-14', { close: false });
  const M = replay(g, log).meetings[0];
  for (const lang of ['te', 'hi', 'en'] as const) {
    const labels = reportLabels(g, M, lang, false);
    expect(labels).toEqual([rt('reportSample', lang), rt('reportDraft', lang), rt('chainBad', lang)]);
    for (const text of [minutes(g, M, lang, false), shortMinutes(g, M, lang, false), receiptLine(g, M, id('Lakshmi'), lang, false)]) {
      expect(text.startsWith(labels.join('\n'))).toBe(true);
    }
    expect(decodeURIComponent(waLink([shortMinutes(g, M, lang, false)]).slice(WA.length))).toContain(labels[0]);
    expect(decodeURIComponent(waLink([minutes(g, M, lang, false)], 600).slice(WA.length))).toContain(labels[0]);
    expect(reportLabels({ sample: false }, { locked: true }, lang, true)).toEqual([]);
  }
  const csv = toCSV(g, M, false);
  expect(csv.split('\n')[0]).toBe('group,date,member,member code,attendance,savings,principal,interest,fine,new loan,purpose,flags');
  for (const row of csv.trim().split('\n').slice(1)) {
    expect(row).toContain('sample_data_not_real');
    expect(row).toContain('draft_meeting_not_closed');
    expect(row).toContain('records_changed');
  }
});

it('never truncates a payment receipt or drops its verification code',()=>{
  const text='వడ్డీ '.repeat(400)+'Receipt code: ABC-DEF';
  expect(exactWaLink(text)).toBeNull();
  expect(exactWaLink('Receipt code: ABC-DEF')).toBe(WA+encodeURIComponent('Receipt code: ABC-DEF'));
});

it('aggregate minutes preserve group totals and provenance without individual details or cash notes',async()=>{
  const log=await twoMeetings();
  const M=replay(g,log).meetings[0];
  for(const lang of ['te','hi','en'] as const){
    const summary=aggregateMinutes(g,M,lang,false);
    expect(summary).toContain(rt('reportSample',lang));
    expect(summary).toContain(rt('chainBad',lang));
    expect(summary).toContain(M.date);
    for(const member of g.members) expect(summary).not.toContain(member.name);
  }
});
