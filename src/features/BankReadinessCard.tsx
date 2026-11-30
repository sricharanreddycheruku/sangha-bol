import { bankReadiness, panchaHtml, panchaName, panchaSpoken, type PanchaReport } from './bankReady';
import { fs, say } from './strings';
import type { Entry, Group } from '../ledger';

/** Opens the print dialog for the report page without leaving the app. */
export function printHtml(html: string) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(f);
  const d = f.contentDocument;
  if (!d) { f.remove(); return; }
  d.open(); d.write(html); d.close();
  f.contentWindow?.addEventListener('afterprint', () => f.remove());
  f.contentWindow?.focus();
  f.contentWindow?.print();
}

/** The five Panchasutra checks with their numbers, a spoken-summary button and a print button. */
export function BankReadinessCard({ group, log, chainOk, lang, date, onSpeak }: {
  group: Group; log: Entry[]; chainOk: boolean; lang: string; date: string; onSpeak?: (text: string) => void;
}) {
  const r: PanchaReport = bankReadiness(group, log, chainOk, new Date(date));
  return (
    <section className="card rp-pancha" aria-label={say(fs.pTitle, lang)}>
      <div className="lbl">{say(fs.pTitle, lang)}</div>
      {r.checks.map((c) => (
        <div className="rp-prow" key={c.id}>
          <span>{say(panchaName(c.id), lang)}</span>
          <b className={c.pass ? 'rp-pok' : 'rp-pwarn'}>{say(c.pass ? fs.pPass : fs.pFail, lang)}</b>
        </div>
      ))}
      <p className="muted">{say(fs.pNote, lang)}</p>
      <div className="row">
        {onSpeak && <button className="secondary" onClick={() => onSpeak(panchaSpoken(r, lang))}>{panchaSpoken(r, lang).split('.')[0]}</button>}
        <button className="secondary" onClick={() => printHtml(panchaHtml(group, r, lang, date))}>{say(fs.print, lang)}</button>
      </div>
    </section>
  );
}
