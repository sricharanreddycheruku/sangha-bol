import { useEffect, useRef, useState } from 'react';
import type { Ctx } from '../app/ctx';
import type { Entry, Group } from '../ledger';
import { Icon } from '../app/icons';
import { inr, t } from '../i18n';
import { matchName } from '../parser';
import { pickText } from '../lang';
import { allBooks, chooseSlot, currentSlot } from '../groups';
import { asksCluster, clusterRow, clusterSpoken, cw, inOrder, rowSpoken, sampleNeighbours, whyLine, type ClusterRow } from '../cluster';
import { gs } from '../features/groupStrings';
import { str } from './strings';
import './groups.css';

/** Every group on this phone for the community worker who looks after them: who needs help first, and why. */
export default function Groups({ ctx, onBack }: { ctx: Ctx; onBack(): void }) {
  const { lang, group, log } = ctx;
  const [rows, setRows] = useState<ClusterRow[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const said = useRef(false);
  const cur = currentSlot();

  useEffect(() => {
    let live = true;
    const now = new Date();
    const today = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
    const row = (b: { id: string; group: Group; log: Entry[] }) => clusterRow(b.id, b.group, b.log, today);
    void allBooks().then((saved) => {
      if (!live) return;
      const books = saved.length ? saved : [{ id: cur, group, log }, ...sampleNeighbours(today)];
      setRows(inOrder(books.map(row)));
    });
    return () => { live = false; };
  }, [group, log]);

  useEffect(() => {
    if (!rows || said.current) return;
    said.current = true;
    ctx.speakT(clusterSpoken(rows));
  }, [rows]);

  const listen = () => ctx.listen((alts) => {
    if (!rows) return;
    const r = alts.some(asksCluster) ? null : matchName(alts[0] ?? '', rows.map((x) => x.name)).best;
    const hit = rows.find((x) => x.name === r);
    setPicked(hit?.id ?? null);
    ctx.speakT(hit ? rowSpoken(hit) : clusterSpoken(rows));
  });
  ctx.talkRef.current = listen;

  const need = (rows ?? []).filter((r) => r.why.length).length;
  return <section className="cluster">
    <button className="back" onClick={onBack}><Icon name="back" /> {str('back', lang)}</button>
    <h1>{cw('title', lang)}</h1>
    {rows && <>
      <p className="cluster-sum" role="status">{need ? cw('count', lang, { n: rows.length, k: need }) : cw('fine', lang, { n: rows.length })}</p>
      {rows.some((r) => r.sample) && <p className="cluster-sample">{cw('sample', lang)}</p>}
      <div className="cluster-talk">
        <button className={'primary' + (ctx.listening ? ' on' : '')} onClick={listen}><Icon name="mic" size={20} /> {ctx.listening ? ctx.interim || t('listening', lang) : cw('ask', lang)}</button>
        <button className="secondary" onClick={() => { setPicked(null); ctx.speakT(clusterSpoken(rows)); }}><Icon name="speaker" size={20} /> {cw('again', lang)}</button>
      </div>
      <ul className="cluster-list">
        {rows.map((r) => <li key={r.id} data-group={r.id} className={(r.why.length ? 'needs' : 'well') + (picked === r.id ? ' picked' : '')}>
          <div className="cluster-name"><b>{r.name}</b>{r.grade && <span className={'cluster-grade g' + r.grade}>{gs('grade', lang)} {r.grade}</span>}</div>
          <p className="cluster-why"><Icon name={r.why.length ? 'alert' : 'check'} size={18} /> {whyLine(r, lang)}</p>
          <dl>
            <div><dt>{gs('members', lang)}</dt><dd>{r.members}</dd></div>
            <div><dt>{gs('last', lang)}</dt><dd>{r.lastDate ?? '–'}</dd></div>
            <div><dt>{gs('savings', lang)}</dt><dd>₹{inr(r.savings)}</dd></div>
            <div><dt>{gs('loansOut', lang)}</dt><dd>₹{inr(r.loansOut)}</dd></div>
          </dl>
          {!r.sample && r.id !== cur && <button className="mini" onClick={() => { chooseSlot(r.id); location.assign(location.pathname); }}>{gs('open', lang)}</button>}
        </li>)}
      </ul>
    </>}
  </section>;
}
