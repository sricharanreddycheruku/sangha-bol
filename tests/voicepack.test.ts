import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ctcDecode, melFeatures, melFilters, MEL_BANDS, parseVocab, speechSpan, toModelRate } from '../src/voicepack/features';

// reference: NeMo's preprocessing run in NumPy on 0.6 s of a recorded Telugu prompt
const ref = JSON.parse(readFileSync(new URL('./voicepack/melref.json', import.meta.url), 'utf8')) as
  { pcm: number[]; frames: number; valid: number; feat: number[][]; fb_rows: number[][] };

describe('offline voice pack features', () => {
  it('mel filters match the reference', () => {
    const f = melFilters();
    [0, 1, 10, 100, 200, 256].forEach((k, i) => {
      for (let m = 0; m < MEL_BANDS; m++) expect(f[k * MEL_BANDS + m]).toBeCloseTo(ref.fb_rows[i][m], 5);
    });
  });

  it('features match the reference frame for frame', () => {
    const { data, frames, valid } = melFeatures(Float32Array.from(ref.pcm));
    expect(frames).toBe(ref.frames);
    expect(valid).toBe(ref.valid);
    let worst = 0;
    for (let m = 0; m < MEL_BANDS; m++) for (let t = 0; t < frames; t++) worst = Math.max(worst, Math.abs(data[m * frames + t] - ref.feat[m][t]));
    expect(worst).toBeLessThan(0.01);
  });

  it('resamples to 16 kHz', () => {
    const out = toModelRate(new Float32Array(48000).fill(0.5), 48000);
    expect(out.length).toBe(16000);
    expect(out[100]).toBeCloseTo(0.5, 6);
  });

  it('cuts long quiet around the speech to a short margin', () => {
    // one second of silence, half a second of tone, one second of silence
    const pcm = new Float32Array(40000);
    for (let i = 16000; i < 24000; i++) pcm[i] = 0.3 * Math.sin(i / 5);
    const out = toModelRate(pcm, 16000);
    expect(out.length).toBe(8000 + 2 * 1600);
    expect(Math.max(...out.subarray(1600, 9600).map(Math.abs))).toBeGreaterThan(0.2);
  });

  it('keeps the whole take when nothing stands out', () => {
    expect(speechSpan(new Float32Array(16000), 1600)).toEqual([0, 16000]);
  });

  it('decodes CTC pieces into words', () => {
    const vocab = parseVocab('<unk> 0\n▁ఎన్ 1\nని 2\n▁నెల 3\nలు 4\n<blk> 5\n');
    const path = [5, 1, 1, 5, 2, 5, 3, 4, 4, 5];
    const lp = new Float32Array(path.length * 6).fill(-10);
    path.forEach((k, t) => { lp[t * 6 + k] = 0; });
    expect(ctcDecode(lp, path.length, vocab)).toBe('ఎన్ని నెలలు');
  });
});
