import { useState } from 'react';
import type { Lang } from '../ledger';
import { inr } from '../i18n';
import { allSummaries, chooseSlot, currentSlot, listSlots, MAIN, type SlotSummary } from '../groups';
import { gs } from './groupStrings';

/** Settings card: open another group saved on this phone, and the all-groups table for the cluster resource person. */
export function GroupSwitch({ lang, name }: { lang: Lang; name: string }) {
  const [rows, setRows] = useState<SlotSummary[] | null>(null);
  const cur = currentSlot();
  const others = listSlots().filter((s) => s.id !== cur && (s.id !== MAIN || s.name));
  if (!others.length) return null;
  const open = (id: string) => { chooseSlot(id); location.reload(); };
  const sum = (f: (r: SlotSummary) => number) => (rows ?? []).reduce((a, r) => a + f(r), 0);
  return (
    <div className="card groupswitch">
      <h3>{gs('here', lang)}</h3>
      <ul className="slots" style={{ listStyle: 'none', padding: 0 }}>
        <li data-slot={cur}><b>{name}</b> <span className="muted">({gs('now', lang)})</span></li>
        {others.map((s) => (
          <li key={s.id} data-slot={s.id}>{s.name} <button className="mini" onClick={() => open(s.id)}>{gs('open', lang)}</button></li>
        ))}
      </ul>
      <button className="secondary" data-allgroups onClick={async () => setRows(await allSummaries())}>{gs('all', lang)}</button>
      {rows && (rows.length ? (
        <div className="rp-scroll">
          <p className="muted">{gs('allNote', lang)}</p>
          <table className="mtable allgroups">
            <thead><tr>
              <th />{(['members', 'meetings', 'last', 'savings', 'loansOut', 'overdue', 'grade'] as const).map((k) => <th key={k}>{gs(k, lang)}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-row={r.id}>
                  <th>{r.name}{r.open ? <div className="muted">{gs('openMeeting', lang)}</div> : null}</th>
                  <td>{r.members}</td><td>{r.meetings}</td><td>{r.lastDate ?? '–'}</td>
                  <td>₹{inr(r.savings)}</td><td>₹{inr(r.loansOut)}</td><td data-overdue={r.overdue}>{r.overdue}</td><td>{r.grade ?? '–'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr>
              <th>{gs('total', lang)}</th><td>{sum((r) => r.members)}</td><td>{sum((r) => r.meetings)}</td><td />
              <td>₹{inr(sum((r) => r.savings))}</td><td>₹{inr(sum((r) => r.loansOut))}</td><td>{sum((r) => r.overdue)}</td><td />
            </tr></tfoot>
          </table>
        </div>
      ) : <div className="note">{gs('none', lang)}</div>)}
    </div>
  );
}
