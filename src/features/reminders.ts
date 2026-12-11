// E4: one WhatsApp message per member who was absent or paid short. Nothing is sent from here;
// the link opens WhatsApp with the text ready and the secretary presses send.
import { expectedFor, replay, type Entry, type Group, type TurnValues } from '../ledger';
import { WA, waLink } from '../reports/minutes';
import { fs, say } from './strings';
import { more } from './moreStrings';
import { upiLink } from './upi';

export interface Reminder { memberId: string; name: string; kind: 'absent' | 'short'; amount: number; text: string; url: string; upi?: string }

/** wa.me wants country code and digits only; a bare 10-digit Indian number gets 91. Null when it is not a phone number. */
export function waNumber(raw: string | undefined): string | null {
  const d = (raw ?? '').replace(/\D/g, '');
  if (d.length === 10) return '91' + d;
  if (d.length === 12 && d.startsWith('91')) return d;
  if (d.length === 11 && d.startsWith('0')) return '91' + d.slice(1);
  return null;
}

export function reminderUrl(text: string, phone?: string): string {
  const base = waLink([text]);
  const num = waNumber(phone);
  return num ? base.replace(WA, `https://wa.me/${num}?text=`) : base;
}

const FIELDS = ['savings', 'principal', 'interest', 'fine'] as const;

/** Reminders for a meeting. phones is optional (member id to number); without it the link lets her pick the contact. */
export function reminders(g: Group, log: Entry[], meetingId: string, lang: string, phones: Record<string, string> = {}): Reminder[] {
  const { members, meetings } = replay(g, log);
  const M = meetings.find((m) => m.id === meetingId);
  if (!M) return [];
  const out: Reminder[] = [];
  // with a UPI ID set, the amount due comes with a pay link
  const pay = (text: string, amount: number) => { const u = upiLink(g, amount); return u ? `${text} ${more('upiPay', lang)} ${u}` : text; };
  for (const m of g.members) {
    const att = M.attendance[m.id];
    const t = M.turns[m.id];
    if (att === 'absent' && !t) {
      const x = expectedFor(g, members[m.id]);
      const amount = x.savings + x.instalment;
      if (amount > 0) out.push(mk(m.id, m.name, 'absent', amount, pay(say(fs.remindAbsent(g.name, m.name, M.date, amount), lang), amount), phones[m.id], upiLink(g, amount)));
    } else if (att === 'present' && t) {
      const v = t.values as unknown as TurnValues;
      const e = (t.values.expected ?? null) as { savings: number; instalment: number; interest: number; fine: number } | null;
      if (!e) continue;
      const want = { savings: e.savings, principal: e.instalment, interest: e.interest, fine: e.fine };
      const short = FIELDS.reduce((s, f) => s + Math.max(0, want[f] - v[f]), 0);
      if (short > 0) out.push(mk(m.id, m.name, 'short', short, pay(say(fs.remindShort(g.name, m.name, M.date, short), lang), short), phones[m.id], upiLink(g, short)));
    }
  }
  return out;
}

const mk = (memberId: string, name: string, kind: Reminder['kind'], amount: number, text: string, phone?: string, upi?: string | null): Reminder =>
  ({ memberId, name, kind, amount, text, url: reminderUrl(text, phone), ...(upi ? { upi } : {}) });
