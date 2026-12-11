// Asks the voice worker for read-back audio made on the phone, with no internet.
import type { Lang } from '../ledger';
import { voicePackReady } from './sayStore';

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { ok(a?: ArrayBuffer): void; no(e: Error): void }>();

function ask(lang: Lang, text?: string, slow = 1): Promise<ArrayBuffer | undefined> {
  if (!voicePackReady(lang)) return Promise.reject(new Error('no voice'));
  if (!worker) {
    worker = new Worker(new URL('./sayWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; audio?: ArrayBuffer; error?: string }>) => {
      const w = waiting.get(e.data.id); waiting.delete(e.data.id);
      if (e.data.error !== undefined) w?.no(new Error(e.data.error)); else w?.ok(e.data.audio);
    };
    worker.onerror = () => { waiting.forEach((w) => w.no(new Error('worker'))); waiting.clear(); warm.clear(); worker?.terminate(); worker = null; };
  }
  const id = ++seq;
  return new Promise((ok, no) => {
    waiting.set(id, { ok, no });
    worker!.postMessage({ id, lang, text, slow });
  });
}

/** Loads the voice ahead of the first read-back, so it starts sooner. */
const warm = new Map<Lang, Promise<boolean>>();
export function warmVoicePack(lang: Lang): Promise<boolean> {
  if (!warm.has(lang)) warm.set(lang, ask(lang).then(() => true, () => { warm.delete(lang); return false; }));
  return warm.get(lang)!;
}

/** WAV audio of the text in this language's offline voice; slow > 1 says it more slowly. */
export async function sayOffline(text: string, lang: Lang, slow = 1): Promise<Blob> {
  const a = await ask(lang, text, slow);
  if (!a) throw new Error('no audio');
  return new Blob([a], { type: 'audio/wav' });
}
