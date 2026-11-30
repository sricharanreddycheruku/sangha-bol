import type { Entry, Group } from '../ledger';
import { reminders } from './reminders';
import { fs, say } from './strings';

/** One WhatsApp link per member who was absent or paid short; opening it sends nothing until she presses send. */
export function ReminderList({ group, log, meetingId, lang, phones }: {
  group: Group; log: Entry[]; meetingId: string; lang: string; phones?: Record<string, string>;
}) {
  const list = reminders(group, log, meetingId, lang, phones);
  if (!list.length) return null;
  return (
    <ul className="reminders" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {list.map((r) => (
        <li key={r.memberId}>
          <a className="secondary" href={r.url} target="_blank" rel="noopener noreferrer" aria-label={`${say(fs.remind, lang)} ${r.name}`}>
            {say(fs.remind, lang)}: {r.name} ₹{r.amount.toLocaleString('en-IN')}
          </a>
        </li>
      ))}
    </ul>
  );
}
