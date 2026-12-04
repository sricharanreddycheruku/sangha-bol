import { describe, expect, it } from 'vitest';
import { hasQuorum, loanSay, loanWarnings, quorumNeeded } from '../src/loanRules';

describe('new loan rules', () => {
  it('needs two thirds present: 14 members need 10', () => {
    expect(quorumNeeded(14)).toBe(10);
    expect(quorumNeeded(12)).toBe(8);
    expect(quorumNeeded(10)).toBe(7);
    expect(hasQuorum(9, 14)).toBe(false);
    expect(hasQuorum(10, 14)).toBe(true);
    expect(hasQuorum(0, 0)).toBe(false);
    expect(loanSay.noQuorum(9, 14).en).toBe('Only 9 of 14 are present. A loan needs at least 10 present.');
  });
  it('warns for 40,000 against 3,400 savings (the Round 1 example)', () => {
    const o = { amount: 40000, savings: 3400, owed: 0, cash: 60000 };
    expect(loanWarnings(o)).toEqual(['overSavings']);
    expect(loanSay.warn(loanWarnings(o), o).en).toBe('A loan of 40,000 is more than 4 times her savings of 3,400.');
  });
  it('4 times savings exactly is fine; an open loan and short cash are both said', () => {
    expect(loanWarnings({ amount: 13600, savings: 3400, owed: 0, cash: 20000 })).toEqual([]);
    const o = { amount: 5000, savings: 3400, owed: 2000, cash: 1200 };
    expect(loanWarnings(o)).toEqual(['openLoan', 'cashShort']);
    expect(loanSay.warn(loanWarnings(o), o).te).toContain('బ్యాంకు');
    expect(loanSay.warn(['cashShort'], { ...o, cash: -300 }).en).toContain('Only 0 is in hand');
  });
});

describe('loan to a leader', () => {
  it('needs two others who are not leaders and not her; groups without leaders skip it', async () => {
    const { APPROVERS, isLeader, canApprove } = await import('../src/loanRules');
    const leaders = ['m1', 'm2'];
    expect(APPROVERS).toBe(2);
    expect(isLeader(leaders, 'm1')).toBe(true);
    expect(isLeader(leaders, 'm5')).toBe(false);
    expect(isLeader(undefined, 'm1')).toBe(false);
    expect(isLeader(leaders, null)).toBe(false);
    expect(canApprove(leaders, 'm1', 'm1')).toBe(false);
    expect(canApprove(leaders, 'm1', 'm2')).toBe(false);
    expect(canApprove(leaders, 'm1', 'm3')).toBe(true);
  });
  it('setting leaders later does not change the group fingerprint the books carry', async () => {
    const { groupDigest } = await import('../src/chain');
    const { sampleGroup } = await import('../src/sample');
    const g = sampleGroup();
    expect(await groupDigest({ ...g, leaders: [g.members[0].id] })).toBe(await groupDigest(g));
  });
  it('the settings keep leaders only when some are picked', async () => {
    const { cleanExtras, extrasOf } = await import('../src/features/GroupExtras');
    expect(cleanExtras({ phones: {}, bankDue: null, leaders: [] })).toEqual({});
    expect(cleanExtras({ phones: {}, bankDue: null, leaders: ['m1'] })).toEqual({ leaders: ['m1'] });
    expect(extrasOf({ leaders: ['m2'] }).leaders).toEqual(['m2']);
  });
});

describe('loan objection window', () => {
  it('hears an objection in te, hi and en', async () => {
    const { saysObject } = await import('../src/loanRules');
    for (const s of ['naaku abhyantaram undi', 'అభ్యంతరం', 'mujhe aapatti hai', 'मुझे आपत्ति है', 'Objection!', 'I object']) expect(saysObject(s)).toBe(true);
    for (const s of ['ivvandi', 'de do', 'give', 'objective']) expect(saysObject(s)).toBe(false);
  });
});
