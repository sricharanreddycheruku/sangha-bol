// Runs the offline speech model away from the page, so the screen stays smooth while it listens.
import * as ort from 'onnxruntime-web/wasm';
import { ctcDecode, MEL_BANDS, melFeatures, parseVocab } from './features';
import { packFiles, type PackLang } from './store';

ort.env.wasm.numThreads = 1;
let loaded: { lang: PackLang; session: ort.InferenceSession; vocab: string[] } | null = null;

async function load(lang: PackLang) {
  if (loaded?.lang === lang) return loaded;
  await loaded?.session.release().catch(() => {});
  loaded = null;
  const f = await packFiles(lang);
  ort.env.wasm.wasmBinary = f.wasm;
  const session = await ort.InferenceSession.create(new Uint8Array(f.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  loaded = { lang, session, vocab: parseVocab(f.vocab) };
  return loaded;
}

async function hear(lang: PackLang, pcm: Float32Array): Promise<string> {
  const { session, vocab } = await load(lang);
  const { data, frames, valid } = melFeatures(pcm);
  const out = await session.run({
    audio_signal: new ort.Tensor('float32', data, [1, MEL_BANDS, frames]),
    length: new ort.Tensor('int64', BigInt64Array.of(BigInt(valid)), [1]),
  });
  const lp = out.logprobs;
  return ctcDecode(lp.data as Float32Array, lp.dims[1], vocab);
}

self.onmessage = async (e: MessageEvent<{ id: number; lang: PackLang; pcm?: Float32Array }>) => {
  const { id, lang, pcm } = e.data;
  try {
    const text = pcm ? await hear(lang, pcm) : (await load(lang), '');
    (self as any).postMessage({ id, text });
  } catch (err) {
    (self as any).postMessage({ id, error: String((err as Error)?.message ?? err) });
  }
};
