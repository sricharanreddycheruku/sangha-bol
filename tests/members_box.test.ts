import { describe, expect, it } from 'vitest';
import { sampleNeighbours } from '../src/cluster';
import { loanSigns, memberStats, phoneCheck, settle } from '../src/features/memberStats';
import { groupSaid, memberAsk } from '../src/features/memberWords';
import { replay } from '../src/ledger';
// @ts-expect-error plain server module
import { readLoanBody, validateLoan } from '../intent.mjs';

const NAMES = ['Saraswathi', 'Lakshmi', 'Padma', 'Sujatha', 'Kavitha', 'Rani', 'Mary', 'Fathima'];

describe('members box', () => {
  it('opens a card by name', () => {
    expect(memberAsk('Lakshmi', NAMES, false)).toEqual({ do: 'show', name: 'Lakshmi', amount: null });
    expect(memberAsk('లక్ష్మి వివరాలు చూపించు', NAMES, false)).toMatchObject({ do: 'show', name: 'Lakshmi' });
    expect(memberAsk('लक्ष्मी', NAMES, false)).toMatchObject({ do: 'show', name: 'Lakshmi' });
    expect(memberAsk('can Padma repay 20000', NAMES, false)).toEqual({ do: 'show', name: 'Padma', amount: 20000 });
    expect(memberAsk('what if 5000', NAMES, true)).toEqual({ do: 'amount', amount: 5000 });
    expect(memberAsk('read it aloud', NAMES, true)).toEqual({ do: 'read' });
    expect(memberAsk('show members', NAMES, true)).toEqual({ do: 'list' });
    expect(memberAsk('it may rain today', NAMES, false)).toBeNull();
  });
  it('switches group only when a group is said', () => {
    const groups = [{ name: 'Sri Lakshmi Podupu Sangham' }, { name: 'Durga Mahila Sangham' }];
    expect(groupSaid('switch to Durga group', groups)?.name).toBe('Durga Mahila Sangham');
    expect(groupSaid('Lakshmi', groups)).toBeNull();
  });
  it('figures agree with the books, and the online answer stays inside the record', () => {
    for (const { group, log } of sampleNeighbours('2026-12-13')) {
      const { members } = replay(group, log);
      for (const m of group.members) {
        const s = memberStats(group, log, m.id)!;
        expect(s.saved).toBe(members[m.id].savingsTotal);
        expect(s.owed).toBe(Math.max(0, members[m.id].loanOutstanding));
        expect(s.taken - s.repaid).toBe(s.owed);
        const phone = phoneCheck(group, s, 10000), signs = loanSigns(group, s, 10000);
        const got = settle(phone, { level: phone.level === 'low' ? 'high' : 'low', why: [signs[0], 'made up'] }, signs)!;
        expect(got.why).toEqual([signs[0]]);
        if (phone.level !== 'some') expect(got.level).toBe('some');
      }
    }
  });
  it('the server takes figures only and refuses an unknown answer', () => {
    expect(readLoanBody({ amount: 5000, months: 10, facts: { saved: 100, name: 'Rani' }, signs: ['few', 'x'] })).toEqual({ amount: 5000, months: 10, facts: { saved: 100 }, signs: ['few'] });
    expect(validateLoan({ level: 'low', why: ['ontime'] }, ['few'])).toBeNull();
    expect(validateLoan({ level: 'maybe', why: ['few'] }, ['few'])).toBeNull();
  });
});
