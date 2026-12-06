import { describe, expect, it } from 'vitest';
import { withoutWait } from '../src/screens/turnLogic';
import { parseBulkRoll } from '../src/rollcall';
import { ui } from '../src/app/uiStrings';

const members = ['Saraswathi', 'Lakshmi', 'Padma'].map((name, i) => ({ id: 'm' + (i + 1), name }));

describe('all present goes straight on, wait holds', () => {
  it('"wait" or "aagu" is taken out of the sentence and noted', () => {
    expect(withoutWait('all present')).toEqual({ text: 'all present', wait: false });
    expect(withoutWait('all present, wait')).toMatchObject({ wait: true });
    expect(withoutWait('అందరూ వచ్చారు ఆగండి')).toEqual({ text: 'అందరూ వచ్చారు', wait: true });
    expect(withoutWait('सब हाज़िर रुको')).toEqual({ text: 'सब हाज़िर', wait: true });
    expect(withoutWait('aagu').text).toBe('');
  });
  it('the sentence without the wait still marks everyone', () => {
    const b = parseBulkRoll(withoutWait('all present wait').text.replace(/,$/, ''), members);
    expect(b?.present).toEqual(['m1', 'm2', 'm3']);
  });
});

describe('first meeting consent', () => {
  it('the spoken line is one short sentence in te, hi and en; the full text stays for "read more"', () => {
    for (const l of ['te', 'hi', 'en'] as const) {
      const s = ui('consentShort', l);
      expect(s.replace(/[.।]$/, '')).not.toMatch(/[.।]/);
      expect(s.split(/\s+/).length).toBeLessThanOrEqual(16);
      expect(ui('consentSay', l).length).toBeGreaterThan(s.length);
    }
  });
});

import { browserLang } from '../src/lang';
import { homeTiles } from '../src/features/summary';
import { replay, type Entry } from '../src/ledger';
import { g, meeting } from './features.helpers';

describe('first visit language', () => {
  it('English and Hindi browsers open in their language; anything else asks', () => {
    expect(browserLang(['en-US'])).toBe('en');
    expect(browserLang(['en-IN', 'te'])).toBe('en');
    expect(browserLang(['hi-IN'])).toBe('hi');
    expect(browserLang(['te-IN'])).toBeNull();
    expect(browserLang(['ta'])).toBeNull();
    expect(browserLang([])).toBeNull();
  });
});

describe('home tiles', () => {
  it('the four numbers equal the ledger totals, for a fresh group, a closed meeting and an open one', async () => {
    const log: Entry[] = [];
    const sum = () => {
      const r = replay(g, log);
      const st = Object.values(r.members);
      return { tiles: homeTiles(g, r.members, r.meetings), pool: st.reduce((a, m) => a + m.savingsTotal, 0), loans: st.reduce((a, m) => a + Math.max(0, m.loanOutstanding), 0), r };
    };
    let s = sum();
    expect(s.tiles).toEqual({ members: g.members.length, pool: s.pool, loans: s.loans, cash: 0 });
    expect(s.tiles.pool).toBe(g.members.reduce((a, m) => a + m.openingSavings, 0));
    await meeting(log, 'M1', '2026-11-01', { loan: ['Padma', 5000, 10] });
    s = sum();
    expect(s.tiles).toEqual({ members: g.members.length, pool: s.pool, loans: s.loans, cash: s.r.meetings[0].totals.cash });
    await meeting(log, 'M2', '2026-12-01', { close: false, skip: ['Lakshmi'] });
    s = sum();
    expect(s.tiles.cash).toBe(s.r.meetings[1].totals.cash);
    expect(s.tiles.cash).not.toBe(s.r.meetings[0].totals.cash);
  });
});
