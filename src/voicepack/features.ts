// What the offline speech model hears: 80 log-mel bands every 10 ms at 16 kHz, each band normalised over the take,
// the same steps NeMo uses when the model was trained. Pure, so the numbers are tested against a reference.

export const RATE = 16000;
export const MEL_BANDS = 80;
const N_FFT = 512, WIN = 400, HOP = 160, PREEMPH = 0.97, LOG_GUARD = 2 ** -24;
const BINS = N_FFT / 2 + 1;

// Slaney mel scale, as librosa computes it
const F_SP = 200 / 3, MIN_LOG_HZ = 1000, MIN_LOG_MEL = MIN_LOG_HZ / F_SP, LOG_STEP = Math.log(6.4) / 27;
const hzToMel = (f: number) => (f < MIN_LOG_HZ ? f / F_SP : MIN_LOG_MEL + Math.log(f / MIN_LOG_HZ) / LOG_STEP);
const melToHz = (m: number) => (m < MIN_LOG_MEL ? m * F_SP : MIN_LOG_HZ * Math.exp(LOG_STEP * (m - MIN_LOG_MEL)));

/** The mel filters, BINS x MEL_BANDS, slaney-normalised. */
export function melFilters(): Float32Array {
  const top = hzToMel(RATE / 2);
  const pts = Array.from({ length: MEL_BANDS + 2 }, (_, i) => melToHz((top * i) / (MEL_BANDS + 1)));
  const out = new Float32Array(BINS * MEL_BANDS);
  for (let m = 0; m < MEL_BANDS; m++) {
    const lo = pts[m], mid = pts[m + 1], hi = pts[m + 2], norm = 2 / (hi - lo);
    for (let k = 0; k < BINS; k++) {
      const f = (k * RATE) / N_FFT;
      const w = Math.max(0, Math.min((f - lo) / (mid - lo), (hi - f) / (hi - mid)));
      out[k * MEL_BANDS + m] = w * norm;
    }
  }
  return out;
}

let filters: Float32Array | null = null;
let window: Float32Array | null = null;
const hann = () => {
  // symmetric 400-point Hann, centred in the 512-point frame
  const w = new Float32Array(N_FFT), off = (N_FFT - WIN) / 2;
  for (let i = 0; i < WIN; i++) w[off + i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1));
  return w;
};

// in-place radix-2 FFT of re/im, length N_FFT
const REV = (() => { const r = new Uint16Array(N_FFT); for (let i = 0, j = 0; i < N_FFT; i++) { r[i] = j; let b = N_FFT >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; } return r; })();
function fft(re: Float64Array, im: Float64Array) {
  for (let i = 0; i < N_FFT; i++) { const j = REV[i]; if (j > i) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let size = 2; size <= N_FFT; size <<= 1) {
    const half = size >> 1, step = (-2 * Math.PI) / size;
    for (let s = 0; s < N_FFT; s += size) {
      for (let k = 0; k < half; k++) {
        const c = Math.cos(step * k), d = Math.sin(step * k), a = s + k, b = a + half;
        const tr = re[b] * c - im[b] * d, ti = re[b] * d + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

/**
 * Features for 16 kHz mono samples: data is MEL_BANDS x frames (band-major, as the model takes it); valid is the
 * number of frames that hold sound, the rest are zero.
 */
export function melFeatures(pcm: Float32Array): { data: Float32Array; frames: number; valid: number } {
  filters ??= melFilters(); window ??= hann();
  const n = pcm.length, pad = N_FFT / 2;
  const x = new Float32Array(n + 2 * pad);
  for (let i = 0; i < n; i++) x[pad + i] = pcm[i] - (i ? PREEMPH * pcm[i - 1] : 0);
  const frames = Math.floor(n / HOP) + 1, valid = Math.floor(n / HOP);
  const logmel = new Float32Array(frames * MEL_BANDS);
  const re = new Float64Array(N_FFT), im = new Float64Array(N_FFT), power = new Float64Array(BINS);
  for (let t = 0; t < frames; t++) {
    const o = t * HOP;
    for (let i = 0; i < N_FFT; i++) { re[i] = x[o + i] * window[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < BINS; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < MEL_BANDS; m++) {
      let e = 0;
      for (let k = 0; k < BINS; k++) e += power[k] * filters[k * MEL_BANDS + m];
      logmel[t * MEL_BANDS + m] = Math.log(e + LOG_GUARD);
    }
  }
  const data = new Float32Array(MEL_BANDS * frames);
  if (valid < 2) return { data, frames, valid };
  for (let m = 0; m < MEL_BANDS; m++) {
    let sum = 0;
    for (let t = 0; t < valid; t++) sum += logmel[t * MEL_BANDS + m];
    const mean = sum / valid;
    let v = 0;
    for (let t = 0; t < valid; t++) { const d = logmel[t * MEL_BANDS + m] - mean; v += d * d; }
    const sd = Math.sqrt(v / (valid - 1)) + 1e-5;
    for (let t = 0; t < valid; t++) data[m * frames + t] = (logmel[t * MEL_BANDS + m] - mean) / sd;
  }
  return { data, frames, valid };
}

/** Linear resampling to 16 kHz, with long quiet before and after the speech cut to a short margin: the model drops
 * the first word when the take opens with a stretch of silence. */
export function toModelRate(samples: Float32Array, rate: number, margin = 100): Float32Array {
  const n = Math.floor((samples.length * RATE) / rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = (i * rate) / RATE, j = Math.floor(p), f = p - j;
    out[i] = (samples[j] ?? 0) * (1 - f) + (samples[j + 1] ?? samples[j] ?? 0) * f;
  }
  const [from, to] = speechSpan(out, (margin * RATE) / 1000);
  return out.slice(from, to);
}

/** Where the speech starts and ends, give or take the margin (samples): 20 ms blocks louder than a tenth of the
 * loudest block, never below a floor that room noise stays under. All of it when nothing stands out. */
export function speechSpan(pcm: Float32Array, margin: number): [number, number] {
  const B = RATE / 50, blocks = Math.floor(pcm.length / B);
  const rms = new Float32Array(blocks);
  let top = 0;
  for (let b = 0; b < blocks; b++) {
    let e = 0;
    for (let i = b * B; i < (b + 1) * B; i++) e += pcm[i] * pcm[i];
    rms[b] = Math.sqrt(e / B); if (rms[b] > top) top = rms[b];
  }
  const bar = Math.max(top / 10, 0.003);
  let first = -1, last = -1;
  for (let b = 0; b < blocks; b++) if (rms[b] >= bar) { if (first < 0) first = b; last = b; }
  if (first < 0) return [0, pcm.length];
  return [Math.max(0, Math.floor(first * B - margin)), Math.min(pcm.length, Math.ceil((last + 1) * B + margin))];
}

/** SentencePiece vocabulary file: one "piece id" per line; the last id is the CTC blank. */
export function parseVocab(text: string): string[] {
  const v: string[] = [];
  for (const line of text.split('\n')) {
    const s = line.replace(/\r$/, ''); if (!s) continue;
    const at = s.lastIndexOf(' ');
    v[Number(s.slice(at + 1))] = s.slice(0, at);
  }
  return v;
}

/** Greedy CTC: best piece per frame, repeats merged, blanks dropped, pieces joined into words. */
export function ctcDecode(logprobs: Float32Array, frames: number, vocab: string[]): string {
  const size = vocab.length, blank = size - 1, out: string[] = [];
  let prev = -1;
  for (let t = 0; t < frames; t++) {
    let best = 0, bv = -Infinity;
    for (let k = 0; k < size; k++) { const v = logprobs[t * size + k]; if (v > bv) { bv = v; best = k; } }
    if (best !== prev && best !== blank && vocab[best] !== '<unk>') out.push(vocab[best]);
    prev = best;
  }
  return out.join('').replace(/▁/g, ' ').replace(/\s+/g, ' ').trim();
}
