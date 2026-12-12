// WER and CER of the offline voice pack on public recordings (Google FLEURS test split, CC-BY-4.0).
// Usage: node scripts/pack-wer.mjs <packDir> <fleursDir> [out.json]
//   packDir has <lang>/model.int8.onnx and <lang>/vocab.txt; fleursDir has <lang>.json
//   ({ id, file, ref }[], 16 kHz float32 files, the first 30 test clips by id). No tuning, one pass.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import ts from 'typescript';

const featureSource = readFileSync(new URL('../src/voicepack/features.ts', import.meta.url), 'utf8');
const featureModule = ts.transpile(featureSource, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const features = await import('data:text/javascript;base64,' + Buffer.from(featureModule).toString('base64'));
const { ctcDecode, melFeatures, MEL_BANDS, parseVocab, toModelRate } = features;

const [packDir, dataDir, outFile] = process.argv.slice(2);
if (!packDir || !dataDir) { console.log('usage: node scripts/pack-wer.mjs <packDir> <fleursDir> [out.json]'); process.exit(2); }

// lowercase, drop punctuation and marks that are not letters/digits, collapse spaces
const norm = (s) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const edit = (a, b) => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
};
const median = (x) => { const s = [...x].sort((a, b) => a - b); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

const report = {};
const clips = [];
for (const lang of ['te', 'hi']) {
  const s = await ort.InferenceSession.create(readFileSync(join(packDir, lang, 'model.int8.onnx')));
  const vocab = parseVocab(readFileSync(join(packDir, lang, 'vocab.txt'), 'utf8'));
  const rows = JSON.parse(readFileSync(join(dataDir, lang + '.json'), 'utf8'));
  let we = 0, wn = 0, ce = 0, cn = 0;
  const secs = [];
  for (const r of rows) {
    const raw = readFileSync(r.file);
    const pcm = toModelRate(new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4), 16000);
    const t0 = performance.now();
    const { data, frames, valid } = melFeatures(pcm);
    const out = await s.run({ audio_signal: new ort.Tensor('float32', data, [1, MEL_BANDS, frames]), length: new ort.Tensor('int64', BigInt64Array.of(BigInt(valid)), [1]) });
    const hyp = ctcDecode(out.logprobs.data, out.logprobs.dims[1], vocab);
    secs.push((performance.now() - t0) / 1000);
    const h = norm(hyp), f = norm(r.ref);
    const hw = h ? h.split(' ') : [], rw = f.split(' ');
    we += edit(rw, hw); wn += rw.length;
    ce += edit([...f.replace(/ /g, '')], [...h.replace(/ /g, '')]); cn += [...f.replace(/ /g, '')].length;
    clips.push({ lang, id: r.id, ref: f, hyp: h, wordErr: edit(rw, hw), words: rw.length, sec: secs[secs.length - 1] });
  }
  report[lang] = { clips: rows.length, words: wn, wer: +(we / wn).toFixed(4), cer: +(ce / cn).toFixed(4), medianSecPerClip: +median(secs).toFixed(2), audioSecMedian: +median(rows.map((r) => r.sec)).toFixed(1) };
  console.log(lang, JSON.stringify(report[lang]));
}
if (outFile) writeFileSync(outFile, JSON.stringify({ report, clips }, null, 1));
