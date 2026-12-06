import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { Lang } from '../ledger';
import type { PrintDoc } from '../reports/printDocs';
import { bi, ps } from './printStrings';
import './printsheet.css';

const sign = (lang: Lang) => (['president', 'secretary', 'treasurer'] as const).map((k) => bi(ps(k, lang), ps(k, 'en'), lang));

/** One clean A4 document. It stays hidden on screen and is the only thing shown when printing. */
export function PrintSheet({ doc, lang }: { doc: PrintDoc; lang: Lang }) {
  return (
    <article className={'psheet ps-' + doc.kind} lang={lang}>
      <header>
        <h1>{doc.title}</h1>
        <dl className="ps-meta">{doc.meta.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}<div><dt>{bi(ps('checkCode', lang), ps('checkCode', 'en'), lang)}</dt><dd><code>{doc.code}</code></dd></div></dl>
      </header>
      {doc.note && <p className="ps-note">{doc.note}</p>}
      {doc.blocks.map((b, i) => b.type === 'table' ? (
        <table key={i} className="ps-table">
          <thead><tr>{b.head.map((h, j) => <th key={j}>{h}</th>)}</tr></thead>
          <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
          {b.foot && <tfoot><tr>{b.foot.map((c, k) => <th key={k}>{c}</th>)}</tr></tfoot>}
        </table>
      ) : (
        <section key={i} className="ps-text">{b.heading && <h2>{b.heading}</h2>}{b.lines.map((l, j) => <p key={j}>{l}</p>)}</section>
      ))}
      <div className="ps-sign">{sign(lang).map((s) => <div key={s}><span /><b>{s}</b></div>)}</div>
      <footer className="ps-foot">{bi(ps('checkCode', lang), ps('checkCode', 'en'), lang)}: <code>{doc.code}</code> · {doc.meta[0]?.[1]}</footer>
    </article>
  );
}

/** Draws the document into the page and opens the print dialog; the screen comes back when printing ends. */
export function printDoc(doc: PrintDoc, lang: Lang) {
  document.getElementById('printdoc')?.remove();
  const host = document.createElement('div');
  host.id = 'printdoc';
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() => root.render(<PrintSheet doc={doc} lang={lang} />));
  document.body.dataset.print = 'doc';
  const done = () => { window.removeEventListener('afterprint', done); delete document.body.dataset.print; root.unmount(); host.remove(); };
  window.addEventListener('afterprint', done);
  window.print();
}
