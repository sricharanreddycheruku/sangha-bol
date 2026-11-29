// Counts-only speech evidence. Typed simulations, retries and human overrides
// are separate from first-attempt recognition; no names or transcripts leave here.
const engines = ['local','sarvam','browser','typed','unknown'];
export function speechEvidence(results, expected, simulation) {
  const seen = new Map();
  for (const row of results) {
    if (!row || !Number.isInteger(row.no) || row.no < 1 || row.no > expected) continue;
    if (!seen.has(row.no)) seen.set(row.no,row);
  }
  const rows=[...seen.values()];
  const real = rows.filter(r=>!simulation && r.engine!=='typed');
  const counts=Object.fromEntries(engines.map(e=>[e,0]));
  for (const r of rows) counts[simulation?'typed':engines.includes(r.engine)?r.engine:'unknown']++;
  const times=real.filter(r=>r.tries===1 && Number.isFinite(r.listenMs) && r.listenMs>=0).map(r=>r.listenMs).sort((a,b)=>a-b);
  const percentile=p=>times.length?Math.round(times[Math.ceil(p*times.length)-1]):null;
  return {
    expected, tried:rows.length, complete:rows.length===expected, mode:simulation?'typed simulation':'microphone',
    firstAttemptCorrect:rows.filter(r=>r.tries===1&&r.auto===true).length,
    realVoiceFirstAttemptCorrect:real.filter(r=>r.tries===1&&r.auto===true).length,
    realVoiceTried:real.length,
    finalCorrect:rows.filter(r=>(r.manual??r.auto)===true).length,
    retries:rows.filter(r=>r.tries>1).length,
    overrides:rows.filter(r=>typeof r.manual==='boolean').length,
    alternateOnly:rows.filter(r=>r.viaAlt===true).length,
    recognitionErrors:rows.filter(r=>!!r.error).length,
    engines:counts,
    latencySamples:times.length, medianMs:percentile(.5), p90Ms:percentile(.9)
  };
}
