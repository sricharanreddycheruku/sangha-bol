// Makes the offline read-back voice away from the page, so the screen stays smooth while it speaks.
import * as ort from 'onnxruntime-web/wasm';
import createPhonemize from '@diffusionstudio/piper-wasm/build/piper_phonemize.js';
import { phonemizer, synth, VOICES, wav, type CreatePhonemize } from './piper';
import { voicePackFiles } from './sayStore';
import type { Lang } from '../ledger';

ort.env.wasm.numThreads = 1;
type Voice = { lang: Lang; session: ort.InferenceSession; ids: (text: string, voice: string) => number[] };
let loaded: Voice | null = null;

async function load(lang: Lang): Promise<Voice> {
  if (loaded?.lang === lang) return loaded;
  await loaded?.session.release().catch(() => {});
  loaded = null;
  const f = await voicePackFiles(lang);
  ort.env.wasm.wasmBinary = f.wasm;
  const ids = await phonemizer(createPhonemize as CreatePhonemize, f.phonWasm, f.phonData);
  const session = await ort.InferenceSession.create(new Uint8Array(f.model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  loaded = { lang, session, ids };
  return loaded;
}

async function say(lang: Lang, text: string, slow: number): Promise<ArrayBuffer> {
  const v = VOICES[lang]!;
  const { session, ids } = await load(lang);
  const pcm = await synth(ort.Tensor as never, session as never, ids(text, v.espeak), v, slow);
  return wav(pcm, v.rate);
}

// one request at a time: the model loads once and one sentence is made after another
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<{ id: number; lang: Lang; text?: string; slow?: number }>) => {
  const { id, lang, text, slow } = e.data;
  queue = queue.then(async () => {
    try {
      if (text === undefined) { await load(lang); (self as any).postMessage({ id }); return; }
      const audio = await say(lang, text, slow ?? 1);
      (self as any).postMessage({ id, audio }, [audio]);
    } catch (err) {
      (self as any).postMessage({ id, error: String((err as Error)?.message ?? err) });
    }
  });
};
