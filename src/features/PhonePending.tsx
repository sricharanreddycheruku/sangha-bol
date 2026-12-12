import { useEffect, useRef, useState } from 'react';
import { aloud } from '../app/prefs';
import type { Ctx } from '../app/ctx';
import { Icon } from '../app/icons';
import { inr } from '../i18n';
import type { Texts } from '../lang';
import { ph } from './phoneStrings';
import { phoneStill, phoneTurn, type PhoneLine } from './phoneTurn';
import { loadCaps, onCaps, phoneLineOn } from '../sarvam';

const KEY = 'sangha-phone-key';

/** Lines said on the phone line. Each is read back, and goes into the book only after the secretary says yes. */
export function PhonePending({ ctx }: { ctx: Ctx }) {
  const { lang, group } = ctx;
  const [key, setKey] = useState(() => localStorage.getItem(KEY) ?? '');
  const [lines, setLines] = useState<PhoneLine[] | null>(null);
  const [msg, setMsg] = useState('');
  // shown only when /api/caps says the server has the phone line
  const [on, setOn] = useState(phoneLineOn);
  useEffect(() => { const off = onCaps(() => setOn(phoneLineOn())); void loadCaps(); return off; }, []);
  // lines being saved: a second tap on Yes does nothing until the first one is done
  const busy = useRef(new Set<string>());
  const [, setBusyN] = useState(0);
  const call = (path: string, init?: RequestInit) => fetch('/api/phone/' + path, { ...init, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' } });
  const load = async () => {
    setMsg('');
    try {
      const r = await call('pending');
      if (!r.ok) throw new Error(String(r.status));
      localStorage.setItem(KEY, key);
      setLines(((await r.json()).lines as PhoneLine[]).filter((l) => l.group === group.name));
    } catch { setLines(null); setMsg(ph('err', lang)); }
  };
  const text = (l: PhoneLine) => ph('line', lang, { name: l.member, a: inr(l.savings) });
  const mark = async (l: PhoneLine, status: 'done' | 'rejected') => {
    const r = await call('pending/' + l.id, { method: 'POST', body: JSON.stringify({ status }) });
    if (r.ok || r.status === 409) setLines((x) => x?.filter((y) => y.id !== l.id) ?? null);
  };
  const yes = async (l: PhoneLine) => {
    if (busy.current.has(l.id)) return;
    const t = phoneTurn(group, ctx.members, ctx.meeting, l);
    if (!t.ok) { setMsg(ph(t.reason, lang)); return; }
    busy.current.add(l.id); setBusyN((n) => n + 1);
    try {
      // the books may have moved on since this screen was drawn: the turn is checked again just before it is saved
      let stale = false;
      const still = (log: typeof ctx.log) => { stale = !phoneStill(group, log, t.body.meetingId, l); return !stale; };
      try { await ctx.append(t.body, undefined, still); } catch { if (stale) setMsg(ph('already', lang)); return; } // a failed write shows its own banner
      await mark(l, 'done');
      setMsg(ph('saved', lang));
    } finally { busy.current.delete(l.id); setBusyN((n) => n + 1); }
  };
  if (!on) return null;
  return (
    <div className="card phonepend">
      <div className="lbl">{ph('title', lang)}</div>
      <p className="muted">{ph('hint', lang)}</p>
      <div className="row">
        <input className="field" type="password" aria-label={ph('key', lang)} placeholder={ph('key', lang)} value={key} onChange={(e) => setKey(e.target.value)} />
        <button className="mini" disabled={!key} onClick={load}>{ph('show', lang)}</button>
      </div>
      {lines?.length === 0 && <p className="muted">{ph('none', lang)}</p>}
      {lines?.map((l) => (
        <div className="rp-srow" key={l.id}>
          <div>{text(l)}</div>
          <div className="row wrap">
            <button className="mini" aria-label={ph('listen', lang)} onClick={() => ctx.speakT(aloud({ te: text(l), hi: text(l), en: text(l), [lang]: text(l) } as Texts))}><Icon name="speaker" size={16} /> {ph('listen', lang)}</button>
            <button className="yes" disabled={busy.current.has(l.id)} onClick={() => yes(l)}>{ph('yes', lang)}</button>
            <button className="no" onClick={() => mark(l, 'rejected')}>{ph('no', lang)}</button>
          </div>
        </div>
      ))}
      {msg && <div className="note" role="status">{msg}</div>}
    </div>
  );
}
