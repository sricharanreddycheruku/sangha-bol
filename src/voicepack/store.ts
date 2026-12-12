// The offline voice pack: AI4Bharat IndicConformer (MIT licence), one 138 MB speech model per Indian language, kept
// on the phone after one download so the mic works with no internet. Each file is pinned to one exact version.
import type { Lang } from '../ledger';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
export { wasmUrl };

export type PackLang = Exclude<Lang, 'en'>;
export const MODEL_BYTES = 137677313;
export const WASM_BYTES = 14848852;
export const WASM_KEY = '/__voice-pack/runtime.wasm';
export const packMb = (runtimeStored = false) => Math.round((MODEL_BYTES + (runtimeStored ? 0 : WASM_BYTES)) / 1e6);

// Hugging Face repo name and the commit each file is pinned to
const REVISION: Record<PackLang, [string, string]> = {
  te: ['te', 'd952dec2a1d256a1569cdfc9a9615cba05a1a2e3'],
  hi: ['hi', '8960b8611af5b8c375d442d52907360176410c8b'],
  bn: ['bn', '46053d8f1c1b1ed12eb1b34f3f7ccf8512fb08b1'],
  mr: ['mr', 'b738dbf822f12c57ae8d9ea46c9fa9a52f977060'],
  ta: ['ta', '10e43940d12106763c3aebe1922b70d37fc0c6fd'],
  kn: ['kn', '55b6f618ade2fc7cf8127f1c6778ea069961fb8c'],
  ml: ['ml', 'e3c79c0a33835432119fd27bf7d53a40138a6401'],
  gu: ['gu', '2042e7df6f2cbcffc4c1046b2122da77ad5d8ceb'],
  od: ['or', 'd22557deb8610706dcd841b10ff5edeab9ec4b64'],
};

export const hasPack = (l: Lang): l is PackLang => l in REVISION;
const base = (l: PackLang) => `https://huggingface.co/OpenVoiceOS/ai4bharat-indicconformer-${REVISION[l][0]}-onnx/resolve/${REVISION[l][1]}/`;
const modelKey = (l: PackLang) => `/__voice-pack/${l}/model.onnx`;
const vocabKey = (l: PackLang) => `/__voice-pack/${l}/vocab.txt`;

// not "sangha-bol-v…": the service worker deletes old app caches that start with that
export const CACHE = 'sb-voice-pack-1';
export const packStorage = () => typeof caches !== 'undefined' && typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined';

// which languages are on this phone, known at once for the mic's choice
const ready = new Set<PackLang>();
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());
export function onPackChange(cb: () => void): () => void { subs.add(cb); return () => { subs.delete(cb); }; }
export const packReady = (l: Lang) => hasPack(l) && ready.has(l);

/** Looks in the phone's storage for downloaded packs. */
export async function scanPacks(): Promise<void> {
  if (!packStorage()) return;
  try {
    const c = await caches.open(CACHE);
    const runtime = !!(await c.match(WASM_KEY));
    for (const l of Object.keys(REVISION) as PackLang[]) {
      const m = runtime && (await c.match(modelKey(l)));
      const ok = !!m && Number(m.headers.get('X-Size')) === MODEL_BYTES && !!(await c.match(vocabKey(l)));
      if (ok) ready.add(l); else ready.delete(l);
    }
  } catch { /* storage unavailable */ }
  changed();
}

export async function keep(c: Cache, key: string, url: string, onBytes?: (n: number) => void): Promise<number> {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok || !res.body) throw new Error('download ' + res.status);
  let n = 0;
  const counted = res.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) { n += chunk.byteLength; onBytes?.(n); ctl.enqueue(chunk); },
  }));
  // the body is streamed straight into storage, so the phone never holds the whole file in memory
  await c.put(key, new Response(counted, { headers: { 'Content-Type': res.headers.get('Content-Type') ?? 'application/octet-stream' } }));
  return n;
}

export async function promoteDownloaded(c: Cache, tempKey: string, finalKey: string, size: number): Promise<void> {
  const part = await c.match(tempKey);
  if (!part) throw new Error('storage');
  await c.delete(tempKey);
  await c.delete(finalKey);
  try { await c.put(finalKey, new Response(part.body, { headers: { 'X-Size': String(size) } })); }
  catch (e) { await c.delete(finalKey); throw e; }
}

/** Downloads this language's pack; progress is 0..1. Throws when the download fails or is cut short. */
export async function downloadPack(l: PackLang, progress?: (f: number) => void): Promise<void> {
  const c = await caches.open(CACHE);
  if (!(await c.match(WASM_KEY))) await keep(c, WASM_KEY, wasmUrl);
  await keep(c, vocabKey(l), base(l) + 'vocab.txt');
  const tmp = modelKey(l) + '.part';
  const got = await keep(c, tmp, base(l) + 'model.int8.onnx', (n) => progress?.(Math.min(0.99, n / MODEL_BYTES)));
  if (got !== MODEL_BYTES) { await c.delete(tmp); throw new Error('download cut short'); }
  await promoteDownloaded(c, tmp, modelKey(l), MODEL_BYTES);
  ready.add(l); changed();
  progress?.(1);
}

export async function removePack(l: PackLang): Promise<void> {
  const c = await caches.open(CACHE);
  await Promise.all([c.delete(modelKey(l)), c.delete(vocabKey(l)), c.delete(modelKey(l) + '.part')]);
  ready.delete(l); changed();
}

/** The files the speech worker needs, read from the phone's storage. */
export async function packFiles(l: PackLang): Promise<{ model: ArrayBuffer; vocab: string; wasm: ArrayBuffer }> {
  const c = await caches.open(CACHE);
  const [m, v, w] = await Promise.all([c.match(modelKey(l)), c.match(vocabKey(l)), c.match(WASM_KEY)]);
  if (!m || !v || !w) throw new Error('pack missing');
  return { model: await m.arrayBuffer(), vocab: await v.text(), wasm: await w.arrayBuffer() };
}
