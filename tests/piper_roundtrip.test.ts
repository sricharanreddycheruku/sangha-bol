// Says real read-backs with each offline read-back voice, then hears them again with the offline voice pack.
// Runs a language only when VOICEPACK_DIR holds <lang>/model.int8.onnx, <lang>/vocab.txt and piper/<voice>.onnx
// (63-77 MB per voice, not in the repo). Synthetic: one voice model is checked by another, so it says how clear the
// words are, not how a member hears them.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { ctcDecode, melFeatures, MEL_BANDS, parseVocab, toModelRate } from '../src/voicepack/features';
import { phonemizer, synth, VOICES, type CreatePhonemize } from '../src/voicepack/piper';
import { say, t } from '../src/i18n';
import { pickText } from '../src/lang';
import { amountWords, spoken } from '../src/speechtest/numwords';
import { lev, parseNumber } from '../src/parser';
import type { Lang } from '../src/ledger';

const dir = process.env.VOICEPACK_DIR ?? '';
const model = (l: Lang) => join(dir, 'piper', VOICES[l]!.path.split('/').pop() + '.onnx');
const langs = (Object.keys(VOICES) as Lang[]).filter((l) => !!dir && existsSync(model(l)) && existsSync(join(dir, l, 'model.int8.onnx')));

const exp = { savings: 500, instalment: 1000, interest: 70, fine: 0 };
const AMOUNTS = [[2500, 1000, 70, 0], [500, 0, 0, 0], [300, 1000, 70, 0], [1200, 2000, 150, 50], [500, 1500, 45, 20]];
const NAMES: Partial<Record<Lang, string[]>> = {
  te: ['లక్ష్మి', 'సునీత', 'పద్మ', 'Lakshmi', 'రాధ'],
  bn: ['লক্ষ্মী', 'সুনীতা', 'পদ্মা', 'Lakshmi', 'রাধা'],
  gu: ['લક્ષ્મી', 'સુનીતા', 'પદ્મા', 'Lakshmi', 'રાધા'],
  kn: ['ಲಕ್ಷ್ಮಿ', 'ಸುನೀತಾ', 'ಪದ್ಮ', 'Lakshmi', 'ರಾಧಾ'],
  mr: ['लक्ष्मी', 'सुनीता', 'पद्मा', 'Lakshmi', 'राधा'],
  ta: ['லட்சுமி', 'சுனிதா', 'பத்மா', 'Lakshmi', 'ராதா'],
};
const FIELDS = ['savings', 'instalment', 'interest', 'fine'] as const;

/** Letter edits between two strings. */
function edits(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

const flat = (x: string) => x.replace(/[?,.!।\s]/g, '');

/**
 * Which amounts came back right. Telugu: each money word with its amount in words comes back whole. Where the voice
 * reads the digits itself, the number words heard after each money word must add up to the amount (app's parser).
 */
function heardRight(heard: string, l: Lang, values: number[]): boolean[] {
  if (amountWords(1, l) !== '1') return FIELDS.map((f, i) => flat(heard).includes(flat(t(f, l) + amountWords(values[i], l))));
  const toks = heard.split(/\s+/);
  let at = 0;
  return FIELDS.map((f) => {
    const w = t(f, l);
    const j = toks.findIndex((tok, i) => i >= at && lev(tok, w) <= Math.max(1, Math.floor(w.length / 4)));
    if (j < 0) return false;
    at = j + 1;
    const run: string[] = [];
    for (let i = j + 1; i < toks.length && parseNumber(toks[i]) !== null; i++) run.push(toks[i]);
    return run.length > 0 && parseNumber(run.join(' ')) === values[FIELDS.indexOf(f)];
  });
}

describe.runIf(langs.length)('offline read-back voices, heard back by the offline voice pack', () => {
  for (const l of langs) it(`says ${l} read-backs clearly enough to be heard back`, async () => {
    const v = VOICES[l]!;
    const base = join(createRequire(import.meta.url).resolve('@diffusionstudio/piper-wasm/build/piper_phonemize.js'), '..');
    const create = createRequire(import.meta.url)(join(base, 'piper_phonemize.js')) as CreatePhonemize;
    const buf = (f: string) => { const b = readFileSync(join(base, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
    const ids = await phonemizer(create, buf('piper_phonemize.wasm'), buf('piper_phonemize.data'));
    const voice = await ort.InferenceSession.create(readFileSync(model(l)));
    const ear = await ort.InferenceSession.create(readFileSync(join(dir, l, 'model.int8.onnx')));
    const vocab = parseVocab(readFileSync(join(dir, l, 'vocab.txt'), 'utf8'));
    let chars = 0, charsWrong = 0, amounts = 0, amountsRight = 0, audioS = 0, synthS = 0;
    // the voice adds a little randomness on purpose, so each line is said three times
    for (let k = 0; k < 15; k++) {
      const values = AMOUNTS[k % 5];
      const [savings, principal, interest, fine] = values;
      const text = spoken(pickText(say.readBack(NAMES[l]![k % 5], { savings, principal, interest, fine }, exp), l), l);
      const t0 = performance.now();
      const pcm = await synth(ort.Tensor as never, voice as never, ids(text, v.espeak), v);
      const synthMs = performance.now() - t0;
      audioS += pcm.length / v.rate; synthS += synthMs / 1000;
      const { data, frames, valid } = melFeatures(toModelRate(pcm, v.rate));
      const out = await ear.run({ audio_signal: new ort.Tensor('float32', data, [1, MEL_BANDS, frames]), length: new ort.Tensor('int64', BigInt64Array.of(BigInt(valid)), [1]) });
      const heard = ctcDecode(out.logprobs.data as Float32Array, out.logprobs.dims[1], vocab);
      // letters, only where every amount is already in words: the recogniser joins words freely, so spaces and stops
      // are left out before comparing
      if (!/\d/.test(text)) { chars += flat(text).length; charsWrong += edits(flat(text), flat(heard)); }
      heardRight(heard, l, values).forEach((ok, i) => { if (values[i] > 0) { amounts++; if (ok) amountsRight++; else console.log('  missed:', FIELDS[i], values[i]); } });
      console.log(`${(pcm.length / v.rate).toFixed(1)} s audio in ${Math.round(synthMs)} ms\n  said:  ${text}\n  heard: ${heard}`);
    }
    const letters = chars ? `, letters ${(100 * (1 - charsWrong / chars)).toFixed(1)}% right` : '';
    console.log(`round trip ${l}: amounts ${amountsRight}/${amounts}${letters}, ${audioS.toFixed(0)} s of speech made in ${synthS.toFixed(0)} s`);
    // Telugu has held 41/45 since the voice was added; a new voice ships only above 60%
    expect(amountsRight / amounts).toBeGreaterThanOrEqual(l === 'te' ? 0.8 : 0.6);
  }, 600000);
});
