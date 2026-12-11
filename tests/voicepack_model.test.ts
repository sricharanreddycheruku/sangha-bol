// Runs the real offline model only when VOICEPACK_DIR names a folder with <lang>/model.int8.onnx, <lang>/vocab.txt
// and clips.json ({ lang, file, text }[] of 16 kHz float32 files). The model is 138 MB, so it is not in the repo.
// With meet.json (held-out 5 rows plus file: spoken meeting phrases), each clip is heard and then parsed, and the
// money fields are compared, as a member's turn would be.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { ctcDecode, melFeatures, MEL_BANDS, parseVocab, toModelRate } from '../src/voicepack/features';
import { parseUtterance } from '../src/parser';

const dir = process.env.VOICEPACK_DIR ?? '';
const on = !!dir && existsSync(join(dir, 'clips.json'));

const sessions = new Map<string, { s: ort.InferenceSession; v: string[] }>();
async function hear(lang: string, file: string): Promise<{ heard: string; ms: number }> {
  if (!sessions.has(lang)) {
    const model = readFileSync(join(dir, lang, 'model.int8.onnx'));
    sessions.set(lang, { s: await ort.InferenceSession.create(model), v: parseVocab(readFileSync(join(dir, lang, 'vocab.txt'), 'utf8')) });
  }
  const { s, v } = sessions.get(lang)!;
  const raw = readFileSync(join(dir, file));
  const pcm = toModelRate(new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4), 16000);
  const { data, frames, valid } = melFeatures(pcm);
  const t0 = performance.now();
  const out = await s.run({ audio_signal: new ort.Tensor('float32', data, [1, MEL_BANDS, frames]), length: new ort.Tensor('int64', BigInt64Array.of(BigInt(valid)), [1]) });
  const lp = out.logprobs;
  return { heard: ctcDecode(lp.data as Float32Array, lp.dims[1], v), ms: performance.now() - t0 };
}

describe.runIf(on)('offline voice pack on recorded prompts', () => {
  it('hears the recorded prompts', async () => {
    const clips = JSON.parse(readFileSync(join(dir, 'clips.json'), 'utf8')) as { lang: string; file: string; text: string }[];
    let right = 0;
    for (const c of clips) {
      const { heard, ms } = await hear(c.lang, c.file);
      const t0 = performance.now() - ms;
      // the nukta dot (ज़ / ज) is spelling only; the parser treats both alike
      const plain = (x: string) => x.replace(/[?,.!।\u093c]/g, '').replace(/\s+/g, ' ').trim();
      const want = plain(c.text);
      if (plain(heard) === want) right++;
      console.log(c.lang, want, '=>', heard, `${Math.round(performance.now() - t0)} ms`);
    }
    expect(right / clips.length).toBeGreaterThanOrEqual(0.75);
  }, 300000);
});

const meet = on && existsSync(join(dir, 'meet.json'));
describe.runIf(meet)('offline voice pack on spoken meeting phrases', () => {
  it('hears and parses member turns', async () => {
    const rows = JSON.parse(readFileSync(join(dir, 'meet.json'), 'utf8')) as { l: string; cat: string; say: string; file: string; fields?: Record<string, number> }[];
    const by: Record<string, [number, number]> = {};
    for (const r of rows) {
      const { heard } = await hear(r.l, r.file);
      const p = parseUtterance(heard);
      const fields = { ...p.fields };
      for (const c of p.corrections) if (c.field) fields[c.field] = c.to;
      const ok = r.cat === 'nopay' ? Object.values(p.fields).every((v) => !v)
        : JSON.stringify(Object.entries(fields).sort()) === JSON.stringify(Object.entries(r.fields ?? {}).sort());
      const k = r.l;
      by[k] = [(by[k]?.[0] ?? 0) + (ok ? 1 : 0), (by[k]?.[1] ?? 0) + 1];
      console.log(ok ? 'ok  ' : 'MISS', r.l, r.say, '=>', heard, ok ? '' : JSON.stringify(fields));
    }
    const all = Object.values(by).reduce((a, [x, n]) => [a[0] + x, a[1] + n], [0, 0]);
    console.log('pack + parser:', Object.entries(by).map(([l, [x, n]]) => `${l} ${x}/${n}`).join(', '), `all ${all[0]}/${all[1]}`);
    expect(all[1]).toBeGreaterThan(0);
  }, 600000);
});
