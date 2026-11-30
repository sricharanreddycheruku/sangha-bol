import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { g, id, meeting } from './features.helpers';
import type { Entry } from '../src/ledger';
import { BankView, bankFacts, bankSummary } from '../src/features/BankView';

describe('bank / federation view', () => {
  it('shows totals, members, readiness and recent meetings, read-only', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10');
    await meeting(log, 'mt2', '2026-02-10', { absent: ['Rani'] });
    const html = renderToStaticMarkup(<BankView group={g} log={log} chainOk lang="en" date="2026-02-20" onBack={() => {}} />);
    expect(html).toContain('Bank / federation view');
    expect(html).toContain('Records intact');
    expect(html).toContain('Bank readiness (Panchasutras)');
    expect(html).toContain('2026-02-10');
    for (const m of g.members) expect(html).toContain(m.name);
    expect(html).not.toMatch(/<input|contenteditable/);
  });

  it('counts overdue loans from missed instalments and says when records changed', async () => {
    const log: Entry[] = [];
    const late = g.members.find((m) => m.openingLoan > 0)!;
    await meeting(log, 'mt1', '2026-01-10', { pay: { [late.name]: 0 } });
    const f = bankFacts(g, log, false, '2026-01-20');
    expect(f.overdue.members).toBe(1);
    expect(f.overdue.amount).toBe(Math.min(late.instalment, late.openingLoan));
    expect(f.rows.find((r) => r.id === id(late.name))!.missed).toBe(1);
    expect(f.health.savingsPool).toBe(f.rows.reduce((s, r) => s + r.savings, 0));
    expect(renderToStaticMarkup(<BankView group={g} log={log} chainOk={false} lang="en" date="2026-01-20" onBack={() => {}} />)).toContain('Records changed');
  });

  it('summary text in the group language with the readiness count', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10');
    const te = bankSummary(g, log, true, 'te', '2026-01-20');
    expect(te).toContain('బ్యాంకు / సమాఖ్య పేజీ');
    expect(te).toMatch(/\d\/5/);
    expect(bankSummary(g, log, true, 'ta', '2026-01-20')).toContain('உறுப்பினர்கள்: ' + g.members.length);
  });
});
