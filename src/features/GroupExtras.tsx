import type { Group, Lang, MemberDef } from '../ledger';
import { ui } from '../app/uiStrings';
import { more } from './moreStrings';
import { validUpi } from './upi';

export interface Extras { phones: Record<string, string>; bankDue: { date: string; amount: number } | null; leaders?: string[]; upi?: string }

/** The optional contact fields of a group, with empty values for books saved before they existed. */
export const extrasOf = (g: Pick<Group, 'phones' | 'bankDue' | 'leaders' | 'upi'>): Extras => ({ phones: { ...(g.phones ?? {}) }, bankDue: g.bankDue ?? null, ...(g.leaders?.length ? { leaders: [...g.leaders] } : {}), ...(g.upi ? { upi: g.upi } : {}) });

/** Drops empty phones and an incomplete bank due, so the saved group only holds what was filled in. */
export function cleanExtras(x: Extras): Partial<Pick<Group, 'phones' | 'bankDue' | 'leaders' | 'upi'>> {
  const phones = Object.fromEntries(Object.entries(x.phones).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
  const out: Partial<Pick<Group, 'phones' | 'bankDue' | 'leaders' | 'upi'>> = {};
  if (x.leaders?.length) out.leaders = [...x.leaders];
  if (Object.keys(phones).length) out.phones = phones;
  if (x.upi && validUpi(x.upi)) out.upi = x.upi.trim();
  if (x.bankDue && x.bankDue.date && x.bankDue.amount > 0) out.bankDue = x.bankDue;
  return out;
}

/** Bank instalment date and amount, and one WhatsApp number per member. All optional. */
export function GroupExtras({ members, value, onChange, lang }: { members: MemberDef[]; value: Extras; onChange(v: Extras): void; lang: Lang }) {
  const due = value.bankDue ?? { date: '', amount: 0 };
  const setDue = (d: Partial<typeof due>) => onChange({ ...value, bankDue: { ...due, ...d } });
  return (
    <div className="extras">
      <div className="lbl">{ui('extrasTitle', lang)}</div>
      <div className="grid2">
        <label className="xfield"><span>{ui('bankDate', lang)}</span>
          <input type="date" className="field" value={due.date} onChange={(e) => setDue({ date: e.target.value })} /></label>
        <label className="xfield"><span>{ui('bankAmt', lang)}</span>
          <input inputMode="numeric" className="field" value={due.amount || ''} onChange={(e) => setDue({ amount: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></label>
      </div>
      <label className="xfield"><span>{more('upiLbl', lang)}</span>
        <input className="field" inputMode="email" autoComplete="off" placeholder="name@bank" aria-invalid={!!value.upi && !validUpi(value.upi)} value={value.upi ?? ''}
          onChange={(e) => onChange({ ...value, upi: e.target.value })} /></label>
      <div className="xfield"><span>{ui('leadersLbl', lang)}</span>
        <div className="row wrap" role="group" aria-label={ui('leadersLbl', lang)}>{members.map((m) => {
          const on = !!value.leaders?.includes(m.id);
          return <button key={m.id} type="button" className={'pill' + (on ? ' on' : '')} aria-pressed={on} data-leader={m.id}
            onClick={() => onChange({ ...value, leaders: on ? (value.leaders ?? []).filter((x) => x !== m.id) : [...(value.leaders ?? []), m.id] })}>{m.name}</button>;
        })}</div>
        <small className="muted">{ui('leadersHint', lang)}</small></div>
      <details className="phonebox">
        <summary>{ui('phoneLbl', lang)} ({Object.values(value.phones).filter((v) => v.trim()).length}/{members.length})</summary>
        <div className="phones">
        {members.map((m) => (
          <label key={m.id} className="xfield"><span>{m.name}</span>
            <input type="tel" inputMode="tel" className="field" autoComplete="off" value={value.phones[m.id] ?? ''}
              onChange={(e) => onChange({ ...value, phones: { ...value.phones, [m.id]: e.target.value } })} /></label>
        ))}
        </div>
      </details>
    </div>
  );
}
