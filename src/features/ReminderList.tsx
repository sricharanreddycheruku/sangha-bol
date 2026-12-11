import { useState } from 'react';
import type { Entry, Group } from '../ledger';
import { reminders } from './reminders';
import { fs, say } from './strings';
import { more } from './moreStrings';
import { UpiQr } from './UpiQr';

/** One WhatsApp link per member who was absent or paid short; opening it sends nothing until she presses send. */
export function ReminderList({ group, log, meetingId, lang, phones }: {
  group: Group; log: Entry[]; meetingId: string; lang: string; phones?: Record<string, string>;
}) {
  const list = reminders(group, log, meetingId, lang, phones);
  const [qr, setQr] = useState<string | null>(null);
  if (!list.length) return null;
  return (
    <ul className="reminders" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {list.map((r) => (
        <li key={r.memberId}>
          <a className="secondary" href={r.url} target="_blank" rel="noopener noreferrer" aria-label={`${say(fs.remind, lang)} ${r.name}`}>
            {say(fs.remind, lang)}: {r.name} ₹{r.amount.toLocaleString('en-IN')}
          </a>
          {r.upi && <button type="button" className="mini" aria-expanded={qr === r.memberId} data-upiqr={r.memberId}
            onClick={() => setQr(qr === r.memberId ? null : r.memberId)}>{more('upiScan', lang)}</button>}
          {r.upi && qr === r.memberId && <UpiQr link={r.upi} label={`${more('upiScan', lang)}: ${r.name} ₹${r.amount.toLocaleString('en-IN')}`} />}
        </li>
      ))}
    </ul>
  );
}
