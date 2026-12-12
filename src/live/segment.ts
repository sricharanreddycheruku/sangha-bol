import { wavOf } from '../wisprStream';

/** Output format: 16 kHz mono, cut into 20 ms windows. */
export const RATE = 16000;
export const WIN = 320;
const WIN_MS = 20;

/** Audio kept from before speech starts, so a first syllable is never cut. */
export const PREROLL_MS = 500;
/** Quiet that ends a sentence. */
export const QUIET_MS = 800;
/** Longest piece; a longer sentence is cut at its quietest recent point. */
export const MAX_MS = 12000;
/** Voiced time before sound counts as speech. A soft, short "no" has barely 100 ms above the room noise. */
export const MIN_VOICE_MS = 80;
/** Quiet windows allowed inside a short word, such as the stop before a final consonant. */
const CAND_GAP = 8;
const TAIL_MS = 240;
const CUT_LOOK_MS = 3000;

export interface Piece {
  /** 16 kHz mono 16-bit WAV */
  blob: Blob;
  /** when the voice began and ended, in the caller's milliseconds */
  from: number;
  to: number;
}

export interface SegOptions {
  /** every 20 ms window: its level (rms, 0 to 1) and start time */
  onWindow?(rms: number, t: number): void;
  quietMs?: number;
  maxMs?: number;
}

interface Win { s: Float32Array; rms: number; t: number }

const FLOOR_MIN = 0.0015;
const ON = 1.6;
const OFF = 1.35;
const ON_ABS = 0.003;

/**
 * Cuts a stream of mono audio into spoken sentences. It holds no clock: the time of every sample comes from
 * the times the caller gives with the frames.
 */
export class Segmenter {
  private o: Required<Pick<SegOptions, 'quietMs' | 'maxMs'>> & SegOptions;
  // resampler: box average from the input rate down to 16 kHz
  private acc = 0;
  private accW = 0;
  private cur = new Float32Array(WIN);
  private curN = 0;
  private base = 0;
  private made = 0; // samples produced at 16 kHz since the base time
  private started = false;
  // noise floor
  private fl = 0;
  private calib: number[] = [];
  private recent: number[] = [];
  // sentence state
  private buf: Win[] = [];
  private mode: 'idle' | 'cand' | 'speech' = 'idle';
  private voiceStart = 0;
  private loudCount = 0;
  private quietRun = 0;
  private lastLoud = -1;
  private cont = false;

  constructor(o: SegOptions = {}) {
    this.o = { quietMs: QUIET_MS, maxMs: MAX_MS, ...o };
  }

  /** True while a sentence is being heard. */
  get active(): boolean { return this.mode === 'speech'; }
  /** The current noise floor (rms). */
  get floor(): number { return this.fl; }

  /** Feeds one frame of mono samples taken at `rate`; `t` is the time of its first sample. Returns finished sentences. */
  push(frame: Float32Array, rate: number, t: number): Piece[] {
    const out: Piece[] = [];
    if (!this.started) { this.started = true; this.base = t; }
    else {
      const expect = this.base + (this.made + this.curN) / (RATE / 1000);
      if (Math.abs(t - expect) > 300) {
        // a gap in the audio (the mic was reopened): end what was heard and start the timeline again
        out.push(...this.flush());
        this.curN = 0; this.acc = 0; this.accW = 0;
        this.base = t; this.made = 0;
      }
    }
    const r = rate / RATE;
    if (r === 1) {
      for (let i = 0; i < frame.length; i++) { this.cur[this.curN++] = frame[i]; if (this.curN === WIN) this.window(out); }
      return out;
    }
    for (let i = 0; i < frame.length; i++) {
      const x = frame[i];
      const need = r - this.accW;
      if (need > 1) { this.acc += x; this.accW += 1; continue; }
      this.acc += x * need;
      this.cur[this.curN++] = this.acc / r;
      this.acc = x * (1 - need);
      this.accW = 1 - need;
      if (this.curN === WIN) this.window(out);
    }
    return out;
  }

  /** Ends the sentence in progress, if it is real speech, and returns it. */
  flush(): Piece[] {
    const out: Piece[] = [];
    if (this.mode === 'speech') this.finish(out);
    this.reset();
    return out;
  }

  private reset() {
    this.buf = []; this.mode = 'idle'; this.loudCount = 0; this.quietRun = 0; this.lastLoud = -1; this.cont = false;
  }

  private window(out: Piece[]) {
    const s = this.cur.slice();
    this.curN = 0;
    const t = this.base + this.made / (RATE / 1000);
    this.made += WIN;
    let e = 0;
    for (let i = 0; i < WIN; i++) e += s[i] * s[i];
    const rms = Math.sqrt(e / WIN);
    this.o.onWindow?.(rms, t);
    const w: Win = { s, rms, t };

    // calibration: the first 300 ms only set the floor
    if (this.calib.length < 15) {
      this.calib.push(rms);
      this.buf.push(w);
      if (this.calib.length === 15) {
        const sorted = [...this.calib].sort((a, b) => a - b);
        this.fl = Math.max(FLOOR_MIN, sorted[3]);
        this.buf = this.buf.slice(-PREROLL_MS / WIN_MS);
      }
      return;
    }

    const on = Math.max(this.fl * ON, this.fl + ON_ABS);
    const off = Math.max(this.fl * OFF, this.fl + ON_ABS / 2);
    this.adapt(rms, on);

    this.buf.push(w);
    if (this.mode === 'idle') {
      if (rms > on) {
        this.mode = 'cand'; this.voiceStart = this.buf.length - 1; this.loudCount = 1; this.quietRun = 0; this.lastLoud = this.buf.length - 1;
      } else if (this.buf.length > PREROLL_MS / WIN_MS) this.buf.shift();
      return;
    }
    if (this.mode === 'cand') {
      if (rms > on) { this.loudCount++; this.quietRun = 0; this.lastLoud = this.buf.length - 1; }
      else this.quietRun++;
      if (this.loudCount * WIN_MS >= MIN_VOICE_MS) {
        this.mode = 'speech';
        const keep = Math.max(0, this.voiceStart - PREROLL_MS / WIN_MS);
        if (keep) { this.buf.splice(0, keep); this.voiceStart -= keep; this.lastLoud -= keep; }
        this.quietRun = 0;
      } else if (this.quietRun >= CAND_GAP) {
        // a knock: back to waiting, keeping the audio for the next pre-roll
        this.mode = 'idle'; this.loudCount = 0;
        while (this.buf.length > PREROLL_MS / WIN_MS) this.buf.shift();
      }
      return;
    }
    // speech
    if (rms > off) { this.quietRun = 0; this.lastLoud = this.buf.length - 1; }
    else this.quietRun++;
    if (this.quietRun * WIN_MS >= this.o.quietMs) { this.finish(out); return; }
    if (this.buf.length * WIN_MS >= this.o.maxMs) this.cut(out);
  }

  // The floor falls fast, rises slowly, and rises quickly when the level is steady (a fan, a hum).
  private adapt(rms: number, on: number) {
    this.recent.push(rms);
    if (this.recent.length > 30) this.recent.shift();
    if (rms < this.fl) { this.fl = Math.max(FLOOR_MIN, this.fl + (rms - this.fl) * 0.15); return; }
    if (this.recent.length === 30) {
      let lo = Infinity, hi = 0;
      for (const v of this.recent) { if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi < lo * 1.5 + 0.001) { this.fl += (rms - this.fl) * 0.1; return; }
    }
    this.fl += (rms - this.fl) * (rms > on ? 0.0002 : 0.004);
  }

  private make(upto: number, out: Piece[]) {
    const n = upto + 1;
    const all = new Float32Array(n * WIN);
    for (let i = 0; i < n; i++) all.set(this.buf[i].s, i * WIN);
    const first = this.cont ? 0 : this.voiceStart;
    out.push({
      blob: new Blob([wavOf(all) as BlobPart], { type: 'audio/wav' }),
      from: this.buf[first].t,
      to: this.buf[Math.min(upto, this.lastLoud)].t + WIN_MS,
    });
  }

  private finish(out: Piece[]) {
    if (this.lastLoud >= 0) {
      const upto = Math.min(this.buf.length - 1, this.lastLoud + Math.round(TAIL_MS / WIN_MS));
      this.make(upto, out);
    }
    const keep = PREROLL_MS / WIN_MS;
    this.buf = this.buf.slice(-keep);
    this.mode = 'idle'; this.loudCount = 0; this.quietRun = 0; this.lastLoud = -1; this.cont = false;
  }

  // Cuts a too-long sentence at its quietest recent 100 ms; the rest carries on as the next piece, with nothing repeated.
  private cut(out: Piece[]) {
    const look = Math.round(CUT_LOOK_MS / WIN_MS);
    const lo = Math.max(this.voiceStart + 5, this.buf.length - look);
    let best = -1, bestV = Infinity;
    for (let i = lo; i < this.buf.length - 2; i++) {
      let v = 0;
      for (let k = -2; k <= 2; k++) v += this.buf[Math.min(this.buf.length - 1, Math.max(0, i + k))].rms;
      if (v < bestV) { bestV = v; best = i; }
    }
    if (best < 0) best = this.buf.length - 1;
    const loudBefore = this.lastLoud;
    if (loudBefore >= 0) { this.lastLoud = Math.min(this.lastLoud, best); this.make(best, out); }
    this.buf = this.buf.slice(best + 1);
    this.lastLoud = loudBefore - best - 1;
    this.voiceStart = 0;
    this.cont = true;
  }
}
