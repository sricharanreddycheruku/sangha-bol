// Turns a recorded take into text with the offline voice pack.
import type { Lang } from '../ledger';
import { RATE, toModelRate } from './features';
import { hasPack, packReady } from './store';

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { ok(t: string): void; no(e: Error): void }>();

function ask(lang: Lang, pcm?: Float32Array): Promise<string> {
  if (!hasPack(lang) || !packReady(lang)) return Promise.reject(new Error('no pack'));
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; text?: string; error?: string }>) => {
      const w = waiting.get(e.data.id); waiting.delete(e.data.id);
      if (e.data.error !== undefined) w?.no(new Error(e.data.error)); else w?.ok(e.data.text ?? '');
    };
    worker.onerror = () => { waiting.forEach((w) => w.no(new Error('worker'))); waiting.clear(); warm.clear(); worker?.terminate(); worker = null; };
  }
  const id = ++seq;
  return new Promise((ok, no) => {
    waiting.set(id, { ok, no });
    worker!.postMessage(pcm ? { id, lang, pcm } : { id, lang }, pcm ? [pcm.buffer] : []);
  });
}

/** Loads the model ahead of the first take, so the first answer is not slow. */
const warm = new Map<Lang, Promise<boolean>>();
export function warmPack(lang: Lang): Promise<boolean> {
  if (!warm.has(lang)) warm.set(lang, ask(lang).then(() => true, () => { warm.delete(lang); return false; }));
  return warm.get(lang)!;
}

/** The words in a recorded take, heard on the phone with no internet. */
export async function packTranscribe(blob: Blob, lang: Lang): Promise<string> {
  // decoding in a 16 kHz context resamples the take to the model's rate
  const ctx = new OfflineAudioContext(1, RATE, RATE);
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  const ch = audio.numberOfChannels > 1
    ? audio.getChannelData(0).map((v, i) => (v + audio.getChannelData(1)[i]) / 2)
    : audio.getChannelData(0);
  return ask(lang, toModelRate(ch, audio.sampleRate));
}
