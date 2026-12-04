import { describe, expect, it } from 'vitest';
import { replay, type Entry } from '../src/ledger';
import { hashEntry, seal, verifyChain } from '../src/chain';
import { sampleGroup } from '../src/sample';
import { checkReceipt, cleanCode, loanReceiptsFor, receiptCode, receiptsFor, sealCode, spellCode } from '../src/reports/receipts';
import { toCSV } from '../src/ledger';
import { minutes } from '../src/reports/minutes';

const g = sampleGroup();
const lakshmi = g.members.find((m) => m.name === 'Lakshmi')!;
const padma = g.members.find((m) => m.name === 'Padma')!;
const base = { alternatives: [], chosenText: '', mode: 'voice' as const, corrects: null };
const turn = (savings: number) => ({ savings, principal: 1000, interest: 70, fine: 0 });

/** One closed meeting: Lakshmi pays, Padma pays, Rani is absent. */
async function closed() {
  const log: Entry[] = [];
  const add = async (b: Pick<Entry, 'meetingId' | 'type' | 'member' | 'values'> & { corrects?: string | null }) => {
    const e = await seal(log, { ...base, corrects: null, ...b, id: 'e' + log.length, time: '2026-11-14T10:0' + log.length + ':00Z' });
    log.push(e); return e;
  };
  await add({ meetingId: 'M1', type: 'start', member: null, values: { date: '2026-11-14' } });
  await add({ meetingId: 'M1', type: 'attendance', member: lakshmi.id, values: { status: 'present' } });
  await add({ meetingId: 'M1', type: 'attendance', member: padma.id, values: { status: 'present' } });
  const a = await add({ meetingId: 'M1', type: 'turn', member: lakshmi.id, values: turn(100) });
  const b = await add({ meetingId: 'M1', type: 'turn', member: padma.id, values: turn(50) });
  await add({ meetingId: 'M1', type: 'close', member: null, values: {} });
  return { log, add, a, b };
}

const copy = (log: Entry[]) => log.map((e) => ({ ...e, values: { ...e.values } }));
const rehash = async (log: Entry[]) => {
  let prev = log[0].prevHash;
  const out: Entry[] = [];
  for (const e of log) {
    const { hash: _h, ...rest } = { ...e, prevHash: prev };
    const hash = await hashEntry(rest);
    out.push({ ...rest, hash }); prev = hash;
  }
  return out;
};

describe('receipt codes', () => {
  it('is 6 characters grouped as 3-3 and the same every time', async () => {
    const { a } = await closed();
    expect(receiptCode(a)).toMatch(/^[0-9A-HJKMNP-TV-Z]{3}-[0-9A-HJKMNP-TV-Z]{3}$/);
    expect(receiptCode(a)).toBe(receiptCode(a));
  });
  it('is typed back in any case, with spaces, without the dash, and O for 0', () => {
    expect(cleanCode(' 7k2 9qf')).toBe('7K29QF');
    expect(cleanCode('7K2-9QF')).toBe('7K29QF');
    expect(cleanCode('o1l-ABC')).toBe('011ABC');
  });
  it('gives one code per member who paid, none for the absent', async () => {
    const { log } = await closed();
    const r = receiptsFor(replay(g, log).meetings[0]);
    expect(Object.keys(r).sort()).toEqual([lakshmi.id, padma.id].sort());
    expect(r[lakshmi.id]).not.toBe(r[padma.id]);
  });
});

describe('check a receipt', () => {
  it('a good code finds the entry, the date and an intact chain', async () => {
    const { log, a } = await closed();
    const r = await checkReceipt(log, receiptCode(a).toLowerCase().replace('-', ' '));
    expect(r).toMatchObject({ status: 'ok', date: '2026-11-14', chainIntact: true });
    expect(r.status === 'ok' && r.entry.member).toBe(lakshmi.id);
  });
  it('a code that is not in the log is unknown', async () => {
    const { log } = await closed();
    expect((await checkReceipt(log, 'ZZZ-ZZZ')).status).toBe('unknown');
    expect((await checkReceipt(log, '12')).status).toBe('unknown');
  });
  it('the code of a corrected turn says it was replaced, and the new one is ok', async () => {
    const { log, add, a } = await closed();
    const fix = await add({ meetingId: 'M1', type: 'turn', member: lakshmi.id, values: turn(200), corrects: a.id });
    const old = await checkReceipt(log, receiptCode(a));
    expect(old.status).toBe('replaced');
    expect(old.status === 'replaced' && old.by.id).toBe(fix.id);
    expect((await checkReceipt(log, receiptCode(fix))).status).toBe('ok');
  });
});

describe('tamper tests', () => {
  it('an amount edited after the meeting (like tamperOne): code found, entry flagged as changed', async () => {
    const { log, a } = await closed();
    const bad = copy(log);
    bad[3].values.savings = 600;
    expect((await verifyChain(bad)).brokenAt).toBe(3);
    expect((await checkReceipt(bad, receiptCode(a))).status).toBe('changed');
  });
  it('an edit to a later entry leaves her own receipt ok but says the chain is not intact', async () => {
    const { log, a } = await closed();
    const bad = copy(log);
    bad[4].values.savings = 600;
    expect(await checkReceipt(bad, receiptCode(a))).toMatchObject({ status: 'ok', chainIntact: false });
  });
  it('an edit with the whole chain re-hashed passes the chain but the member code no longer exists', async () => {
    const { log, a } = await closed();
    const bad = copy(log);
    bad[3].values.savings = 600;
    const redone = await rehash(bad);
    expect((await verifyChain(redone)).ok).toBe(true);
    expect((await checkReceipt(redone, receiptCode(a))).status).toBe('unknown');
  });
  it('a deleted turn breaks the chain and its receipt is not found', async () => {
    const { log, b } = await closed();
    const bad = log.filter((e) => e.id !== b.id);
    expect((await verifyChain(bad)).ok).toBe(false);
    expect((await checkReceipt(bad, receiptCode(b))).status).toBe('unknown');
  });
  it('cutting the last entries off keeps the chain valid but the cut turn has no receipt', async () => {
    const { log, b } = await closed();
    const bad = log.slice(0, 4);
    expect((await verifyChain(bad)).ok).toBe(true);
    expect((await checkReceipt(bad, receiptCode(b))).status).toBe('unknown');
  });
  it('two entries swapped is caught', async () => {
    const { log } = await closed();
    const bad = copy(log);
    [bad[3], bad[4]] = [bad[4], bad[3]];
    expect((await verifyChain(bad)).ok).toBe(false);
  });
  it('a turn moved to another meeting is caught', async () => {
    const { log, a } = await closed();
    const bad = copy(log);
    bad[3].meetingId = 'M2';
    expect((await verifyChain(bad)).brokenAt).toBe(3);
    expect((await checkReceipt(bad, receiptCode(a))).status).toBe('changed');
  });
  it('a forged entry slipped into the middle is caught', async () => {
    const { log } = await closed();
    const forged = { ...log[3], id: 'fake', values: turn(5000) };
    const bad = [...log.slice(0, 4), forged, ...log.slice(4)];
    expect((await verifyChain(bad)).ok).toBe(false);
  });
  it('a changed time stamp, a changed link and a changed close entry are all caught', async () => {
    const { log } = await closed();
    const t = copy(log); t[2].time = '2026-01-01T00:00:00Z';
    const l = copy(log); l[3].prevHash = 'f'.repeat(64);
    const c = copy(log); c[5].values = { note: 'x' };
    for (const bad of [t, l, c]) expect((await verifyChain(bad)).ok).toBe(false);
  });
});

describe('receipt wording after tamper', () => {
  it('drops the intact sentence when the chain is broken elsewhere', async () => {
    const { receiptKey, str } = await import('../src/screens/strings');
    expect(receiptKey(true)).toBe('receiptOk');
    expect(receiptKey(false)).toBe('receiptMatch');
    for (const l of ['te', 'hi', 'en'] as const) {
      const v = { name: 'X', date: 'd', s: 1, p: 2, i: 3, f: 4 };
      expect(str('receiptMatch', l, v)).toContain('₹1');
    }
    expect(str('receiptMatch', 'en', {})).not.toMatch(/intact/i);
    expect(str('receiptMatch', 'te', {})).not.toContain('మారలేదు');
    expect(str('receiptMatch', 'hi', {})).not.toContain('बदले नहीं');
  });
});

describe('loan receipt check', () => {
  it('a loan given has a code the borrower can check like a payment', async () => {
    const { log, add } = await closed();
    log.pop(); // reopen: drop the close so the loan sits inside the meeting
    const loan = await add({ meetingId: 'M1', type: 'loan', member: padma.id, values: { decision: 'given', amount: 5000, months: 10, purpose: 'dairy' } });
    await add({ meetingId: 'M1', type: 'loan', member: lakshmi.id, values: { decision: 'refused' } });
    const M = replay(g, log).meetings[0];
    expect(loanReceiptsFor(M)).toEqual({ [padma.id]: receiptCode(loan) });
    const r = await checkReceipt(log, receiptCode(loan));
    expect(r).toMatchObject({ status: 'ok', date: '2026-11-14', chainIntact: true });
    expect(r.status === 'ok' && r.entry.type).toBe('loan');
  });

  it('a refused loan has no code, and an edited loan amount is caught', async () => {
    const { log, add } = await closed();
    const no = await add({ meetingId: 'M1', type: 'loan', member: lakshmi.id, values: { decision: 'refused' } });
    expect((await checkReceipt(log, receiptCode(no))).status).toBe('unknown');
    const loan = await add({ meetingId: 'M1', type: 'loan', member: padma.id, values: { decision: 'given', amount: 5000, months: 10 } });
    const bad = copy(log);
    bad[bad.length - 1].values.amount = 50000;
    expect((await checkReceipt(bad, receiptCode(loan))).status).toBe('changed');
  });
});

describe('receipt check after corrections', () => {
  it('does not trust a correction with a damaged hash', async () => {
    const { log, add, a } = await closed();
    const fix = await add({ meetingId: 'M1', type: 'turn', member: lakshmi.id, values: turn(200), corrects: a.id });
    const edited = log.map((e) => e.id === fix.id ? { ...e, values: turn(999) } : e);
    expect((await checkReceipt(edited, receiptCode(a))).status).toBe('changed');
  });
  it('points an old receipt at the newest correction', async () => {
    const { log, add, a } = await closed();
    const fix = await add({ meetingId: 'M1', type: 'turn', member: lakshmi.id, values: turn(200), corrects: a.id });
    const final = await add({ meetingId: 'M1', type: 'turn', member: lakshmi.id, values: turn(300), corrects: fix.id });
    expect(await checkReceipt(log, receiptCode(a))).toMatchObject({ status: 'replaced', by: { id: final.id } });
  });
});

describe('meeting seal code', () => {
  it('is the close entry code, checks like a receipt, and goes into the minutes and the CSV', async () => {
    const { log } = await closed();
    const seal = sealCode(log, 'M1');
    expect(seal).toBe(receiptCode(log.at(-1)!));
    expect(spellCode('7K2-9QF')).toBe('7 K 2, 9 Q F');
    const r = await checkReceipt(log, seal.toLowerCase());
    expect(r.status === 'ok' && r.entry.type).toBe('close');
    const M = replay(g, log).meetings[0];
    expect(minutes(g, M, 'en', true, seal)).toContain('Meeting seal code ' + seal);
    const csv = toCSV(g, M, true, seal).trim().split('\n');
    expect(csv[0].endsWith(',meeting seal')).toBe(true);
    expect(csv[1].endsWith(',' + seal)).toBe(true);
  });

  it('stops matching when an amount in the meeting is edited after the close', async () => {
    const { log } = await closed();
    const seal = sealCode(log, 'M1');
    const bad = copy(log); bad[3].values.savings = 600;
    expect((await checkReceipt(bad, seal)).status).toBe('changed');
    expect((await checkReceipt(await rehash(bad), seal)).status).toBe('unknown');
  });
});
