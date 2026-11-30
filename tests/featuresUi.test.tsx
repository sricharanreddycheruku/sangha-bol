import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { g, meeting } from './features.helpers';
import type { Entry } from '../src/ledger';
import { BankReadinessCard } from '../src/features/BankReadinessCard';
import { ReminderList } from '../src/features/ReminderList';
import { ReceiptShareButton } from '../src/features/ReceiptShareButton';

describe('feature components render', () => {
  it('readiness card, reminders and share button', async () => {
    const log: Entry[] = [];
    await meeting(log, 'mt1', '2026-01-10', { absent: ['Rani'] });
    const card = renderToStaticMarkup(<BankReadinessCard group={g} log={log} chainOk lang="en" date="2026-01-20" />);
    expect(card).toContain('Regular meetings');
    expect(card).toContain('The bank decides');
    expect(renderToStaticMarkup(<ReminderList group={g} log={log} meetingId="mt1" lang="te" />)).toContain('https://wa.me/?text=');
    expect(renderToStaticMarkup(<ReminderList group={g} log={log} meetingId="zz" lang="te" />)).toBe('');
    expect(renderToStaticMarkup(<ReceiptShareButton text="t" title="T" lang="hi" />)).toContain('रसीद भेजें');
  });
});
