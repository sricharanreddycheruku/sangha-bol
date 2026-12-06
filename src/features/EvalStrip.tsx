import { useEffect, useState } from 'react';
import { ABOUT_FACTS } from '../about';
import { loadCorpus, runEval, sliceOf, type EvalResult } from './corpusEval';
import { more } from './moreStrings';

/** Re-runs a slice of the phrase corpus through the rules parser here and now, and shows what it got. */
export function EvalStrip({ lang }: { lang: string }) {
  const [r, setR] = useState<EvalResult | null>(null);
  useEffect(() => { loadCorpus().then((c) => setR(runEval(sliceOf(c, ABOUT_FACTS.evalStep)))).catch(() => setR(null)); }, []);
  return (
    <div className="card abt evalstrip" role="status">
      <h2>{more('evalTitle', lang)}</h2>
      <p><b data-eval>{r ? more('evalLine', lang, { n: r.understood, m: r.total, w: r.wrong }) : more('evalRun', lang)}</b></p>
      <p className="muted">{more('evalNote', lang)}</p>
    </div>
  );
}
