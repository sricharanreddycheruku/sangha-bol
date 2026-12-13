import { describe, expect, it } from 'vitest';
import { createEar, stripEcho, type EarDeps } from '../src/live/ear';
import { Segmenter, type Piece } from '../src/live/segment';
import type { EarState, Heard } from '../src/live/types';

// ---- synthetic sound ----
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const R = rng(7);
const noise = (ms: number, rms: number, rate = 16000) => {
  const o = new Float32Array(Math.round((ms * rate) / 1000));
  for (let i = 0; i < o.length; i++) o[i] = (R() * 2 - 1) * rms * 1.732;
  return o;
};
const freq = (id: number) => 300 + 50 * id;
/** A voice: a tone that names the word, rising and falling like syllables. */
const voice = (id: number, ms: number, rms: number, rate = 16000) => {
  const n = Math.round((ms * rate) / 1000), o = new Float32Array(n), a = rms * 2.033;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    o[i] = a * (0.65 + 0.35 * Math.sin(2 * Math.PI * 4 * t)) * Math.sin(2 * Math.PI * freq(id) * t);
  }
  return o;
};
const add = (a: Float32Array, b: Float32Array) => { const o = new Float32Array(Math.max(a.length, b.length)); o.set(a); for (let i = 0; i < b.length; i++) o[i] += b[i]; return o; };
const cat = (...p: Float32Array[]) => { const o = new Float32Array(p.reduce((s, x) => s + x.length, 0)); let k = 0; for (const x of p) { o.set(x, k); k += x.length; } return o; };

let BG = 0.003;
const quiet = (ms: number, rate = 16000) => noise(ms, BG, rate);
const say = (id: number, ms: number, rms = 0.08, rate = 16000) => add(voice(id, ms, rms, rate), noise(ms, BG, rate));

// ---- reading a WAV back ----
function pcmOf(buf: ArrayBuffer): Float32Array {
  const v = new DataView(buf);
  const n = (buf.byteLength - 44) / 2, o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = v.getInt16(44 + i * 2, true) / 32768;
  return o;
}
const goertzel = (x: Float32Array, f: number, rate: number) => {
  const w = (2 * Math.PI * f) / rate, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < x.length; i++) { const s = x[i] + c * s1 - s2; s2 = s1; s1 = s; }
  return s1 * s1 + s2 * s2 - c * s1 * s2;
};
const IDS = Array.from({ length: 24 }, (_, i) => i + 1);
/** The word ids in a clip, in order, found a quarter second at a time. */
function idsIn(x: Float32Array): number[] {
  const out: number[] = [], S = 4000;
  for (let s = 0; s + S / 2 <= x.length; s += S) {
    const sl = x.subarray(s, Math.min(s + S, x.length));
    const p = IDS.map((id) => goertzel(sl, freq(id), 16000));
    const sorted = [...p].sort((a, b) => a - b), med = sorted[12];
    const best = p.indexOf(Math.max(...p));
    const amp = (2 * Math.sqrt(p[best])) / sl.length;
    if (p[best] > 8 * med && p[best] > 2 * sorted[22] && amp > 0.012) { if (out[out.length - 1] !== IDS[best]) out.push(IDS[best]); }
  }
  return out;
}

// ---- fake clock ----
const tick = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
class Clock {
  t = 5000;
  private seq = 0;
  private q: { at: number; id: number; fn: () => void }[] = [];
  now = () => this.t;
  setTimeout = (fn: () => void, ms: number) => { const id = ++this.seq; this.q.push({ at: this.t + Math.max(0, ms), id, fn }); return id; };
  clearTimeout = (id: unknown) => { this.q = this.q.filter((x) => x.id !== id); };
  pending = () => this.q.length;
  async advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      let next: (typeof this.q)[number] | undefined;
      for (const x of this.q) if (x.at <= end && (!next || x.at < next.at || (x.at === next.at && x.id < next.id))) next = x;
      if (!next) break;
      this.q = this.q.filter((x) => x !== next);
      this.t = Math.max(this.t, next.at);
      next.fn();
      await tick();
    }
    this.t = end;
    await tick();
  }
}

// ---- fake browser ----
class Track {
  readyState = 'live';
  stopped = false;
  private l: (() => void)[] = [];
  stop() { this.readyState = 'ended'; this.stopped = true; }
  addEventListener(_: string, f: () => void) { this.l.push(f); }
  end() { this.readyState = 'ended'; this.l.forEach((f) => f()); }
}
class Stream {
  track = new Track();
  getTracks() { return [this.track]; }
  getAudioTracks() { return [this.track]; }
}
class Ctx {
  state = 'suspended';
  closed = false;
  stuck = false;
  node: any = null;
  modules: string[] = [];
  onstatechange: (() => void) | null = null;
  destination = {};
  constructor(public sampleRate: number, private noWorklet: boolean, private failWorklet: boolean) {}
  get audioWorklet() {
    if (this.noWorklet) return undefined;
    return { addModule: async (u: string) => { this.modules.push(u); if (this.failWorklet) throw new Error('blocked'); } };
  }
  resume() { if (!this.stuck && !this.closed) { this.state = 'running'; this.onstatechange?.(); } return Promise.resolve(); }
  suspend(to = 'suspended') { this.state = to; this.onstatechange?.(); }
  close() { this.closed = true; this.state = 'closed'; return Promise.resolve(); }
  createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  createScriptProcessor() { this.node = { onaudioprocess: null as any, connect() {}, disconnect() {}, sp: true }; return this.node; }
}
class WNode {
  port: { onmessage: ((e: any) => void) | null } = { onmessage: null };
  constructor(ctx: Ctx) { ctx.node = this; }
  connect() {}
  disconnect() {}
}
class Rec {
  lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
  onresult: any = null; onerror: any = null; onend: any = null; onspeechstart: any = null; onspeechend: any = null;
  started = 0; aborted = false;
  born: number;
  constructor(public all: Rec[], clock: Clock) { this.born = clock.now(); all.push(this); }
  start() { this.started++; }
  abort() { this.aborted = true; }
  stop() { this.aborted = true; }
  /** results so far: finals then maybe one interim */
  say(list: { final: boolean; alts: string[] }[]) {
    const results = list.map((r) => Object.assign(r.alts.map((t) => ({ transcript: t, confidence: 0.9 })), { isFinal: r.final }));
    this.onresult?.({ results, resultIndex: 0 });
  }
  end() { this.onend?.(); }
  fail(code: string) { this.onerror?.({ error: code }); }
}

interface RigOpts {
  rate?: number;
  recognizer?: boolean;
  path?: () => 'sarvam' | 'wispr' | 'browser' | 'pack';
  latency?: (n: number) => number;
  online?: () => boolean;
  gumFail?: any;
  noWorklet?: boolean;
  failWorklet?: boolean;
  texts?: Record<number, string>;
  /** sentences the server always refuses */
  reject?: (ids: number[]) => boolean;
  onLost?: () => void;
  /** the server says the voice service is off, instead of a passing fault */
  refuse?: boolean;
}
function rig(o: RigOpts = {}) {
  const clock = new Clock();
  const rate = o.rate ?? 16000;
  const heard: Heard[] = [], states: EarState[] = [], interim: string[] = [];
  const barge: number[] = [];
  const gum = { calls: 0, streams: [] as Stream[], fail: o.gumFail ?? null, constraints: [] as any[] };
  const ctxs: Ctx[] = [];
  const recs: Rec[] = [];
  const tx = { calls: [] as { n: number; at: number; ids: number[] }[], down: false, fly: 0, maxFly: 0, ok: 0, failed: 0 };
  const failedPaths: string[] = [];
  let visible: (() => void) | null = null;
  let unVisible = 0;
  const texts = o.texts ?? {};
  const deps: EarDeps = {
    getUserMedia: async (c) => { gum.calls++; gum.constraints.push(c); if (gum.fail) throw gum.fail; const s = new Stream(); gum.streams.push(s); return s as any; },
    AudioContext: function () { const c = new Ctx(rate, !!o.noWorklet, !!o.failWorklet); ctxs.push(c); return c; } as any,
    AudioWorkletNode: WNode as any,
    Recognizer: o.recognizer ? (function () { return new Rec(recs, clock); } as any) : null,
    transcribe: async (blob) => {
      const n = tx.calls.length + 1;
      const pcm = pcmOf(await blob.arrayBuffer());
      const ids = idsIn(pcm);
      tx.calls.push({ n, at: clock.now(), ids });
      tx.fly++; tx.maxFly = Math.max(tx.maxFly, tx.fly);
      const wait = o.latency ? o.latency(n) : 400;
      return new Promise<string>((res, rej) => {
        clock.setTimeout(() => {
          tx.fly--;
          if (tx.down || o.reject?.(ids)) { tx.failed++; rej(new Error(o.refuse ? 'http 503' : 'http 502')); return; }
          tx.ok++;
          res(ids.map((i) => texts[i] ?? 'w' + i).join(' '));
        }, wait);
      });
    },
    micPath: o.path ?? (() => 'sarvam'),
    failed: (p) => { failedPaths.push(p); },
    now: clock.now,
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    online: o.online ?? (() => true),
    onVisible: (cb) => { visible = cb; return () => { visible = null; unVisible++; }; },
  };
  const ear = createEar({
    onHeard: (h) => heard.push(h),
    onState: (s) => states.push(s),
    onInterim: (t) => interim.push(t),
    onBargeIn: () => barge.push(clock.now()),
    onLost: () => o.onLost?.(),
  }, deps);
  const deliver = (frame: Float32Array) => {
    const c = ctxs[ctxs.length - 1], s = gum.streams[gum.streams.length - 1];
    if (!c || c.closed || c.state !== 'running' || !s || s.track.readyState !== 'live' || !c.node) return;
    if (c.node.sp) c.node.onaudioprocess?.({ inputBuffer: { getChannelData: () => frame } });
    else c.node.port.onmessage?.({ data: frame });
  };
  const play = async (sig: Float32Array) => {
    for (let i = 0; i < sig.length; i += 2048) {
      const f = sig.slice(i, i + 2048);
      await clock.advance((f.length / rate) * 1000);
      deliver(f);
    }
  };
  return { ear, clock, heard, states, interim, barge, gum, ctxs, recs, tx, failedPaths, play, rate, texts, deliver,
    visible: () => visible?.(), unVisible: () => unVisible,
    words: () => heard.map((h) => h.alts[0]) };
}
const wait = (r: ReturnType<typeof rig>, ms: number) => r.clock.advance(ms);

// ---- the sentence cutter ----
function cutAll(sig: Float32Array, rate = 16000, frame = 1024): Piece[] {
  const s = new Segmenter(), out: Piece[] = [];
  let t = 0;
  for (let i = 0; i < sig.length; i += frame) {
    const f = sig.subarray(i, i + frame);
    out.push(...s.push(f, rate, t));
    t += (f.length / rate) * 1000;
  }
  out.push(...s.flush());
  return out;
}
const pieceMs = async (p: Piece) => (p.blob.size - 44) / 2 / 16;

describe('segmenter', () => {
  it('keeps 500 ms before the voice so a first syllable is not cut', async () => {
    BG = 0.003;
    const sig = cat(quiet(3000), say(5, 900, 0.1), quiet(2000));
    const pieces = cutAll(sig);
    expect(pieces.length).toBe(1);
    const x = pcmOf(await pieces[0].blob.arrayBuffer());
    // the voice starts 3000 ms in; the piece must hold about 500 ms of quiet before it
    const first = x.findIndex((v) => Math.abs(v) > 0.05);
    expect(first / 16).toBeGreaterThan(420);
    expect(first / 16).toBeLessThan(620);
    expect(pieces[0].from).toBeGreaterThan(2900);
    expect(pieces[0].from).toBeLessThan(3150);
    expect(pieces[0].to).toBeGreaterThan(3800);
    expect(pieces[0].to).toBeLessThan(4100);
  });

  it('a knock under 60 ms is not speech, a soft 100 ms word is', () => {
    BG = 0.003;
    const knock = add(quiet(40), voice(3, 40, 0.2));
    const sig = cat(quiet(2000), knock, quiet(2000), knock, quiet(2000));
    expect(cutAll(sig).length).toBe(0);
    const word = cat(quiet(2000), add(quiet(100), voice(3, 100, 0.03)), quiet(2000));
    expect(cutAll(word).length).toBe(1);
  });

  it('sends a short word about 800 ms after it ends, not later', () => {
    BG = 0.003;
    const s = new Segmenter();
    let t = 0, gotAt = -1;
    const feed = (sig: Float32Array) => {
      for (let i = 0; i < sig.length; i += 320) {
        const out = s.push(sig.subarray(i, i + 320), 16000, t);
        t += 20;
        if (out.length && gotAt < 0) gotAt = t;
      }
    };
    feed(quiet(2000));
    const wordEnd = 2000 + 350;
    feed(say(6, 350, 0.1));
    feed(quiet(2000));
    expect(gotAt - wordEnd).toBeGreaterThanOrEqual(760);
    expect(gotAt - wordEnd).toBeLessThanOrEqual(900);
  });

  it('never emits silence, however long and however noisy', () => {
    BG = 0.003;
    expect(cutAll(quiet(300000)).length).toBe(0);
    expect(cutAll(noise(60000, 0.05)).length).toBe(0);
    expect(cutAll(new Float32Array(16000 * 30)).length).toBe(0);
  });

  it('cuts a long sentence at 12 s or less with nothing lost and nothing repeated', async () => {
    BG = 0.003;
    const talk = voice(7, 33000, 0.1);
    const sig = cat(quiet(1500), add(talk, noise(33000, BG)), quiet(2000));
    const pieces = cutAll(sig);
    expect(pieces.length).toBeGreaterThanOrEqual(3);
    // locate each piece in the input by its audio
    const q = new Int16Array(sig.length);
    for (let i = 0; i < sig.length; i++) q[i] = Math.round(sig[i] * 0x7fff);
    const at: { start: number; len: number }[] = [];
    for (const p of pieces) {
      const x = pcmOf(await p.blob.arrayBuffer());
      expect(x.length / 16).toBeLessThanOrEqual(12400);
      const probe = Array.from(x.subarray(2000, 2040), (v) => Math.round(v * 0x7fff));
      let found = -1;
      for (let s = 0; s + 2040 < sig.length && found < 0; s++) {
        let ok = true;
        for (let k = 0; k < 40; k++) if (Math.abs(q[s + 2000 + k] - probe[k]) > 1) { ok = false; break; }
        if (ok) found = s;
      }
      expect(found).toBeGreaterThanOrEqual(0);
      at.push({ start: found, len: x.length });
    }
    // pieces after the first start exactly where the one before ended
    for (let i = 1; i < at.length; i++) expect(at[i].start).toBe(at[i - 1].start + at[i - 1].len);
    // the voice is covered from its start to its end
    expect(at[0].start).toBeLessThanOrEqual(16000 * 1.5);
    const last = at[at.length - 1];
    expect(last.start + last.len).toBeGreaterThanOrEqual(16000 * (1.5 + 33) - 100);
  });

  it('works from 48 kHz and 44.1 kHz input', async () => {
    BG = 0.003;
    for (const rate of [48000, 44100]) {
      const sig = cat(quiet(2000, rate), say(5, 1000, 0.1, rate), quiet(2000, rate));
      const pieces = cutAll(sig, rate, 2048);
      expect(pieces.length).toBe(1);
      const ms = await pieceMs(pieces[0]);
      expect(ms).toBeGreaterThan(1000 + 400);
      expect(ms).toBeLessThan(1000 + 500 + 300);
      expect(idsIn(pcmOf(await pieces[0].blob.arrayBuffer()))).toEqual([5]);
    }
  });

  it('a loud fan does not jam it and a soft voice still counts', () => {
    BG = 0.02; // fan
    const sig = cat(quiet(20000), say(8, 1200, 0.045), quiet(20000), say(9, 800, 0.045), quiet(10000));
    const pieces = cutAll(sig);
    expect(pieces.length).toBe(2);
    BG = 0.003;
  });

  it('a soft voice in a quiet room counts, and a fan switched on later stops sounding like speech', () => {
    BG = 0.002;
    const soft = add(voice(10, 1000, 0.012), noise(1000, BG));
    BG = 0.03;
    const fan = quiet(60000);
    BG = 0.002;
    const pieces = cutAll(cat(quiet(3000), soft, quiet(3000), fan, noise(5000, 0.03)));
    // the soft word, then at most one piece while the floor catches up with the fan
    expect(pieces.length).toBeGreaterThanOrEqual(1);
    expect(pieces.length).toBeLessThanOrEqual(2);
    expect(pieces[0].from).toBeLessThan(3600);
    expect(pieces[pieces.length - 1].from).toBeLessThan(3000 + 1000 + 3000 + 12500);
  });
});

describe('echo words', () => {
  const app = 'ramya savings 500 rupees correct'.split(' ');
  it('drops a sentence that is the app\'s own words, keeps short answers', () => {
    expect(stripEcho('ramya savings 500 rupees correct', app)).toBeNull();
    expect(stripEcho('ramya savings 500 rupees', app)).toBeNull();
    expect(stripEcho('present', app)).toBe('present');
    expect(stripEcho('yes', app)).toBe('yes');
    expect(stripEcho('500', app)).toBe('500');
    expect(stripEcho('ramya', app)).toBe('ramya');
    expect(stripEcho('500 rupees', app)).toBe('500 rupees');
  });
  it('keeps three words that are not the app\'s words, or in another order', () => {
    expect(stripEcho('lakshmi paid 300', app)).toBe('lakshmi paid 300');
    expect(stripEcho('correct rupees 500 savings', app)).toBe('correct rupees 500 savings');
  });
  it('gives only the answer after the app\'s words', () => {
    expect(stripEcho('ramya savings 500 rupees correct yes', app)).toBe('yes');
    expect(stripEcho('ramya savings 500 rupees correct no 600', app)).toBe('no 600');
  });
});

describe('ear on the server path', () => {
  const start = async (r: ReturnType<typeof rig>) => { const s = await r.ear.start('te'); await tick(); return s; };

  it('opens the mic once with echo cancellation, noise suppression and gain, loads the static worklet and listens', async () => {
    const r = rig();
    expect(await start(r)).toBe('listening');
    expect(r.gum.calls).toBe(1);
    expect(r.gum.constraints[0].audio).toMatchObject({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
    expect(r.ctxs.length).toBe(1);
    expect(r.ctxs[0].modules).toEqual(['/ear-worklet.js']);
    expect(r.ctxs[0].node.sp).toBeUndefined();
    // double start changes nothing
    await r.ear.start('te');
    expect(r.gum.calls).toBe(1);
    expect(r.ctxs.length).toBe(1);
    r.ear.stop();
  });

  it('falls back to a script processor when the worklet cannot load', async () => {
    for (const o of [{ failWorklet: true }, { noWorklet: true }]) {
      BG = 0.003;
      const r = rig(o);
      await start(r);
      expect(r.ctxs[0].node.sp).toBe(true);
      await r.play(cat(quiet(1000), say(3, 600), quiet(1500)));
      await wait(r, 1000);
      expect(r.words()).toEqual(['w3']);
      r.ear.stop();
    }
  });

  it('hears an answer 200 ms after the app\'s line, in a quiet room', async () => {
    BG = 0.003;
    const r = rig({ texts: { 9: 'ramya savings 500 rupees correct' } });
    await start(r);
    await r.play(quiet(1500));
    r.ear.speaking('Ramya savings 500 rupees correct');
    await r.play(add(voice(9, 2000, 0.02), quiet(2000)));
    r.ear.speaking(null);
    await r.play(cat(quiet(200), say(4, 450, 0.08), quiet(1500)));
    await wait(r, 1000);
    expect(r.words()).toEqual(['w4']);
    expect(r.heard[0].via).toBe('server');
    r.ear.stop();
  });

  it('waits through 60 s of silence and still hears the next word', async () => {
    BG = 0.003;
    const r = rig();
    await start(r);
    await r.play(quiet(60000));
    expect(r.tx.calls.length).toBe(0);
    expect(r.heard.length).toBe(0);
    expect(r.ear.state()).toBe('listening');
    await r.play(cat(say(2, 300, 0.1), quiet(1500)));
    await wait(r, 800);
    expect(r.words()).toEqual(['w2']);
    expect(r.ear.state()).toBe('listening');
    r.ear.stop();
  });

  it('a 30 minute meeting: every sentence once, in order, no knocks, no silence sent', async () => {
    const r = rig({ latency: (n) => 200 + ((n * 7919) % 1500) });
    await start(r);
    const pick = rng(99);
    const expected: string[] = [];
    let noiseLevel = 0.003;
    let spokenMs = 0;
    let n = 0;
    while (spokenMs < 30 * 60 * 1000) {
      // the room gets a bit louder and quieter now and then
      if (pick() < 0.1) noiseLevel = 0.002 + pick() * 0.012;
      BG = noiseLevel;
      const gap = 1500 + Math.floor(pick() * 12000);
      let sig = quiet(gap);
      if (pick() < 0.25) sig = cat(sig, add(quiet(40), voice(3, 40, 0.2)), quiet(1500)); // a knock
      const id = 1 + Math.floor(pick() * 20), len = 300 + Math.floor(pick() * 3500);
      sig = cat(sig, say(id, len, 0.04 + pick() * 0.08));
      expected.push('w' + id);
      n++;
      spokenMs += sig.length / 16;
      await r.play(sig);
    }
    await r.play(quiet(5000));
    await wait(r, 3000);
    expect(n).toBeGreaterThan(100);
    expect(r.words()).toEqual(expected);
    expect(r.tx.calls.length).toBe(n);
    expect(r.tx.maxFly).toBeLessThanOrEqual(2);
    expect(r.heard.map((h) => h.id)).toEqual(r.heard.map((_, i) => i + 1));
    for (let i = 1; i < r.heard.length; i++) expect(r.heard[i].from).toBeGreaterThan(r.heard[i - 1].to - 1);
    r.ear.stop();
  }, 120000);

  it('two people back to back are two sentences in order; a short gap is kept as one clip with both', async () => {
    BG = 0.003;
    const r = rig();
    await start(r);
    await r.play(cat(quiet(1000), say(3, 700), quiet(1000), say(4, 900), quiet(2000)));
    await wait(r, 1500);
    expect(r.words()).toEqual(['w3', 'w4']);
    await r.play(cat(quiet(1000), say(5, 700), quiet(300), say(6, 900), quiet(2000)));
    await wait(r, 1500);
    expect(r.words()).toEqual(['w3', 'w4', 'w5 w6']);
    r.ear.stop();
  });

  it('speaking during an upload: nothing is lost and the app\'s own words do not come back as an answer', async () => {
    BG = 0.003;
    const r = rig({ latency: () => 3000, texts: { 9: 'say yes or no for lakshmi' } });
    await start(r);
    await r.play(cat(quiet(1000), say(3, 800)));
    await r.play(quiet(1000)); // sentence A is cut and uploading for 3 s
    r.ear.speaking('say yes or no for lakshmi');
    await r.play(add(voice(9, 1800, 0.02), quiet(1800)));
    r.ear.speaking(null);
    await r.play(cat(quiet(2300), say(4, 500), quiet(1500)));
    await wait(r, 5000);
    expect(r.words()).toEqual(['w3', 'w4']);
    r.ear.stop();
  });

  it('delivers in spoken order when uploads finish out of order, two at a time', async () => {
    BG = 0.003;
    const lat = [3500, 1500, 200, 200];
    const r = rig({ latency: (n) => lat[n - 1] ?? 200 });
    await start(r);
    const sig = cat(quiet(1000), say(1, 500), quiet(1000), say(2, 500), quiet(1000), say(3, 500), quiet(1000), say(4, 500), quiet(1500));
    await r.play(sig);
    await wait(r, 6000);
    expect(r.words()).toEqual(['w1', 'w2', 'w3', 'w4']);
    expect(r.tx.maxFly).toBeLessThanOrEqual(2);
    r.ear.stop();
  });

  it('network down for 20 s and back: nothing lost, state says reconnecting, mic stays open, back-off follows', async () => {
    BG = 0.003;
    const r = rig();
    await start(r);
    await r.play(quiet(1000));
    r.tx.down = true;
    const t0 = r.clock.now();
    const sig = cat(...[1, 2, 3, 4, 5, 6].map((id) => cat(say(id, 500), quiet(2800))));
    await r.play(sig);
    expect(r.states).toContain('reconnecting');
    expect(r.ear.state()).toBe('reconnecting');
    expect(r.gum.calls).toBe(1);
    expect(r.gum.streams[0].track.readyState).toBe('live');
    await r.play(quiet(Math.max(0, 20000 - (r.clock.now() - t0))));
    expect(r.heard.length).toBe(0);
    r.tx.down = false;
    await r.play(quiet(8000));
    await wait(r, 2000);
    expect(r.words()).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(r.ear.state()).toBe('listening');
    // the first sentence was tried again after about 0.5, 1, 2, 4 s, then every 5 s
    const first = r.tx.calls.filter((c) => c.ids[0] === 1).map((c) => c.at);
    const gaps = first.slice(1, 6).map((t, i) => t - first[i]);
    expect(gaps[0]).toBeGreaterThanOrEqual(500);
    expect(gaps[0]).toBeLessThan(1100);
    expect(gaps[1]).toBeGreaterThanOrEqual(1000);
    expect(gaps[2]).toBeGreaterThanOrEqual(2000);
    expect(gaps[3]).toBeGreaterThanOrEqual(4000);
    for (const g of gaps.slice(4)) expect(g).toBeLessThan(6500);
    r.ear.stop();
  }, 60000);

  it('one sentence the server cannot read does not hold up the ones after it', async () => {
    BG = 0.003;
    let lost = 0;
    const r = rig({ reject: (ids: number[]) => ids.includes(1), onLost: () => { lost++; } });
    await start(r);
    await r.play(cat(quiet(1000), say(1, 500), quiet(1000), say(2, 500), quiet(1000), say(3, 500), quiet(1500)));
    await wait(r, 4000);
    expect(r.words()).toEqual(['w2', 'w3']);
    expect(lost).toBe(1);
    expect(r.ear.state()).toBe('listening');
    r.ear.stop();
  });

  it('drops a clip after 60 s of failing, but keeps the mic and the later ones', async () => {
    BG = 0.003;
    const r = rig();
    await start(r);
    r.tx.down = true;
    await r.play(cat(quiet(500), say(1, 500), quiet(1500)));
    await r.play(quiet(65000));
    r.tx.down = false;
    await r.play(cat(say(2, 500), quiet(1500)));
    await wait(r, 2000);
    expect(r.words()).toEqual(['w2']);
    r.ear.stop();
  }, 60000);

  it('after 3 failures with the browser recogniser online it switches to it, and tries the server again after 60 s', async () => {
    BG = 0.003;
    let path: 'sarvam' | 'browser' = 'sarvam';
    const r = rig({ recognizer: true, path: () => path });
    await start(r);
    r.tx.down = true;
    await r.play(cat(quiet(500), say(1, 500), quiet(1500)));
    await wait(r, 8000);
    expect(r.recs.length).toBe(1);
    expect(r.failedPaths).toEqual(['sarvam']);
    // the mic is handed to the recogniser; the browser hears words
    expect(r.gum.streams[0].track.stopped).toBe(true);
    r.recs[0].say([{ final: true, alts: ['hello there', 'hello they'] }]);
    await wait(r, 500);
    expect(r.words()).toContain('hello there');
    expect(r.heard[r.heard.length - 1].via).toBe('browser');
    // 60 s later the server is tried again
    path = 'sarvam';
    r.tx.down = false;
    await wait(r, 60000);
    expect(r.gum.calls).toBe(2);
    expect(r.recs[r.recs.length - 1].aborted).toBe(true);
    r.ear.stop();
  }, 60000);

  it('a refused server hands over on the first sentence and asks for that sentence again at once', async () => {
    BG = 0.003;
    let lost = 0;
    const r = rig({ recognizer: true, refuse: true, onLost: () => lost++ });
    await start(r);
    r.tx.down = true;
    await r.play(cat(quiet(500), say(1, 500), quiet(1500)));
    await wait(r, 1500);
    expect(r.recs.length).toBe(1);
    expect(r.tx.calls.length).toBeLessThanOrEqual(2);
    expect(lost).toBe(1);
    r.ear.stop();
  }, 60000);

  it('a server that stays broken is tried less and less often, so the recogniser keeps listening', async () => {
    BG = 0.003;
    let lost = 0;
    const r = rig({ recognizer: true, onLost: () => lost++ });
    await start(r);
    r.tx.down = true;
    await r.play(cat(quiet(500), say(1, 500), quiet(1500)));
    await wait(r, 8000);
    expect(lost).toBe(1);
    await wait(r, 60000);
    expect(r.gum.calls).toBe(2);
    await r.play(cat(quiet(500), say(2, 500), quiet(1500)));
    await wait(r, 8000);
    expect(lost).toBe(2);
    await wait(r, 60000);
    expect(r.gum.calls).toBe(2);
    await wait(r, 60000);
    expect(r.gum.calls).toBe(3);
    r.ear.stop();
  }, 60000);

  it('does not switch to the browser when the phone is offline, and keeps every sentence', async () => {
    BG = 0.003;
    let online = false;
    const r = rig({ recognizer: true, online: () => online });
    await start(r);
    r.tx.down = true;
    await r.play(cat(quiet(500), say(1, 500), quiet(1500), say(2, 500), quiet(8000)));
    expect(r.recs.length).toBe(0);
    expect(r.ear.state()).toBe('reconnecting');
    online = true; r.tx.down = false;
    await r.play(quiet(7000));
    expect(r.words()).toEqual(['w1', 'w2']);
    r.ear.stop();
  }, 60000);

  it('an empty transcript is dropped quietly', async () => {
    BG = 0.003;
    const r = rig({ texts: { 3: '' } });
    await start(r);
    const sig = cat(quiet(1000), say(3, 600), quiet(1500), say(4, 600), quiet(1500));
    await r.play(sig);
    await wait(r, 1000);
    expect(r.words()).toEqual(['w4']);
    expect(r.ear.state()).toBe('listening');
    r.ear.stop();
  });

  it('a loud fan plus a soft voice', async () => {
    BG = 0.02;
    const r = rig();
    await start(r);
    await r.play(quiet(20000));
    expect(r.tx.calls.length).toBe(0);
    await r.play(cat(say(5, 1000, 0.045), quiet(2000), say(6, 700, 0.045), quiet(2000)));
    await wait(r, 1000);
    expect(r.words()).toEqual(['w5', 'w6']);
    expect(r.tx.calls.length).toBe(2);
    r.ear.stop();
    BG = 0.003;
  });

  it('reports the level while listening and hearing', async () => {
    BG = 0.003;
    const r = rig();
    const levels: number[] = [];
    // a second ear is not needed: watch the first one's events through the rig
    const ear2 = createEar({ onHeard() {}, onLevel: (v) => levels.push(v) }, {
      getUserMedia: async () => { const s = new Stream(); r.gum.streams.push(s); return s as any; },
      AudioContext: function () { const c = new Ctx(16000, false, false); r.ctxs.push(c); return c; } as any,
      AudioWorkletNode: WNode as any,
      micPath: () => 'sarvam', now: r.clock.now, setTimeout: r.clock.setTimeout, clearTimeout: r.clock.clearTimeout,
      onVisible: () => () => {}, transcribe: async () => '',
    });
    await ear2.start('en');
    await r.play(cat(quiet(1000), say(3, 1000, 0.1), quiet(1500)));
    expect(levels.length).toBeGreaterThan(20);
    expect(Math.max(...levels)).toBeGreaterThan(0.3);
    expect(Math.min(...levels)).toBeLessThan(0.1);
    expect(Math.max(...levels)).toBeLessThanOrEqual(1);
    ear2.stop();
  });

  it('shows hearing while a voice is on', async () => {
    BG = 0.003;
    const r = rig();
    await start(r);
    await r.play(cat(quiet(1000), say(3, 1500, 0.1)));
    expect(r.ear.state()).toBe('hearing');
    await r.play(quiet(2000));
    expect(r.ear.state()).toBe('listening');
    r.ear.stop();
  });

  it('typed words join the same queue, in order', async () => {
    BG = 0.003;
    const r = rig({ latency: () => 2500 });
    await start(r);
    await r.play(cat(quiet(1000), say(3, 500), quiet(1300)));
    r.ear.type('  500  ');
    r.ear.type('   ');
    await wait(r, 4000);
    expect(r.words()).toEqual(['w3', '500']);
    expect(r.heard[1].via).toBe('typed');
    r.ear.stop();
  });
});

describe('echo, through the whole ear', () => {
  const setup = async (texts: Record<number, string> = { 9: 'ramya savings 500 rupees correct' }) => {
    BG = 0.003;
    const r = rig({ texts });
    await r.ear.start('te');
    await tick();
    await r.play(quiet(1500));
    return r;
  };

  it('drops the app\'s own words heard back, even after its line has ended', async () => {
    const r = await setup();
    r.ear.speaking('Ramya, savings 500 rupees, correct?');
    await r.play(add(voice(9, 1500, 0.03), quiet(1500)));
    r.ear.speaking(null);
    await r.play(cat(quiet(300), say(9, 1000, 0.03), quiet(2500))); // the room rings on after the line
    await wait(r, 1000);
    expect(r.words()).toEqual([]);
    r.ear.stop();
  });

  it('keeps short answers right after the line: present, yes, no, 500, a name', async () => {
    const r = await setup({ 9: 'ramya savings 500 rupees correct', 1: 'present', 2: 'yes', 3: 'no', 4: '500', 5: 'lakshmi' });
    for (const id of [1, 2, 3, 4, 5]) {
      r.ear.speaking('Ramya savings 500 rupees correct');
      await r.play(add(voice(9, 1000, 0.02), quiet(1000)));
      r.ear.speaking(null);
      await r.play(cat(quiet(100), say(id, 400, 0.08), quiet(1500)));
    }
    await wait(r, 1000);
    expect(r.words()).toEqual(['present', 'yes', 'no', '500', 'lakshmi']);
    r.ear.stop();
  });

  it('gives only the answer when the app\'s words come first and the answer follows in one sentence', async () => {
    const r = await setup();
    r.ear.speaking('Ramya savings 500 rupees correct');
    await r.play(add(cat(voice(9, 1500, 0.04), quiet(100), voice(4, 400, 0.1)), quiet(2000)));
    r.ear.speaking(null);
    await r.play(quiet(2000));
    await wait(r, 1000);
    expect(r.words()).toEqual(['w4']);
    r.ear.stop();
  });

  it('keeps the same words when the member says them herself later', async () => {
    const r = await setup();
    r.ear.speaking('Ramya savings 500 rupees correct');
    await r.play(add(voice(9, 1500, 0.03), quiet(1500)));
    r.ear.speaking(null);
    await r.play(quiet(2600));
    await r.play(cat(say(9, 1500, 0.1), quiet(2000)));
    await wait(r, 1000);
    expect(r.words()).toEqual(['ramya savings 500 rupees correct']);
    r.ear.stop();
  });

  it('fires barge-in once, after about 350 ms of a clearly louder voice', async () => {
    const r = await setup();
    const t0 = r.clock.now();
    r.ear.speaking('Ramya savings 500 rupees correct');
    await r.play(add(voice(9, 1000, 0.02), quiet(1000)));
    const at = r.clock.now();
    await r.play(cat(say(4, 1500, 0.15), quiet(1000)));
    expect(r.barge.length).toBe(1);
    const lag = r.barge[0] - at;
    expect(lag).toBeGreaterThanOrEqual(330);
    expect(lag).toBeLessThanOrEqual(900);
    expect(at).toBeGreaterThan(t0);
    r.ear.stop();
  });

  it('does not fire barge-in for the app\'s own leak, a knock, or between lines', async () => {
    const r = await setup();
    r.ear.speaking('Ramya savings 500 rupees correct');
    await r.play(add(voice(9, 3000, 0.02), quiet(3000)));
    await r.play(add(quiet(500), voice(3, 100, 0.2))); // a knock
    await r.play(quiet(1000));
    r.ear.speaking(null);
    await r.play(cat(say(4, 1500, 0.15), quiet(1000))); // no line playing: nothing to interrupt
    expect(r.barge.length).toBe(0);
    r.ear.stop();
  });
});

describe('ear on the browser path', () => {
  const brow = () => rig({ recognizer: true, path: () => 'browser' });

  it('runs one continuous recogniser with interim results and the right language', async () => {
    const r = brow();
    expect(await r.ear.start('hi')).toBe('listening');
    expect(r.recs.length).toBe(1);
    expect(r.recs[0]).toMatchObject({ continuous: true, interimResults: true, lang: 'hi-IN', started: 1 });
    expect(r.gum.calls).toBe(0);
    r.recs[0].say([{ final: false, alts: ['ram'] }]);
    r.recs[0].say([{ final: false, alts: ['ramya present'] }]);
    expect(r.interim).toEqual(['ram', 'ramya present']);
    expect(r.ear.state()).toBe('hearing');
    r.recs[0].say([{ final: true, alts: ['ramya present', 'ramya presents'] }]);
    await wait(r, 400);
    expect(r.heard.length).toBe(1);
    expect(r.heard[0].alts).toEqual(['ramya present', 'ramya presents']);
    expect(r.heard[0].via).toBe('browser');
    expect(r.ear.state()).toBe('listening');
    r.ear.stop();
  });

  it('restarts 150 ms after every end, 3 s sessions through 2 minutes, and delivers each final once', async () => {
    const r = brow();
    await r.ear.start('te');
    const said: string[] = [];
    for (let i = 0; i < 40; i++) {
      const rec = r.recs[r.recs.length - 1];
      expect(rec.aborted).toBe(false);
      await wait(r, 1500);
      const text = 'sentence ' + i;
      rec.say([{ final: true, alts: [text] }]);
      said.push(text);
      await wait(r, 1500);
      const before = r.clock.now();
      rec.end();
      await wait(r, 149);
      expect(r.recs.length).toBe(i + 1);
      await wait(r, 2);
      expect(r.recs.length).toBe(i + 2);
      expect(r.recs[i + 1].born - before).toBe(150);
    }
    expect(r.words()).toEqual(said);
    r.ear.stop();
  });

  it('a recogniser that freezes with no end event is replaced, and the next sentence is heard', async () => {
    const r = brow();
    await r.ear.start('te');
    await wait(r, 10000);
    expect(r.recs.length).toBe(1);
    await wait(r, 6000);
    expect(r.recs[0].aborted).toBe(true);
    expect(r.recs.length).toBe(2);
    r.recs[1].say([{ final: true, alts: ['padma paid'] }]);
    await wait(r, 400);
    expect(r.words()).toEqual(['padma paid']);
    r.ear.stop();
  });

  it('words spanning a restart: the half-heard sentence is delivered, then the rest', async () => {
    const r = brow();
    await r.ear.start('te');
    r.recs[0].say([{ final: false, alts: ['ramya'] }]);
    await wait(r, 100);
    r.recs[0].end(); // the session ends before "ramya" became final
    await wait(r, 200);
    expect(r.words()).toEqual(['ramya']);
    r.recs[1].say([{ final: true, alts: ['present'] }]);
    await wait(r, 400);
    expect(r.words()).toEqual(['ramya', 'present']);
    // a new session that starts with the same words and goes on: only the new words come out
    r.recs[1].say([{ final: true, alts: ['present'] }, { final: false, alts: ['lakshmi savings'] }]);
    r.recs[1].end();
    await wait(r, 200);
    r.recs[2].say([{ final: true, alts: ['lakshmi savings 500'] }]);
    await wait(r, 400);
    expect(r.words()).toEqual(['ramya', 'present', 'lakshmi savings', '500']);
    r.ear.stop();
  });

  it('Android repeating or growing a final is one sentence', async () => {
    const r = brow();
    await r.ear.start('te');
    r.recs[0].say([{ final: true, alts: ['100'] }]);
    r.recs[0].say([{ final: true, alts: ['100'] }, { final: true, alts: ['100'] }]);
    r.recs[0].say([{ final: true, alts: ['100'] }, { final: true, alts: ['100'] }, { final: true, alts: ['100 rupees'] }]);
    await wait(r, 600);
    expect(r.words()).toEqual(['100 rupees']);
    r.recs[0].say([{ final: true, alts: ['100'] }, { final: true, alts: ['100'] }, { final: true, alts: ['100 rupees'] }, { final: true, alts: ['present'] }]);
    await wait(r, 600);
    expect(r.words()).toEqual(['100 rupees', 'present']);
    r.ear.stop();
  });

  it('the same word said again for the next member is a new sentence', async () => {
    const r = brow();
    await r.ear.start('en');
    r.recs[0].say([{ final: true, alts: ['paid'] }]);
    await wait(r, 2500);
    r.recs[0].say([{ final: true, alts: ['paid'] }, { final: true, alts: ['paid'] }]);
    await wait(r, 600);
    expect(r.words()).toEqual(['paid', 'paid']);
    r.ear.stop();
  });

  it('keeps restarting through errors with growing waits, up to 2 s, and resets once it hears; silence ends nothing', async () => {
    const r = brow();
    await r.ear.start('te');
    const gaps: number[] = [];
    for (let i = 0; i < 7; i++) {
      const rec = r.recs[r.recs.length - 1];
      const t = r.clock.now();
      rec.fail('network');
      rec.end();
      await wait(r, 2100);
      gaps.push(r.recs[r.recs.length - 1].born - t);
    }
    expect(gaps).toEqual([150, 300, 600, 1200, 2000, 2000, 2000]);
    expect(r.ear.state()).toBe('reconnecting');
    // it hears: the wait is short again
    r.recs[r.recs.length - 1].say([{ final: false, alts: ['hello'] }]);
    expect(r.ear.state()).toBe('hearing');
    const t = r.clock.now();
    r.recs[r.recs.length - 1].end();
    await wait(r, 400);
    expect(r.recs[r.recs.length - 1].born - t).toBe(150);
    // quiet rooms: no-speech errors forever, never denied, never stopped
    const n0 = r.recs.length;
    for (let i = 0; i < 12; i++) {
      await wait(r, 5000);
      r.recs[r.recs.length - 1].fail('no-speech');
      r.recs[r.recs.length - 1].end();
      await wait(r, 200);
      expect(r.recs.length).toBe(n0 + i + 1);
    }
    expect(['listening', 'reconnecting']).toContain(r.ear.state());
    r.ear.stop();
  });

  it('a refused permission is denied and nothing restarts', async () => {
    const r = brow();
    await r.ear.start('te');
    r.recs[0].fail('not-allowed');
    r.recs[0].end();
    await wait(r, 10000);
    expect(r.ear.state()).toBe('denied');
    expect(r.states[r.states.length - 1]).toBe('denied');
    expect(r.recs.length).toBe(1);
    expect(r.clock.pending()).toBe(0);
  });

  it('drops the app\'s echo and strips it from an answer, like the server path', async () => {
    const r = brow();
    await r.ear.start('te');
    r.ear.speaking('Ramya savings 500 rupees correct');
    r.recs[0].say([{ final: true, alts: ['ramya savings 500 rupees correct'] }]);
    await wait(r, 400);
    expect(r.words()).toEqual([]);
    r.recs[0].say([{ final: true, alts: ['ramya savings 500 rupees correct'] }, { final: true, alts: ['ramya savings 500 rupees correct yes'] }]);
    await wait(r, 400);
    expect(r.words()).toEqual(['yes']);
    r.ear.speaking(null);
    r.recs[0].say([{ final: true, alts: ['ramya savings 500 rupees correct'] }, { final: true, alts: ['ramya savings 500 rupees correct yes'] }, { final: true, alts: ['present'] }]);
    await wait(r, 400);
    expect(r.words()).toEqual(['yes', 'present']);
    r.ear.stop();
  });

  it('barge-in from words that are not the app\'s', async () => {
    const r = brow();
    await r.ear.start('te');
    r.ear.speaking('Ramya savings 500 rupees correct');
    r.recs[0].say([{ final: false, alts: ['ramya savings'] }]);
    expect(r.barge.length).toBe(0);
    r.recs[0].say([{ final: false, alts: ['no wait stop'] }]);
    r.recs[0].say([{ final: false, alts: ['no wait stop it'] }]);
    expect(r.barge.length).toBe(1);
    r.ear.stop();
  });

  it('no recogniser and no mic is unsupported', async () => {
    const r = rig({ recognizer: false, path: () => 'browser' });
    expect(await r.ear.start('te')).toBe('unsupported');
    expect(r.ear.state()).toBe('unsupported');
  });

  it('changing language restarts the recogniser in the new language', async () => {
    const r = brow();
    await r.ear.start('te');
    r.ear.setLang('en');
    await wait(r, 200);
    expect(r.recs.length).toBe(2);
    expect(r.recs[0].aborted).toBe(true);
    expect(r.recs[1].lang).toBe('en-IN');
    r.ear.stop();
  });
});

describe('ear, permission and mic trouble', () => {
  it('permission refused: denied, no retry, no sound path left open', async () => {
    const e = Object.assign(new Error('no'), { name: 'NotAllowedError' });
    const r = rig({ gumFail: e, recognizer: true });
    expect(await r.ear.start('te')).toBe('denied');
    await wait(r, 30000);
    expect(r.ear.state()).toBe('denied');
    expect(r.gum.calls).toBe(1);
    expect(r.recs.length).toBe(0);
    expect(r.clock.pending()).toBe(0);
    // she allows the mic and taps again
    r.gum.fail = null;
    expect(await r.ear.start('te')).toBe('listening');
    r.ear.stop();
  });

  it('the mic track ends: it opens the mic again by itself and keeps hearing', async () => {
    BG = 0.003;
    const r = rig();
    await r.ear.start('te');
    await tick();
    await r.play(cat(quiet(1000), say(3, 500), quiet(1500)));
    r.gum.streams[0].track.end();
    await wait(r, 100);
    expect(r.states).toContain('opening');
    expect(r.gum.calls).toBe(2);
    expect(r.ctxs[0].closed).toBe(true);
    expect(r.ear.state()).toBe('listening');
    await r.play(cat(quiet(1000), say(4, 500), quiet(1500)));
    await wait(r, 1000);
    expect(r.words()).toEqual(['w3', 'w4']);
    r.ear.stop();
  });

  it('keeps trying while the mic is busy, then recovers', async () => {
    BG = 0.003;
    const r = rig();
    await r.ear.start('te');
    await tick();
    r.gum.fail = Object.assign(new Error('busy'), { name: 'NotReadableError' });
    r.gum.streams[0].track.end();
    await wait(r, 6000);
    expect(r.gum.calls).toBeGreaterThan(3);
    expect(r.ear.state()).toBe('opening');
    r.gum.fail = null;
    await wait(r, 6000);
    expect(r.ear.state()).toBe('listening');
    await r.play(cat(quiet(1000), say(4, 500), quiet(1500)));
    await wait(r, 1000);
    expect(r.words()).toEqual(['w4']);
    r.ear.stop();
  });

  it('a suspended audio context (phone call, hidden tab) is resumed, or the mic is reopened when it will not resume', async () => {
    BG = 0.003;
    const r = rig();
    await r.ear.start('te');
    await tick();
    r.ctxs[0].suspend('interrupted');
    await wait(r, 100);
    expect(r.ctxs[0].state).toBe('running');
    expect(r.gum.calls).toBe(1);
    r.ctxs[0].stuck = true;
    r.ctxs[0].suspend('suspended');
    await wait(r, 1500);
    expect(r.gum.calls).toBe(2);
    expect(r.ctxs.length).toBe(2);
    expect(r.ctxs[1].state).toBe('running');
    await r.play(cat(quiet(1000), say(4, 500), quiet(1500)));
    await wait(r, 1000);
    expect(r.words()).toEqual(['w4']);
    r.ear.stop();
  });

  it('on becoming visible again it checks the mic at once', async () => {
    BG = 0.003;
    const r = rig();
    await r.ear.start('te');
    await tick();
    r.ctxs[0].state = 'suspended'; // no state event, as some phones do
    r.visible();
    await wait(r, 50);
    expect(r.ctxs[0].state).toBe('running');
    r.gum.streams[0].track.readyState = 'ended';
    r.visible();
    await wait(r, 700);
    expect(r.gum.calls).toBe(2);
    r.ear.stop();
  });

  it('stop mid sentence releases everything and nothing arrives afterwards; start works again', async () => {
    BG = 0.003;
    const r = rig({ latency: () => 2000 });
    await r.ear.start('te');
    await tick();
    await r.play(cat(quiet(1000), say(3, 500), quiet(1200))); // one sentence is uploading
    await r.play(say(4, 700, 0.1)); // and another is half said
    r.ear.stop();
    expect(r.ear.state()).toBe('off');
    expect(r.gum.streams[0].track.stopped).toBe(true);
    expect(r.ctxs[0].closed).toBe(true);
    expect(r.unVisible()).toBe(1);
    await wait(r, 90000);
    expect(r.heard.length).toBe(0);
    expect(r.clock.pending()).toBe(0);
    expect(r.states[r.states.length - 1]).toBe('off');
    // again
    expect(await r.ear.start('te')).toBe('listening');
    expect(r.gum.calls).toBe(2);
    await r.play(cat(quiet(1000), say(5, 500), quiet(1500)));
    await wait(r, 3000);
    expect(r.words()).toEqual(['w5']);
    r.ear.stop();
    r.ear.stop(); // a second stop is harmless
    expect(r.clock.pending()).toBe(0);
  });

  it('stop while the mic is still opening leaves nothing open', async () => {
    const r = rig();
    const p = r.ear.start('te');
    r.ear.stop();
    await p;
    await tick();
    await tick();
    expect(r.ear.state()).toBe('off');
    for (const s of r.gum.streams) expect(s.track.stopped).toBe(true);
    for (const c of r.ctxs) expect(c.closed).toBe(true);
  });
});
