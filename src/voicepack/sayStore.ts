// The offline read-back voice on the phone: a Piper voice model plus the espeak-ng files that turn text into sounds,
// kept in the same storage as the voice pack after one download. The model is pinned to one exact version.
import type { Lang } from '../ledger';
import phonemizeWasmUrl from '@diffusionstudio/piper-wasm/build/piper_phonemize.wasm?url';
import phonemizeDataUrl from '@diffusionstudio/piper-wasm/build/piper_phonemize.data?url';
import { VOICE_REPO, VOICES } from './piper';
import { CACHE, keep, packStorage, promoteDownloaded, WASM_BYTES, WASM_KEY, wasmUrl } from './store';

const PHON_WASM = '/__voice-pack/phonemize.wasm';
const PHON_DATA = '/__voice-pack/phonemize.data';
const voiceKey = (l: Lang) => `/__voice-pack/${l}/voice.onnx`;
const PHON_WASM_BYTES = 635212;
const PHON_DATA_BYTES = 18077249;

export const hasVoicePack = (l: Lang) => !!VOICES[l];
/** Megabytes downloaded for this language's voice: the model and, once for all languages, the sound rules. */
export const voiceMb = (l: Lang, runtimeStored = true, phonemizerStored = false) =>
  Math.round(((VOICES[l]?.bytes ?? 0) + (runtimeStored ? 0 : WASM_BYTES)
    + (phonemizerStored ? 0 : PHON_DATA_BYTES + PHON_WASM_BYTES)) / 1e6);

export async function voiceSharedReady(): Promise<{ runtime: boolean; phonemizer: boolean }> {
  try {
    const c = await caches.open(CACHE);
    const [runtime, wasm, data] = await Promise.all([c.match(WASM_KEY), c.match(PHON_WASM), c.match(PHON_DATA)]);
    return { runtime: !!runtime, phonemizer: !!wasm && !!data };
  } catch { return { runtime: false, phonemizer: false }; }
}

const ready = new Set<Lang>();
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());
export function onVoicePackChange(cb: () => void): () => void { subs.add(cb); return () => { subs.delete(cb); }; }
export const voicePackReady = (l: Lang) => hasVoicePack(l) && ready.has(l);

/** Looks in the phone's storage for downloaded read-back voices. */
export async function scanVoicePacks(): Promise<void> {
  if (!packStorage()) return;
  try {
    const c = await caches.open(CACHE);
    const base = !!(await c.match(WASM_KEY)) && !!(await c.match(PHON_WASM)) && !!(await c.match(PHON_DATA));
    for (const l of Object.keys(VOICES) as Lang[]) {
      const m = base && (await c.match(voiceKey(l)));
      if (m && Number(m.headers.get('X-Size')) === VOICES[l]!.bytes) ready.add(l); else ready.delete(l);
    }
  } catch { /* storage unavailable */ }
  changed();
}

/** Downloads this language's read-back voice; progress is 0..1. Throws when the download fails or is cut short. */
export async function downloadVoicePack(l: Lang, progress?: (f: number) => void): Promise<void> {
  const v = VOICES[l];
  if (!v) throw new Error('no voice');
  const c = await caches.open(CACHE);
  if (!(await c.match(WASM_KEY))) await keep(c, WASM_KEY, wasmUrl);
  if (!(await c.match(PHON_WASM))) await keep(c, PHON_WASM, phonemizeWasmUrl);
  if (!(await c.match(PHON_DATA))) await keep(c, PHON_DATA, phonemizeDataUrl);
  const tmp = voiceKey(l) + '.part';
  const got = await keep(c, tmp, VOICE_REPO + v.path + '.onnx', (n) => progress?.(Math.min(0.99, n / v.bytes)));
  if (got !== v.bytes) { await c.delete(tmp); throw new Error('download cut short'); }
  await promoteDownloaded(c, tmp, voiceKey(l), v.bytes);
  ready.add(l); changed();
  progress?.(1);
}

export async function removeVoicePack(l: Lang): Promise<void> {
  const c = await caches.open(CACHE);
  await Promise.all([c.delete(voiceKey(l)), c.delete(voiceKey(l) + '.part')]);
  ready.delete(l);
  // the sound rules serve every voice, so they go with the last one
  if (!ready.size) await Promise.all([c.delete(PHON_WASM), c.delete(PHON_DATA)]);
  changed();
}

/** The files the voice worker needs, read from the phone's storage. */
export async function voicePackFiles(l: Lang): Promise<{ model: ArrayBuffer; wasm: ArrayBuffer; phonWasm: ArrayBuffer; phonData: ArrayBuffer }> {
  const c = await caches.open(CACHE);
  const [m, w, pw, pd] = await Promise.all([c.match(voiceKey(l)), c.match(WASM_KEY), c.match(PHON_WASM), c.match(PHON_DATA)]);
  if (!m || !w || !pw || !pd) throw new Error('voice missing');
  return { model: await m.arrayBuffer(), wasm: await w.arrayBuffer(), phonWasm: await pw.arrayBuffer(), phonData: await pd.arrayBuffer() };
}
