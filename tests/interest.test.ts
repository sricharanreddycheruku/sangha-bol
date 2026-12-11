import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { groupDigest, seal, verifyBooks, verifyChain } from '../src/chain';
import { dueValues, expectedFor, replay, toCSV, totalRepayable, withoutTodayLoans, type Entry, type Group, type TurnValues } from '../src/ledger';
import { sampleGroup } from '../src/sample';
import { say } from '../src/i18n';
import { goodGroup } from '../src/validate';
import { loanBook } from '../src/reports/loans';
import { minutes } from '../src/reports/minutes';
import { shareOut } from '../src/reports/shareout';
import { parseBackup } from '../src/reports/restore';
import { bankSummary } from '../src/features/BankView';
import { InterestPick } from '../src/screens/InterestPick';

const member = (id: string, openingLoan = 0, instalment = 0) => ({ id, name: id.toUpperCase(), code: id, openingSavings: 0, openingLoan, instalment });
const flatGroup = (): Group => ({ name: 'Flat SHG', lang: 'te', savingsAmount: 100, rate: 0.02, absenceFine: 0, interest: 'flat', members: [member('a'), member('b', 5000, 1000)] });
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };

async function books(g: Group) {
  const log: Entry[] = [];
  let n = 0;
  const add = async (meetingId: string, b: Partial<Entry> & Pick<Entry, 'type'>) => {
    const e = await seal(log, { ...base, meetingId, member: null, values: {}, ...b, id: 'e' + n++, time: 't' + n } as Omit<Entry, 'hash' | 'prevHash' | 'seq'>);
    log.push(e);
    return e;
  };
  let k = 0;
  const meeting = async (turns: Record<string, Partial<TurnValues>>, loan?: { member: string; amount: number; months: number }) => {
    const mid = 'mt' + k++;
    await add(mid, { type: 'start', values: { date: `2026-0${k}-10`, groupHash: await groupDigest(g) } });
    for (const [who, v] of Object.entries(turns)) {
      await add(mid, { type: 'attendance', member: who, values: { status: 'present' } });
      await add(mid, { type: 'turn', member: who, values: { savings: 100, principal: 0, interest: 0, fine: 0, ...v } });
    }
    if (loan) await add(mid, { type: 'loan', member: loan.member, values: { amount: loan.amount, months: loan.months, purpose: 'goats', decision: 'given', instalment: Math.round(loan.amount / loan.months / 10) * 10, rate: g.rate } });
    await add(mid, { type: 'close' });
    return mid;
  };
  return { log, add, meeting, due: (id: string) => expectedFor(g, replay(g, log).members[id]) };
}

describe('flat interest: on the full loan every month until repaid', () => {
  it('month by month, with a partial repayment and the loan closed', async () => {
    const g = flatGroup();
    const b = await books(g);
    await b.meeting({}, { member: 'a', amount: 10000, months: 10 });
    expect(b.due('a')).toEqual({ savings: 100, instalment: 1000, interest: 200, fine: 0 });
    await b.meeting({ a: { principal: 1000, interest: 200 } });
    // reducing would ask 180 now; flat stays at 2% of 10,000
    expect(b.due('a').interest).toBe(200);
    await b.meeting({ a: { principal: 500, interest: 200 } });
    expect(replay(g, b.log).members.a.loanOutstanding).toBe(8500);
    expect(b.due('a')).toMatchObject({ instalment: 1000, interest: 200 });
    await b.meeting({ a: { principal: 8500, interest: 200 } });
    // closed: nothing owed, so no interest and no instalment
    expect(b.due('a')).toMatchObject({ instalment: 0, interest: 0 });
    expect((await verifyChain(b.log)).ok).toBe(true);
    expect(loanBook(g, b.log).find((r) => r.memberId === 'a')).toMatchObject({ balance: 0, interestDue: 0, interestPaid: 600 });
  });

  it('an opening loan is charged on its opening amount', async () => {
    const g = flatGroup();
    const b = await books(g);
    expect(b.due('b').interest).toBe(100);
    await b.meeting({ b: { principal: 1000, interest: 100 } });
    expect(b.due('b')).toMatchObject({ instalment: 1000, interest: 100 });
    expect(loanBook(g, b.log).find((r) => r.memberId === 'b')).toMatchObject({ balance: 4000, interestDue: 100 });
  });

  it('a corrected turn puts the loan back and the interest stays on the full amount', async () => {
    const g = flatGroup();
    const b = await books(g);
    await b.meeting({}, { member: 'a', amount: 10000, months: 10 });
    const mid = 'mt1';
    await b.add(mid, { type: 'start', values: { date: '2026-02-10' } });
    const t = await b.add(mid, { type: 'turn', member: 'a', values: { savings: 100, principal: 10000, interest: 200, fine: 0 } });
    expect(b.due('a').interest).toBe(0);
    await b.add(mid, { type: 'turn', member: 'a', corrects: t.id, values: { savings: 100, principal: 2000, interest: 200, fine: 0 } });
    expect(b.due('a')).toMatchObject({ instalment: 1000, interest: 200 });
  });

  it('a loan given today is not due in today\'s turn', async () => {
    const g = flatGroup();
    const b = await books(g);
    await b.add('m0', { type: 'start', values: { date: '2026-01-10' } });
    const l = await b.add('m0', { type: 'loan', member: 'a', values: { amount: 6000, months: 6, purpose: 'goats', decision: 'given', instalment: 1000 } });
    const st = withoutTodayLoans(replay(g, b.log).members.a, [l], 'a');
    expect(expectedFor(g, st)).toMatchObject({ instalment: 0, interest: 0 });
  });

  it('the turn read-back says the flat interest', async () => {
    const g = flatGroup();
    const b = await books(g);
    await b.meeting({}, { member: 'a', amount: 10000, months: 10 });
    await b.meeting({ a: { principal: 1000, interest: 200 } });
    const exp = b.due('a');
    const rb = say.readBack('A', dueValues(exp), exp);
    expect(rb.en).toContain('interest 200');
    expect(rb.te).toContain('వడ్డీ 200');
  });

  it('total to repay: flat charges the full amount every month', () => {
    expect(totalRepayable(10000, 10, 0.02, true)).toBe(12000);
    expect(totalRepayable(10000, 10, 0.02)).toBe(11100);
  });

  it('reducing groups are unchanged', async () => {
    const { interest: _i, ...rest } = flatGroup();
    const g: Group = rest;
    const b = await books(g);
    await b.meeting({}, { member: 'a', amount: 10000, months: 10 });
    await b.meeting({ a: { principal: 1000, interest: 200 } });
    expect(b.due('a').interest).toBe(180);
    expect(replay(g, b.log).members.a.loanAmount).toBeUndefined();
  });

  it('reports: minutes and bank view name the method, CSV columns and share-out stay the same', async () => {
    const g = flatGroup();
    const b = await books(g);
    const mid = await b.meeting({ b: { principal: 1000, interest: 100 } }, { member: 'a', amount: 10000, months: 10 });
    const M = replay(g, b.log).meetings.find((x) => x.id === mid)!;
    expect(minutes(g, M, 'en')).toContain('flat interest on the full loan');
    expect(minutes(g, M, 'te')).toContain('ఫ్లాట్ వడ్డీ');
    expect(bankSummary(g, b.log, true, 'en', '2026-03-01')).toContain('On full loan (flat), 2%');
    const { interest: _i, ...red } = g;
    expect(bankSummary(red, b.log, true, 'en', '2026-03-01')).not.toContain('flat');
    const csv = toCSV(g, M, true);
    expect(csv.split('\n')[0]).toBe('group,date,member,member code,attendance,savings,principal,interest,fine,new loan,purpose,flags');
    expect(csv).toContain('Flat SHG,2026-01-10,B,b,present,100,1000,100,0,0,,');
    expect(shareOut(g, b.log).income).toBe(100);
  });
});

describe('interest method in the setup fingerprint', () => {
  it('a reducing group keeps its old fingerprint', async () => {
    expect(await groupDigest(sampleGroup())).toBe('b5f877705991cbd90e3ee3500891adee6de5c7399eb6fc08d41c78fff0d07f7b');
    expect(await groupDigest({ ...sampleGroup(), interest: undefined })).toBe(await groupDigest(sampleGroup()));
  });

  it('flat changes the fingerprint, so the method cannot change once meetings exist', async () => {
    const g = flatGroup();
    const { interest: _i, ...red } = g;
    expect(await groupDigest(g)).not.toBe(await groupDigest(red));
    const b = await books(g);
    await b.meeting({}, { member: 'a', amount: 10000, months: 10 });
    expect((await verifyBooks(g, b.log)).ok).toBe(true);
    expect((await verifyBooks(red, b.log)).groupChanged).toBe(true);
  });

  it('only "flat" is accepted as a stored method', () => {
    expect(goodGroup(flatGroup())).toBe(true);
    expect(goodGroup({ ...flatGroup(), interest: 'reducing' })).toBe(false);
  });

  it('the settings control is locked after the first meeting', () => {
    const html = renderToStaticMarkup(InterestPick({ value: 'flat', onChange: () => {}, lang: 'en', locked: true }));
    expect(html.match(/disabled/g)?.length).toBe(2);
    expect(html).toContain('Fixed once meetings have started');
    expect(renderToStaticMarkup(InterestPick({ value: undefined, onChange: () => {}, lang: 'en' }))).not.toContain('disabled');
  });
});

describe('a flat group passes restore, sync and the offline checker; tampering still fails', () => {
  it('restore, sync PUT check and scripts/verify-backup', async () => {
    const syncPath = '../sync.mjs';
    const { verifyBackup } = (await import(syncPath)) as { verifyBackup(b: unknown): boolean };
    const g = flatGroup();
    const b = await books(g);
    await b.meeting({}, { member: 'a', amount: 10000, months: 10 });
    await b.meeting({ a: { principal: 1000, interest: 200 }, b: { principal: 1000, interest: 100 } });
    const backup = { group: g, log: b.log, chainOk: true };
    await expect(parseBackup(JSON.stringify(backup))).resolves.toBeTruthy();
    expect(verifyBackup(backup)).toBe(true);
    // the method taken off the group: the meeting starts no longer match
    const { interest: _i, ...red } = g;
    await expect(parseBackup(JSON.stringify({ ...backup, group: red }))).rejects.toMatchObject({ kind: 'group' });
    expect(verifyBackup({ ...backup, group: red })).toBe(false);
    // an amount edited by hand breaks the chain
    const bad = b.log.map((e) => (e.type === 'turn' ? { ...e, values: { ...e.values, interest: 180 } } : e));
    await expect(parseBackup(JSON.stringify({ ...backup, log: bad }))).rejects.toMatchObject({ kind: 'tamper' });
    expect(verifyBackup({ ...backup, log: bad })).toBe(false);
    const dir = mkdtempSync(join(tmpdir(), 'sb-flat-'));
    const run = (x: unknown) => { const f = join(dir, Math.random().toString(36).slice(2) + '.json'); writeFileSync(f, JSON.stringify(x)); return spawnSync(process.execPath, ['scripts/verify-backup.mjs', f], { encoding: 'utf8' }).status; };
    expect(run(backup)).toBe(0);
    expect(run({ ...backup, group: red })).not.toBe(0);
  });
});
