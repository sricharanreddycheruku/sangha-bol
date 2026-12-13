import { useEffect, useRef, useState } from 'react';
import { aloud } from '../app/prefs';
import { type MeetingView, toCSV, cashView, replay } from '../ledger';
import { hasCmd, matchName } from '../parser';
import { t, say, inr, quoted } from '../i18n';
import { params, type Ctx } from '../app/ctx';
import { Dock, Empty, showAboveDock } from '../app/ui';
import { Icon } from '../app/icons';
import Passbook from './Passbook';
import { SyncPanel } from '../app/SyncPanel';
import { minutes } from '../reports/minutes';
import { checkReceipt, receiptCode, sealCode, type ReceiptResult } from '../reports/receipts';
import { rt, rtf } from '../reports/strings';
import { CountedNote } from '../reports/CashCount';
import { str, receiptKey } from './strings';
import { receiptSpeech } from '../features/voiceReceipt';
import { ReceiptShareButton } from '../features/ReceiptShareButton';
import { ReminderList } from '../features/ReminderList';
import { ui } from '../app/uiStrings';
import { PhonePending } from '../features/PhonePending';

export default function Records({ ctx, meetings, chainOk, covered, verify }: { ctx: Ctx; meetings: MeetingView[]; chainOk: boolean; covered: boolean; verify(): Promise<boolean> }) {
  const { group, lang, members, log } = ctx;
  const forced = params.get('member');
  const [pb, setPb] = useState<string | null>(ctx.pbStart?.id ?? (forced ? group.members.find((m) => m.name.toLowerCase() === forced.toLowerCase())?.id ?? null : null));
  const [sel, setSel] = useState<string | null>(ctx.recSel ?? meetings.filter((m) => m.locked).at(-1)?.id ?? meetings.at(-1)?.id ?? null);
  const [msg, setMsg] = useState(ctx.pbStart && !ctx.pbStart.id ? str('whoBalance', ctx.lang) : '');
  const M = meetings.find((m) => m.id === sel);
  const seal = M?.locked ? sealCode(log, M.id) : '';
  const [code, setCode] = useState('');
  const [rc, setRc] = useState<ReceiptResult | null>(null);
  const [showEn, setShowEn] = useState(false);
  // the result sits low on phone or in the side column on laptop: bring it into view and focus it
  const rcRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const pbHeadRef = useRef<HTMLHeadingElement>(null);
  const datesRef = useRef<HTMLDivElement>(null);
  // the chosen date moves to the front of the row, so the row scrolls back to show it
  useEffect(() => { const r = datesRef.current; if (r) r.scrollLeft = 0; }, [sel]);
  useEffect(() => {
    if (rc && rcRef.current) {
      rcRef.current.scrollIntoView({ block: 'center' });
      showAboveDock(rcRef.current);
      rcRef.current.focus({ preventScroll: true });
    }
  }, [rc]);
  const nameOf = (id: string | null) => group.members.find((m) => m.id === id)?.name ?? '';

  const readPb = (id: string) => { const m = group.members.find((x) => x.id === id)!; const s = members[id]; ctx.speakT(aloud(say.balance(m.name, s.savingsTotal, s.loanOutstanding))); };
  useEffect(() => { if (ctx.pbStart?.id) readPb(ctx.pbStart.id); else if (ctx.pbStart) ctx.speakT({ te: str('whoBalance', 'te'), hi: str('whoBalance', 'hi'), en: str('whoBalance', 'en') }); }, []);
  const base = () => `${group.name.replace(/\s+/g, '_')}_${M!.date}`;
  const save = (f: File) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); URL.revokeObjectURL(a.href); };
  // one file per tap, so the browser does not block a second download; saving to the phone needs no network
  const csvFile = async () => new File([toCSV(group, M!, await verify(), seal)], base() + '.csv', { type: 'text/csv' });
  const download = async () => { if (M) save(await csvFile()); };
  const share = async () => {
    if (!M) return;
    const csv = await csvFile();
    try {
      if (navigator.canShare?.({ files: [csv] })) { await navigator.share({ files: [csv], title: base() }); return; }
    } catch { /* cancelled */ }
    save(csv);
  };
  const backup = async () => {
    if (!M) return;
    const ok = await verify();
    save(new File([JSON.stringify({ group, log, chainOk: ok }, null, 1)], base() + '.json', { type: 'application/json' }));
  };

  const onResult = (alts: string[]) => {
    const a = alts.join(' ');
    if (hasCmd(a, 'sendfile')) { share(); return; }
    const r = matchName(a, group.members.map((m) => m.name));
    if (r.best) { const id = group.members.find((m) => m.name === r.best)!.id; setPb(id); readPb(id); }
    // no name in it: a page asked for in other words goes to the AI, which opens it
    else if (r.close.length || !ctx.understand(alts[0] ?? '', { screen: 'records' }, () => ctx.speakT(say.closest(r.close)))) { setMsg(r.close.join(', ')); ctx.speakT(say.closest(r.close)); }
  };

  const runReceiptCheck = async (c: string) => {
    setCode(c);
    setRc(await checkReceipt(log, c));
  };

  ctx.subBack.current = pb ? () => { setPb(null); return true; } : null;
  if (pb) {
    return (
      <Passbook ctx={ctx} meetings={meetings} id={pb} chainOk={chainOk} onBack={() => setPb(null)} onSelect={(id) => setPb(id)}
        onCheckReceipt={(c) => { setPb(null); runReceiptCheck(c); }} />
    );
  }

  return (
    <section className="screen two">
      <div className="pane">
        <div className="innav">
          <button className="back" aria-label={t('home', lang)} onClick={() => ctx.go('home')}><Icon name="back" size={18} /> {t('home', lang)}</button>
          <h1>{t('records', lang)}</h1>
          <button className="mini" aria-label={rt('title', lang)} onClick={() => ctx.go('reports')}><Icon name="chart" size={16} /> {rt('title', lang)} <Icon name="fwd" size={16} /></button>
        </div>
        {meetings.length === 0 && <Empty icon="book" text={str('emptyPast', lang)} />}
        <div className="row wrap" ref={datesRef}>{meetings.map((x) => <button key={x.id} className={'pill' + (x.id === sel ? ' on' : '')} aria-pressed={x.id === sel} onClick={() => setSel(x.id)}>{x.date}{x.locked ? <Icon name="lock" size={14} /> : ' …'}</button>)}</div>
        <div className="row phone">
          <button type="button" className="mini" onClick={() => { codeRef.current?.scrollIntoView({ block: 'center' }); codeRef.current?.focus(); }}><Icon name="receipt" size={16} /> {str('receiptTitle', lang)}</button>
          <button type="button" className="mini" onClick={() => { pbHeadRef.current?.scrollIntoView({ block: 'start' }); pbHeadRef.current?.focus({ preventScroll: true }); }}><Icon name="book" size={16} /> {t('passbook', lang)}</button>
        </div>
        {M && (
          <>
            <div className={'cashbox' + (cashView(M.totals.cash).withdraw ? ' out' : '')}><div className="lbl">{t(cashView(M.totals.cash).withdraw ? 'withdraw' : 'cash',
              lang)}</div><div className="num">₹{inr(cashView(M.totals.cash).amount)}</div></div>
            <CountedNote M={M} lang={lang} />
            {seal && (
              <div className="card seal" role="status">
                <div className="lbl">{ui('sealTitle', lang)}</div>
                <code className="sealcode">{seal}</code>
                <p className="muted">{ui('sealHint', lang)}</p>
              </div>
            )}
            <button className="primary" aria-label={str('downloadCsv', lang)} onClick={download}><Icon name="download" /> {str('downloadCsv', lang)}</button>
            <div className="row">
              <button className="secondary" aria-label={t('sendFile', lang)} onClick={share}><Icon name="share" /> {t('sendFile', lang)} (CSV)</button>
              <button className="secondary" aria-label={t('jsonBackup', lang)} onClick={backup}><Icon name="save" /> {t('jsonBackup', lang)}</button>
            </div>
            <h2>{t('minutes', lang)}</h2>
            <p className="minutes">{minutes(group, M, lang, chainOk, seal)}</p>
            {(() => {
              // loans left as they stood when this meeting ended, less what it gave, so the receipt counts each loan once
              const end = log.map((e) => e.meetingId).lastIndexOf(M.id);
              const after = replay(group, log.slice(0, end + 1)).members;
              const rows = group.members.map((m) => {
                const given = M.loans.filter((l) => l.member === m.id && l.values.decision === 'given').reduce((a, l) => a + Number(l.values.amount), 0);
                return { m, text: receiptSpeech(group, M, m.id, Math.max(0, (after[m.id]?.loanOutstanding ?? 0) - given), lang) };
              }).filter((x) => x.text);
              return rows.length > 0 && (
                <details className="sendrc">
                  <summary>{ui('voiceReceipts', lang)} ({rows.length})</summary>
                  {rows.map(({ m, text }) => (
                    <div key={m.id} className="vrrow"><span>{m.name}</span><ReceiptShareButton text={text!} title={`${group.name} ${M.date}`} lang={lang} /></div>
                  ))}
                </details>
              );
            })()}
            <details className="sendrc">
              <summary>{ui('remindTitle', lang)}</summary>
              <p className="muted">{ui('remindHint', lang)}</p>
              <ReminderList group={group} log={log} meetingId={M.id} lang={lang} phones={group.phones} />
            </details>
            {lang !== 'en' && (
              <>
                <button type="button" className="mini" aria-expanded={showEn} onClick={() => setShowEn(!showEn)}>
                  {rt(showEn ? 'hideEnglish' : 'showEnglish', lang)}
                </button>
                {showEn && <p className="minutes" lang="en">{minutes(group, M, 'en', chainOk, seal)}</p>}
              </>
            )}
          </>
        )}
      </div>
      <aside className="side always">
        {msg && <div className="note" role="status">{msg}</div>}
        <PhonePending ctx={ctx} />
        <h2>{str('receiptTitle', lang)}</h2>
        <p className="muted rchint">{rt('receiptCheckHelp', lang)}</p>
        <form className="rccheck" onSubmit={async (e) => { e.preventDefault(); setRc(await checkReceipt(log, code)); }}>
          <input ref={codeRef} id="rccode" aria-label={str('receiptTitle', lang)} placeholder={str('receiptHolder', lang)} value={code} maxLength={12} autoCapitalize="characters" autoComplete="off"
            onFocus={(e) => e.target.scrollIntoView({ block: 'center' })} onChange={(e) => { setCode(e.target.value); setRc(null); }} />
          <button className="mini" aria-label={str('checkIt', lang)}>{str('checkIt', lang)}</button>
        </form>
        {rc && <div ref={rcRef} tabIndex={-1}><ReceiptNote r={rc} lang={lang} openNot={!covered && log.some((e) => e.type === 'start')} name={nameOf(rc.status === 'unknown' ? null : rc.entry.member)} /></div>}
        <h2 id="pbhead" ref={pbHeadRef} tabIndex={-1}>{t('passbook', lang)}</h2>
        <div className="namegrid">{group.members.map((m) => {
          const ms = members[m.id];
          return (
            <button key={m.id} className="pill pbtile" onClick={() => setPb(m.id)}>
              <span className="pbname">{m.name}</span><span className="sr-only">, {t('savingsTotal', lang)}</span>
              <small className="pbmoney">₹{inr(ms.savingsTotal)}</small>{ms.loanOutstanding > 0 && <small className="pbloan">{t('loanLeft', lang)} ₹{inr(ms.loanOutstanding)}</small>}
            </button>
          );
        })}</div>
        <SyncPanel lang={lang} />
      </aside>
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)}
        hint={group.members[0]?.name ? `“${group.members[0].name} ${lang === 'en' ? t('passbook', lang).toLowerCase() : t('passbook', lang)}”` : quoted('passbook', lang)} />
    </section>
  );
}

function ReceiptNote({ r, lang, name, openNot }: { r: ReceiptResult; lang: Ctx['lang']; name: string; openNot: boolean }) {
  if (r.status === 'unknown') return <div className="note bad" role="alert">{str('receiptUnknown', lang)}</div>;
  if (r.status === 'changed') return <div className="note bad" role="alert">{r.entry.type === 'close' ? ui('sealChanged', lang, { date: r.date }) : str('receiptChanged', lang)}</div>;
  if (r.status === 'ok' && r.entry.type === 'close') return <div className={r.chainIntact ? 'note' : 'note warn'} role="status">{ui('sealOk', lang, { date: r.date })}</div>;
  if (r.status === 'replaced') return <div className="note" role="status">{str('receiptReplaced', lang, { name, date: r.date, code: receiptCode(r.by) })}</div>;
  const v = r.entry.values as Record<string, number>;
  return (
    <div className={r.chainIntact ? 'note' : 'note warn'} role="status">
      {r.entry.type === 'loan'
        ? rtf(r.chainIntact ? 'loanReceiptOk' : 'loanReceiptMatch', lang, { name, date: r.date, a: inr(Number(v.amount)), m: Number(v.months) })
        : str(receiptKey(r.chainIntact), lang, { name, date: r.date, s: inr(v.savings), p: inr(v.principal), i: inr(v.interest), f: inr(v.fine) })}
      {!r.chainIntact && <div className="bad">{str('receiptElsewhere', lang)}</div>}
      {r.chainIntact && openNot && <div className="muted">{str('receiptOpenNot', lang)}</div>}
    </div>
  );
}
