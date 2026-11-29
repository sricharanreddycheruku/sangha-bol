import { useEffect, useRef, useState } from 'react';
import type { MeetingView } from '../ledger';
import { SIM, type Ctx } from '../app/ctx';
import { speechIn, micPath, type SpeechError } from '../speech';
import { putKV } from '../store';
import { PHRASES } from '../speechtest/phrases';
import { speechEvidence } from '../speechtest/evidence.mjs';
import { localOnly } from '../local-speech.mjs';
import { evaluate, override, tally, toCsv, understood, unheard, type Meta, type Result } from '../speechtest/results';
import { stx, type StKey } from '../speechtest/strings';
import { str } from './strings';
import '../speechtest/speechtest.css';

const ERROR_TEXT: Record<SpeechError, StKey> = { 'no-speech': 'nothing', other: 'nothing', network: 'needNet', 'not-allowed': 'micBlocked', unsupported: 'noSupport' };

const isChrome = () => /Chrome\//.test(navigator.userAgent) && !/Edg\/|OPR\//.test(navigator.userAgent);

export default function SpeechTest({ ctx, onBack }: { ctx: Ctx; meetings?: MeetingView[]; onBack(): void }) {
  const lang = ctx.lang;
  const tx = (k: StKey, v?: Record<string, string | number>) => stx(k, lang, v);
  // -1 is the start page, 0..8 are the phrases, 9 is the tally
  const [step, setStep] = useState(-1);
  const [results, setResults] = useState<(Result | undefined)[]>([]);
  const [who, setWho] = useState({ tester: '', phone: '' });
  const [listening, setListening] = useState(false);
  const [live, setLive] = useState('');
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<SpeechError | null>(null);
  // listens used for this phrase: a phrase that took more than one is not a first-try success
  const attempts = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<Result['engine']>('unknown');

  useEffect(() => () => speechIn.stop(), []);
  useEffect(() => { if (listening && SIM) inputRef.current?.focus(); }, [listening]);

  const meta = (): Meta => ({ ...who, chrome: isChrome(), sim: SIM, at: new Date().toISOString() });
  const save = (rs: (Result | undefined)[]) => { putKV('speechtest', { ...meta(), results: rs }).catch(() => {}); };
  const put = (r: Result) => setResults((prev) => { const next = [...prev]; next[r.no - 1] = r; save(next); return next; });

  const listen = () => {
    const no = step + 1;
    attempts.current += 1;
    const tries = attempts.current;
    const engine: Result['engine'] = SIM ? 'typed' : localOnly() ? 'local' : micPath();
    engineRef.current = engine;
    setProblem(null); setLive(''); setTyped(''); setListening(true);
    const t0 = performance.now();
    speechIn.start('te', {
      // typed answers have no listening or understanding time to report
      onResult: (alts) => put({ ...evaluate(no, alts, SIM ? null : performance.now() - t0, tries), engine }),
      onError: (e) => setProblem(e),
      onInterim: setLive,
      onEnd: () => { setListening(false); setLive(''); },
    });
  };

  const go = (n: number) => { attempts.current = 0; speechIn.stop(); setListening(false); setProblem(null); setStep(n); };
  const csv = () => toCsv(results, meta());
  const fileName = () => `speech-test-${(who.tester || 'tester').toLowerCase().replace(/\W+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([csv()], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = fileName(); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const anonymousDownload = () => {
    const payload = { schema: 'sangha-speech-evidence-v1', language: 'te', ...speechEvidence(results, PHRASES.length, SIM) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'}));
    const a = document.createElement('a'); a.href = url; a.download = 'sangha-speech-evidence.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const file = () => new File([csv()], fileName(), { type: 'text/csv' });
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file()] });
  const share = () => navigator.share({ files: [file()], title: str('speechTest', lang) }).catch(() => {});

  const back = <button className="back" onClick={onBack}>← {str('back', lang)}</button>;

  if (step < 0) {
    return (
      <section className="st">
        {back}
        <h1>{str('speechTest', lang)}</h1>
        <p className="st-intro">{tx('intro')}</p>
        <p className="muted">{tx('evidencePrivacy')}</p>
        <label className="st-field">{tx('tester')}<input value={who.tester} onChange={(e) => setWho({ ...who, tester: e.target.value })} autoComplete="off" /></label>
        <label className="st-field">{tx('phone')}<input value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} autoComplete="off" /></label>
        {SIM && <p className="st-sim">{tx('simNote')}</p>}
        <button className="st-main" onClick={() => go(0)}>{tx('begin')}</button>
      </section>
    );
  }

  if (step >= PHRASES.length) {
    const t = tally(results);
    const evidence = speechEvidence(results, PHRASES.length, SIM);
    return (
      <section className="st">
        {back}
        <h1>{tx('resultsTitle')}</h1>
        <p className="st-note">{tx('evidenceMode')}: {tx(SIM ? 'evidenceTyped' : 'evidenceVoice')}</p>
        <p className="st-tally" data-testid="tally">{tx('tally', { ok: t.ok, n: t.tried })}</p>
        <p className="st-note" data-testid="tally-detail">{str('afterCheck', lang)}: {t.final}/{t.tried} · {str('triesNote', lang)}: {t.retried} · {str('overridesN', lang)}: {t.overrides}</p>
        <ul className="st-list">
          {results.map((r) => r && (
            <li key={r.no} className={understood(r) ? 'st-ok' : 'st-miss'}>
              <span className="st-mark">{understood(r) ? '✓' : '✗'}</span>
              <span className="st-phrase">{r.no}. {PHRASES[r.no - 1].text}</span>
              <span className="st-heard">{r.heard || tx('nothing')}</span>
              {r.viaAlt && !understood(r) && <span className="st-alt">{tx('workedOther')}</span>}
            </li>
          ))}
        </ul>
        {t.tried === PHRASES.length && t.ok === PHRASES.length && <p className="st-note">{tx('allGood')}</p>}
        <div className="st-row">
          <button className="st-main" onClick={download}>{tx('csv')}</button>
          {canShare && <button className="st-second" onClick={share}>{tx('share')}</button>}
        </div>
        <p className="muted">{tx('evidenceLatency')}: {evidence.medianMs === null ? tx('evidenceNoLatency') : `p50 ${evidence.medianMs} ms · p90 ${evidence.p90Ms} ms (n=${evidence.latencySamples})`}</p>
        <button className="st-second" onClick={anonymousDownload}>{tx('evidenceAggregate')}</button>
        <button className="st-link" onClick={() => { setResults([]); go(-1); }}>{tx('again')}</button>
      </section>
    );
  }

  const p = PHRASES[step];
  const r = results[step];
  const last = step === PHRASES.length - 1;
  return (
    <section className="st">
      {back}
      <p className="st-count">{tx('phraseOf', { n: step + 1, total: PHRASES.length })}</p>
      <div className="st-bar"><span style={{ width: `${(step / PHRASES.length) * 100}%` }} /></div>
      <p className="st-lbl">{tx('sayThis')}</p>
      <p className="st-say" lang="te">{p.text}</p>

      {!r && (
        <>
          {!listening && <button className="st-mic" onClick={listen}>{tx('tapMic')}</button>}
          {listening && (
            <div className="st-live" aria-live="polite">
              <p className="st-listening">{tx('listening')}</p>
              {!SIM && <p className="st-words">{live}</p>}
              {SIM && (
                <form onSubmit={(e) => { e.preventDefault(); speechIn.simulate(typed); }}>
                  <input ref={inputRef} className="st-type" value={typed} onChange={(e) => setTyped(e.target.value)} lang="te" aria-label={tx('simNote')} />
                  <button className="st-main" type="submit">{tx('enter')}</button>
                </form>
              )}
            </div>
          )}
          {problem && !listening && (
            <div className="st-problem" role="alert">
              <p>{tx(ERROR_TEXT[problem])}</p>
              <div className="st-row">
                <button className="st-main" onClick={listen}>{tx('retry')}</button>
                <button className="st-second" onClick={() => { put({ ...unheard(p.no, problem, attempts.current), engine: engineRef.current }); setProblem(null); }}>{tx('countMiss')}</button>
              </div>
            </div>
          )}
        </>
      )}

      {r && (
        <div className="st-result">
          <p className="st-lbl">{tx('heardIs')}</p>
          <p className="st-heardbig" lang="te">{r.heard || tx('nothing')}</p>
          {r.alts.length > 0 && <p className="st-others">{tx('otherGuesses')}: {r.alts.join(' | ')}</p>}
          <p className={understood(r) ? 'st-verdict st-ok' : 'st-verdict st-miss'} data-testid="verdict">
            <span className="st-mark">{understood(r) ? '✓' : '✗'}</span> {understood(r) ? tx('passed') : tx('failed')}
          </p>
          <p className="st-lbl">{tx('changeIt')}</p>
          <div className="st-row" role="group">
            <button className={understood(r) ? 'st-pick on' : 'st-pick'} aria-pressed={understood(r)} onClick={() => put(override(r, true))}>✓ {tx('passed')}</button>
            <button className={!understood(r) ? 'st-pick on' : 'st-pick'} aria-pressed={!understood(r)} onClick={() => put(override(r, false))}>✗ {tx('failed')}</button>
          </div>
          <button className="st-main" onClick={() => go(step + 1)}>{last ? tx('finish') : tx('next')}</button>
        </div>
      )}
    </section>
  );
}
