// The offline read-back voice: when a read-back goes to it, and its storage on the phone. The voice worker is mocked.
import { afterEach, describe, expect, it, vi } from 'vitest';

const texts = (value: string) => ({ te: value, hi: value, en: value });
const wav = () => new Blob(['RIFF'], { type: 'audio/wav' });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.doUnmock('../src/voicepack/sayStore'); vi.doUnmock('../src/voicepack/say'); vi.doUnmock('../src/voicepack/piper'); });

async function setup(o: { ready?: boolean; langs?: string[]; online?: boolean; voices?: string[]; synth?: () => Promise<Blob>; warm?: () => Promise<boolean> } = {}) {
  vi.resetModules(); vi.useFakeTimers();
  const say = vi.fn<(text: string, lang: string, slow: number) => Promise<Blob>>(o.synth ?? (async () => wav()));
  vi.doMock('../src/voicepack/sayStore', () => ({ voicePackReady: (l: string) => (o.ready ?? true) && (o.langs ?? ['te']).includes(l), scanVoicePacks: async () => {}, onVoicePackChange: () => () => {} }));
  vi.doMock('../src/voicepack/say', () => ({ sayOffline: say, warmVoicePack: o.warm ?? (async () => true) }));
  class Synth {
    cancel = vi.fn(); speak = vi.fn(); addEventListener() {}
    getVoices() { return (o.voices ?? []).map((l) => ({ lang: l, name: l, voiceURI: l })); }
    get speaking() { return false; } get pending() { return false; }
  }
  const synth = new Synth();
  const made: { src: string; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; onended?: () => void; onplaying?: () => void }[] = [];
  class Audio {
    pause = vi.fn(); play = vi.fn(async () => {}); onended?: () => void; onerror?: () => void; onplaying?: () => void;
    constructor(public src: string) { made.push(this); }
  }
  vi.stubGlobal('SpeechSynthesis', Synth); vi.stubGlobal('window', { speechSynthesis: synth });
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} }); vi.stubGlobal('Audio', Audio);
  vi.stubGlobal('navigator', { onLine: o.online ?? false });
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:voice-' + made.length);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const speech = await import('../src/speech'), sarvam = await import('../src/sarvam');
  sarvam.resetSarvam({ sarvam: false, voices: [] });
  return { synth, made, say, ...speech, sarvam };
}

describe('when a read-back uses the offline voice', () => {
  it('offline with no Telugu voice: says the read-back with the offline voice and ends the turn', async () => {
    const s = await setup();
    const ended = vi.fn(), started = vi.fn();
    expect(s.speak(texts('లక్ష్మి గారు, పొదుపు 2,500. సరేనా?'), 'te', undefined, started, ended)).toBe('te');
    await vi.advanceTimersByTimeAsync(0);
    // amounts reach the voice as words
    expect(s.say.mock.calls.map((c) => c[0])).toEqual(['లక్ష్మి గారు, పొదుపు రెండు వేల ఐదు వందలు.', 'సరేనా?']);
    expect(s.made).toHaveLength(1); expect(s.synth.speak).not.toHaveBeenCalled();
    s.made[0].onplaying?.(); expect(started).toHaveBeenCalled();
    s.made[0].onended?.(); await vi.advanceTimersByTimeAsync(0);
    expect(s.made).toHaveLength(2); expect(ended).not.toHaveBeenCalled();
    s.made[1].onended?.(); await vi.advanceTimersByTimeAsync(0);
    expect(ended).toHaveBeenCalledTimes(1); expect(s.speechIdle()).toBe(true);
  });

  it('online with no Telugu voice on the phone: still the offline voice', async () => {
    const s = await setup({ online: true, voices: ['hi-IN', 'en-IN'] });
    expect(s.offlineVoiceFirst('te')).toBe(true);
    s.speak(texts('సరేనా?'), 'te'); await vi.advanceTimersByTimeAsync(0);
    expect(s.say).toHaveBeenCalledTimes(1); expect(s.synth.speak).not.toHaveBeenCalled();
  });

  it('online with a Telugu voice: the phone voice, as before', async () => {
    const s = await setup({ online: true, voices: ['te-IN'] });
    expect(s.offlineVoiceFirst('te')).toBe(false);
    s.speak(texts('సరేనా?'), 'te'); await vi.advanceTimersByTimeAsync(0);
    expect(s.say).not.toHaveBeenCalled(); expect(s.synth.speak).toHaveBeenCalledTimes(1);
  });

  it('not downloaded: the phone voice, and a language with no offline voice is never sent to it', async () => {
    const s = await setup({ ready: false });
    expect(s.offlineVoiceFirst('te')).toBe(false); expect(s.offlineVoiceFirst('hi')).toBe(false);
    s.speak(texts('ठीक है?'), 'hi'); await vi.advanceTimersByTimeAsync(0);
    expect(s.say).not.toHaveBeenCalled();
  });

  it('with the offline voice, Telugu counts as a voice the phone has', async () => {
    const s = await setup();
    expect(s.voiceState('te')).toBe('yes');
    const off = await setup({ ready: false, online: true, voices: ['en-IN'] });
    expect(off.voiceState('te')).toBe('no');
  });

  it('a slow voice never holds the turn: the phone voice takes over after the time limit', async () => {
    const s = await setup({ voices: ['te-IN'], synth: () => new Promise<Blob>(() => {}) });
    const ended = vi.fn();
    s.speak(texts('సరేనా?'), 'te', undefined, undefined, ended);
    await vi.advanceTimersByTimeAsync(s.OFFLINE_VOICE_MS - 1);
    expect(s.synth.speak).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(s.synth.speak).toHaveBeenCalledTimes(1); expect(s.made).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(20000);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('loading the voice has its own time limit, so a slow load does not cut the first sentence short', async () => {
    const after = <T,>(ms: number, v: T) => new Promise<T>((ok) => setTimeout(() => ok(v), ms));
    const s = await setup({ voices: ['te-IN'], warm: () => after(15000, true), synth: () => after(21000, wav()) });
    s.speak(texts('సరేనా?'), 'te');
    await vi.advanceTimersByTimeAsync(21000);
    expect(s.made).toHaveLength(1); expect(s.synth.speak).not.toHaveBeenCalled();
  });

  it('a voice that never loads gives way to the phone voice after the load limit', async () => {
    const s = await setup({ voices: ['te-IN'], warm: () => new Promise<boolean>(() => {}), synth: () => new Promise<Blob>(() => {}) });
    s.speak(texts('సరేనా?'), 'te');
    await vi.advanceTimersByTimeAsync(s.OFFLINE_LOAD_MS - 1);
    expect(s.synth.speak).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(s.synth.speak).toHaveBeenCalledTimes(1);
  });

  it('a failed voice with no phone voice still ends the read-back, so the meeting goes on', async () => {
    const s = await setup({ synth: async () => { throw new Error('worker'); } });
    const ended = vi.fn();
    s.speak(texts('సరేనా?'), 'te', undefined, undefined, ended);
    await vi.advanceTimersByTimeAsync(20000);
    expect(ended).toHaveBeenCalledTimes(1); expect(s.made).toHaveLength(0);
  });

  it('a long read-back is made and played sentence by sentence, ending once', async () => {
    const s = await setup();
    const ended = vi.fn();
    const long = Array.from({ length: 6 }, (_, i) => `వాక్యం ${i + 1} లో పొదుపు వడ్డీ వాయిదా జరిమానా అన్నీ చెప్పాం.`).join(' ');
    s.speak(texts(long), 'te', undefined, undefined, ended);
    await vi.advanceTimersByTimeAsync(0);
    const n = s.say.mock.calls.length;
    expect(n).toBeGreaterThan(1);
    for (let i = 0; i < n; i++) { expect(s.made).toHaveLength(i + 1); s.made[i].onended?.(); await vi.advanceTimersByTimeAsync(0); }
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('"slower" makes the voice speak more slowly', async () => {
    const s = await setup();
    s.setRate(0.6);
    s.speak(texts('సరేనా?'), 'te'); await vi.advanceTimersByTimeAsync(0);
    expect(s.say.mock.calls[0][2]).toBeCloseTo(1.5);
  });

  it('the stop button stops the offline voice and ends the read-back once', async () => {
    const s = await setup();
    const ended = vi.fn();
    s.speak(texts('సరేనా?'), 'te', undefined, undefined, ended);
    await vi.advanceTimersByTimeAsync(0);
    s.synth.cancel();
    expect(s.made[0].pause).toHaveBeenCalled(); expect(ended).toHaveBeenCalledTimes(1); expect(s.speechIdle()).toBe(true);
  });

  it('Tamil offline with no Tamil voice: the Tamil offline voice, with each sentence on its own', async () => {
    const s = await setup({ langs: ['te', 'ta'] });
    expect(s.offlineVoiceFirst('ta')).toBe(true);
    const ended = vi.fn();
    s.speak(texts('லட்சுமி அவர்களே, சேமிப்பு 2,500. சரியா?'), 'ta', undefined, undefined, ended);
    await vi.advanceTimersByTimeAsync(0);
    // espeak-ng reads the digits as Tamil number words itself
    expect(s.say.mock.calls.map((c) => [c[0], c[1]])).toEqual([['லட்சுமி அவர்களே, சேமிப்பு 2,500.', 'ta'], ['சரியா?', 'ta']]);
    s.made[0].onended?.(); await vi.advanceTimersByTimeAsync(0); s.made[1].onended?.(); await vi.advanceTimersByTimeAsync(0);
    expect(ended).toHaveBeenCalledTimes(1); expect(s.synth.speak).not.toHaveBeenCalled();
  });

  it('a language keeps the phone voice when only another language\'s offline voice is downloaded', async () => {
    const s = await setup({ online: true, langs: ['te'], voices: [] });
    expect(s.offlineVoiceFirst('ta')).toBe(false);
    expect(s.voiceState('te')).toBe('yes');
  });

  it('online with the server voice: the server voice first, the offline voice only when it fails', async () => {
    const s = await setup({ online: true });
    s.sarvam.resetSarvam({ sarvam: true, voices: ['priya'] });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['server']) }) as Response));
    s.speak(texts('సరేనా?'), 'te'); await vi.advanceTimersByTimeAsync(0);
    expect(s.say).not.toHaveBeenCalled(); expect(s.made).toHaveLength(1);
    s.made[0].onended?.();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    s.speak(texts('వడ్డీ 70'), 'te'); await vi.advanceTimersByTimeAsync(0);
    expect(s.say).toHaveBeenCalledWith('వడ్డీ డెబ్బై', 'te', 1);
  });
});

// a small in-memory Cache Storage, enough for the store
function fakeCaches() {
  const store = new Map<string, { body: ArrayBuffer; headers: Headers }>();
  const cache = {
    match: async (k: string) => { const x = store.get(k); return x ? new Response(x.body.slice(0), { headers: x.headers }) : undefined; },
    put: async (k: string, r: Response) => { store.set(k, { body: await r.arrayBuffer(), headers: new Headers(r.headers) }); },
    delete: async (k: string) => store.delete(k),
  };
  return { store, caches: { open: async () => cache } };
}

async function storeSetup(modelBytes: number) {
  vi.resetModules();
  vi.doMock('../src/voicepack/piper', async (orig) => {
    const m = await orig<typeof import('../src/voicepack/piper')>();
    return { ...m, VOICES: Object.fromEntries(Object.entries(m.VOICES).map(([l, v]) => [l, { ...v, bytes: 10 }])) };
  });
  const c = fakeCaches();
  vi.stubGlobal('caches', c.caches); vi.stubGlobal('Worker', class {});
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (u: string) => { urls.push(u); return new Response(new Uint8Array(u.endsWith('.onnx') ? modelBytes : 4)); }));
  const st = await import('../src/voicepack/sayStore');
  return { ...c, urls, st };
}

describe('read-back voice storage', () => {
  it('offers a voice only where one with an open licence exists', async () => {
    const { st } = await storeSetup(10);
    for (const l of ['te', 'gu', 'kn', 'mr', 'ta'] as const) expect(st.hasVoicePack(l)).toBe(true);
    for (const l of ['hi', 'en', 'bn', 'ml', 'od'] as const) expect(st.hasVoicePack(l)).toBe(false);
  });

  it('each language downloads its own voice and shares the sound rules; removing one keeps the other', async () => {
    const { st, urls, store } = await storeSetup(10);
    await st.downloadVoicePack('te'); await st.downloadVoicePack('ta');
    expect(urls.filter((u) => u.endsWith('.onnx') && u.includes('piper-voices'))).toEqual([
      expect.stringMatching(/\/te_IN-padmavathi-medium\.onnx$/),
      expect.stringMatching(/^https:\/\/huggingface\.co\/rhasspy\/piper-voices\/resolve\/[0-9a-f]{40}\/ta\/ta_IN\/google\/medium\/ta_IN-google-medium\.onnx$/),
    ]);
    // the sound rules were fetched once for both
    expect(urls.filter((u) => /phonemize/.test(u))).toHaveLength(2);
    await st.removeVoicePack('te');
    expect(st.voicePackReady('ta')).toBe(true); expect(st.voicePackReady('te')).toBe(false);
    expect([...store.keys()].some((k) => /phonemize/.test(k))).toBe(true);
    expect((await st.voicePackFiles('ta')).model.byteLength).toBe(10);
  });

  it('the download size shown is per language', async () => {
    vi.resetModules();
    const st = await import('../src/voicepack/sayStore');
    expect(st.voiceMb('te')).toBe(82); expect(st.voiceMb('ta')).toBe(96); expect(st.voiceMb('mr')).toBe(95);
  });

  it('downloads the pinned model once, keeps it, and finds it again after a restart', async () => {
    const { st, urls, store } = await storeSetup(10);
    const seen: number[] = [];
    await st.downloadVoicePack('te', (f) => seen.push(f));
    expect(st.voicePackReady('te')).toBe(true); expect(seen.at(-1)).toBe(1);
    const model = urls.find((u) => u.endsWith('.onnx'))!;
    expect(model).toMatch(/^https:\/\/huggingface\.co\/rhasspy\/piper-voices\/resolve\/[0-9a-f]{40}\/te\/te_IN\/padmavathi\/medium\/te_IN-padmavathi-medium\.onnx$/);
    expect([...store.keys()].some((k) => k.endsWith('.part'))).toBe(false);
    const files = await st.voicePackFiles('te');
    expect(files.model.byteLength).toBe(10);
    // a fresh page knows only what the scan finds
    const fresh = await import('../src/voicepack/sayStore?again' as string) as typeof st;
    await fresh.scanVoicePacks();
    expect(fresh.voicePackReady('te')).toBe(true);
  });

  it('a download cut short is not kept and not marked ready', async () => {
    const { st, store } = await storeSetup(7);
    await expect(st.downloadVoicePack('te')).rejects.toThrow('cut short');
    expect(st.voicePackReady('te')).toBe(false);
    expect([...store.keys()].some((k) => k.includes('/te/'))).toBe(false);
    await st.scanVoicePacks(); expect(st.voicePackReady('te')).toBe(false);
  });

  it('remove takes the voice and, with the last voice, its sound rules', async () => {
    const { st, store } = await storeSetup(10);
    await st.downloadVoicePack('te');
    const changed = vi.fn(); st.onVoicePackChange(changed);
    await st.removeVoicePack('te');
    expect(st.voicePackReady('te')).toBe(false); expect(changed).toHaveBeenCalled();
    expect([...store.keys()].filter((k) => /phonemize|\/te\//.test(k))).toEqual([]);
    await expect(st.voicePackFiles('te')).rejects.toThrow('voice missing');
  });

  it('refuses a language with no voice', async () => {
    const { st } = await storeSetup(10);
    await expect(st.downloadVoicePack('hi')).rejects.toThrow('no voice');
  });
});

describe('voices trained with Piper 1.5', () => {
  it('joins vowel pairs into the one sound the voice learned, and leaves others alone', async () => {
    const { joinPairs } = await import('../src/voicepack/piper');
    // ^ _ a _ ɪ _ n _ $  ->  ^ _ aɪ _ n _ $
    expect(joinPairs([1, 0, 14, 0, 74, 0, 26, 0, 2])).toEqual([1, 0, 161, 0, 26, 0, 2]);
    expect(joinPairs([1, 0, 14, 0, 26, 0, 74, 0, 2])).toEqual([1, 0, 14, 0, 26, 0, 74, 0, 2]);
    expect(joinPairs([27, 0, 100, 0, 18, 0, 74])).toEqual([165, 0, 164]);
  });

  it('a voice with many speakers is asked for its one chosen speaker', async () => {
    const { synth, VOICES } = await import('../src/voicepack/piper');
    const feeds: Record<string, { data: BigInt64Array }>[] = [];
    const session = { run: async (f: Record<string, unknown>) => { feeds.push(f as never); return { output: { data: new Float32Array(1) } }; } };
    class T { constructor(public type: string, public data: BigInt64Array) {} }
    for (const l of ['te', 'ta'] as const) await synth(T as never, session, [1, 0, 14, 0, 74, 0, 2], VOICES[l]!);
    expect(feeds[0].sid).toBeUndefined(); expect(Array.from(feeds[0].input.data, Number)).toEqual([1, 0, 14, 0, 74, 0, 2]);
    expect(Number(feeds[1].sid.data[0])).toBe(VOICES.ta!.speaker); expect(Array.from(feeds[1].input.data, Number)).toEqual([1, 0, 161, 0, 2]);
  });
});
