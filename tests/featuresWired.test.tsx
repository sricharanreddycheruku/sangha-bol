import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { g, id, base, meeting } from './features.helpers';
import { groupDigest, seal, verifyBooks } from '../src/chain';
import { goodGroup } from '../src/validate';
import type { Entry, Group } from '../src/ledger';
import { LANGS, pickText } from '../src/lang';
import { GroupExtras, cleanExtras, extrasOf } from '../src/features/GroupExtras';
import { joinT } from '../src/features/join';
import { ui } from '../src/app/uiStrings';
import { teachHear, teachStart } from '../src/features/teachBack';
import { loanVoteCarried, needsReask, votesNeeded } from '../src/features/reask';
import { bankReminder, loadWarning, monthlyLoad } from '../src/features/loanGuards';
import { monthSpoken, monthSummary, myBalance, overdueAtStart, overdueSpoken } from '../src/features/summary';

const extras: Pick<Group, 'phones' | 'bankDue'> = { phones: { [g.members[0].id]: '9876543210' }, bankDue: { date: '2026-12-10', amount: 12000 } };

describe('optional group fields on old books', () => {
  it('a group saved before the fields existed keeps its fingerprint and still validates', async () => {
    const old: Group = JSON.parse(JSON.stringify(g));
    delete old.phones; delete old.bankDue;
    expect(goodGroup(old)).toBe(true);
    expect(extrasOf(old)).toEqual({ phones: {}, bankDue: null });
    const withExtras = { ...old, ...extras };
    expect(goodGroup(withExtras)).toBe(true);
    expect(await groupDigest(withExtras)).toBe(await groupDigest(old));
    // books opened on the old group still verify after the numbers are added
    const log: Entry[] = [];
    log.push(await seal(log, { ...base, id: 's0', time: 't0', meetingId: 'm1', type: 'start', member: null, values: { date: '2026-11-01', groupHash: await groupDigest(old) } }));
    const v = await verifyBooks(withExtras, log);
    expect(v.ok && v.groupCovered && !v.groupChanged).toBe(true);
  });

  it('rejects malformed fields and keeps only what was filled in', () => {
    expect(goodGroup({ ...g, phones: { a: 5 } })).toBe(false);
    expect(goodGroup({ ...g, bankDue: { date: 3, amount: 100 } })).toBe(false);
    expect(goodGroup({ ...g, lang: 'bn' })).toBe(true);
    expect(cleanExtras({ phones: { a: ' ', b: ' 98 ' }, bankDue: { date: '', amount: 500 } })).toEqual({ phones: { b: '98' } });
    expect(cleanExtras({ phones: {}, bankDue: { date: '2026-12-01', amount: 0 } })).toEqual({});
  });

  it('settings card shows the bank fields and one phone per member', () => {
    const html = renderToStaticMarkup(<GroupExtras members={g.members} value={extrasOf(extras)} onChange={() => {}} lang="en" />);
    expect(html).toContain('Next bank instalment date');
    expect(html).toContain('WhatsApp number');
    expect(html).toContain('value="2026-12-10"');
    expect(html).toContain('value="9876543210"');
    expect(html.match(/type="tel"/g)).toHaveLength(g.members.length);
  });
});

describe('screen wiring', () => {
  it('joined speech covers every language and ui fills its slots', () => {
    const j = joinT({ te: 'a', hi: 'b', en: 'c' }, { te: 'x', hi: 'y', en: 'z' });
    expect(Object.keys(j).sort()).toEqual([...LANGS].sort());
    expect(j.en).toBe('c z');
    expect(ui('corrected', 'en', { was: '₹600', now: '₹500' })).toBe('Corrected: was ₹600, now ₹500. Both stay in the books.');
    expect(ui('corrected', 'te', { was: '₹600', now: '₹500' })).toContain('₹600');
  });

  it('close: month summary is spoken with the bank instalment when one is set', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10');
    const s = monthSummary(g, log, 'mt1')!;
    expect(s).not.toBeNull();
    const due = bankReminder({ date: '2026-01-25', amount: 12000 }, new Date('2026-01-10'));
    expect(due?.overdue).toBe(false);
    const line = joinT(monthSpoken(s), due!.text);
    expect(line.en).toContain(pickText(monthSpoken(s), 'en'));
    expect(bankReminder({ date: '2026-01-01', amount: 12000 }, new Date('2026-01-10'))?.overdue).toBe(true);
  });

  it('roll call: overdue members are read out at the start', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10', { loan: ['Rani', 6000, 6] });
    await meeting(log, 'mt2', '2026-02-10', { pay: { Rani: 0 } });
    const od = overdueAtStart(g, log);
    expect(od.map((o) => o.name)).toContain('Rani');
    expect(overdueSpoken(od).en).toContain('Rani');
  });

  it('home: "my balance" with a name answers for that member', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10');
    const b = myBalance(g, log, 'Rani');
    expect(b.kind).toBe('ok');
    if (b.kind === 'ok') expect(b.balance.memberId).toBe(id('Rani'));
    expect(myBalance(g, log, 'nobody here').kind).not.toBe('ok');
  });

  it('loan: two thirds of those present must say yes, and heavy outside loans warn', () => {
    expect(votesNeeded(5)).toBe(4);
    expect(loanVoteCarried(3, 5)).toBe(false);
    expect(loanVoteCarried(4, 5)).toBe(true);
    const heavy = monthlyLoad({ otherMonthly: 5000, groupInstalment: 1000, newInstalment: 1100, savings: 2000 });
    expect(loadWarning(heavy)).not.toBeNull();
    expect(loadWarning(monthlyLoad({ otherMonthly: 0, groupInstalment: 0, newInstalment: 300, savings: 3000 }))).toBeNull();
  });

  it('loan: teach-back asks again only for the missed fact, then finishes', () => {
    const t0 = teachStart({ amount: 6000, months: 6, instalment: 1000 });
    expect(t0.state.status).toBe('asking');
    const t1 = teachHear(t0.state, '6000, 6 months');
    expect(t1.state.status).toBe('asking');
    expect(t1.state.pending).toEqual(['instalment']);
    expect(teachHear(t1.state, '1000').state.status).toBe('done');
  });

  it('turn: an unclear take gets one plain re-ask, not a loop', () => {
    expect(needsReask({ ambiguous: true, asked: 0 })).toBe(true);
    expect(needsReask({ ambiguous: true, asked: 1 })).toBe(false);
  });
});
