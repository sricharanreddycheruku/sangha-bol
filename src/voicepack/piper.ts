// The offline read-back voice: a Piper voice model (rhasspy/piper-voices) said through espeak-ng's phonemes.
// Pure helpers shared by the voice worker and the tests; nothing here touches the network or storage.
import type { Lang } from '../ledger';

export interface PiperVoice {
  /** path in the Hugging Face repo, without ".onnx" */
  path: string;
  bytes: number;
  /** espeak-ng voice that turns the text into phonemes */
  espeak: string;
  rate: number;
  /** noise, length, noise_w, from the model's own .onnx.json */
  scales: [number, number, number];
  /** speaker id, for a model trained on many speakers */
  speaker?: number;
  /** trained with Piper 1.5, which hears "a ɪ" and four other vowel pairs as one sound */
  pairs?: boolean;
}

export const VOICE_REPO = 'https://huggingface.co/rhasspy/piper-voices/resolve/a71e68ee0ba811eb9dccd018bcc7c824aaf3ac3e/';

// Only voices whose training data has an open licence that allows any use. Hindi has none yet: two Hindi voices are
// non-commercial (CC-BY-NC-SA) and the third is under a custom IIT Madras licence, so Hindi keeps the phone's voice.
// Malayalam voices are under the IIT Madras licence too, and Odia has no Piper voice.
const google = (l: string, cc: string, bytes: number, speaker: number): PiperVoice =>
  ({ path: `${l}/${l}_${cc}/google/medium/${l}_${cc}-google-medium`, bytes, espeak: l, rate: 22050, scales: [0.5, 1, 0.333], speaker, pairs: true });
export const VOICES: Partial<Record<Lang, PiperVoice>> = {
  // Padmavathi, trained on AI4Bharat IndicVoices-R (CC-BY-4.0)
  te: { path: 'te/te_IN/padmavathi/medium/te_IN-padmavathi-medium', bytes: 63516050, espeak: 'te', rate: 22050, scales: [0.667, 1, 0.8] },
  // one woman's voice from each of Google's crowd-sourced OpenSLR sets (CC-BY-SA-4.0): 78, 79, 64, 65
  gu: google('gu', 'IN', 76821427, 12),
  kn: google('kn', 'IN', 76841907, 12),
  mr: google('mr', 'IN', 76768179, 4),
  ta: google('ta', 'IN', 76831667, 5),
};

export type PhonemizeModule = { callMain(args: string[]): void };
export type CreatePhonemize = (m: Record<string, unknown>) => Promise<PhonemizeModule>;

/**
 * Starts espeak-ng (piper-phonemize built to wasm) from files already in memory, so it never fetches anything.
 * Returns a function from text to the model's phoneme ids.
 */
export async function phonemizer(create: CreatePhonemize, wasm: ArrayBuffer, data: ArrayBuffer): Promise<(text: string, voice: string) => number[]> {
  let out: string[] = [];
  const m = await create({
    print: (line: string) => out.push(line),
    printErr: () => {},
    wasmBinary: wasm,
    getPreloadedPackage: () => data,
    locateFile: (f: string) => f,
  });
  return (text, voice) => {
    out = [];
    m.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
    return out.flatMap((l) => (JSON.parse(l) as { phoneme_ids: number[] }).phoneme_ids);
  };
}

// vowel pairs Piper 1.5 gives one id each (ids from the voices' own maps); 0 is the gap between sounds
const PAIRS: Record<string, number> = { '14,74': 161, '14,100': 162, '54,74': 163, '18,74': 164, '27,100': 165 };

/** Joins "a _ ɪ" into "aɪ" and so on, as Piper 1.5 does when it trains a voice. */
export function joinPairs(ids: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    const pair = ids[i + 1] === 0 ? PAIRS[ids[i] + ',' + ids[i + 2]] : undefined;
    if (pair === undefined) out.push(ids[i]); else { out.push(pair); i += 2; }
  }
  return out;
}

type TensorCtor = new (type: 'int64' | 'float32', data: BigInt64Array | Float32Array, dims: number[]) => unknown;
type Session = { run(feeds: Record<string, unknown>): Promise<Record<string, { data: unknown }>> };

/** Runs the voice model on phoneme ids; slow > 1 says it more slowly. Returns samples at the voice's rate. */
export async function synth(Tensor: TensorCtor, session: Session, ids0: number[], v: PiperVoice, slow = 1): Promise<Float32Array> {
  const [noise, length, noiseW] = v.scales;
  const ids = v.pairs ? joinPairs(ids0) : ids0;
  const out = await session.run({
    input: new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    input_lengths: new Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
    scales: new Tensor('float32', Float32Array.of(noise, length * slow, noiseW), [3]),
    ...(v.speaker === undefined ? {} : { sid: new Tensor('int64', BigInt64Array.of(BigInt(v.speaker)), [1]) }),
  });
  return out.output.data as Float32Array;
}

/** 16-bit mono WAV bytes for the audio element. */
export function wav(pcm: Float32Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const d = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); d.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
  str(36, 'data'); d.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return buf;
}
