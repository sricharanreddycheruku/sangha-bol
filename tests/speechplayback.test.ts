import { afterEach, describe, expect, it, vi } from 'vitest';

const deferred = <T>() => { let resolve!: (value: T) => void, reject!: (error: Error) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const texts = (value: string) => ({ te: value, hi: value, en: value });
const reply = () => ({ ok: true, blob: async () => new Blob(['sample'], { type: 'audio/wav' }) }) as Response;
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function setup() {
  vi.resetModules(); vi.useFakeTimers();
  class Synth {
    cancel = vi.fn(); speak = vi.fn(); addEventListener() {}
    getVoices() { return [{ lang: 'en-IN', name: 'English', voiceURI: 'en' }]; }
    get speaking() { return false; } get pending() { return false; }
  }
  const synth = new Synth();
  const made: { pause: ReturnType<typeof vi.fn>; src: string; onended?: () => void }[] = [];
  class Audio {
    pause = vi.fn(); play = vi.fn(async () => {}); onended?: () => void; onerror?: () => void; onplaying?: () => void;
    constructor(public src: string) { made.push(this); }
  }
  vi.stubGlobal('SpeechSynthesis', Synth); vi.stubGlobal('window', { speechSynthesis: synth });
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} }); vi.stubGlobal('Audio', Audio);
  let url = 0;
  const create = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:take-' + ++url);
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const speech = await import('../src/speech'), sarvam = await import('../src/sarvam');
  sarvam.resetSarvam({ sarvam: true, voices: ['priya'] });
  return { synth, made, create, revoke, ...speech, sarvam };
}

describe('delayed read-back playback', () => {
  it('never starts audio that arrives after the user stopped the read-back', async () => {
    const s = await setup(), request = deferred<Response>(); vi.stubGlobal('fetch', vi.fn(() => request.promise));
    const ended = vi.fn(); s.speak(texts('first read-back'), 'en', undefined, undefined, ended);
    s.synth.cancel(); request.resolve(reply()); await vi.advanceTimersByTimeAsync(0);
    expect(ended).toHaveBeenCalledTimes(1); expect(s.made).toHaveLength(0); expect(s.create).not.toHaveBeenCalled(); expect(s.speechIdle()).toBe(true);
  });

  it('does not create or leak a stale audio URL after a newer read-back has started', async () => {
    const s = await setup(), first = deferred<Response>(), second = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise));
    const oldEnd = vi.fn(), newEnd = vi.fn();
    s.speak(texts('first read-back'), 'en', undefined, undefined, oldEnd);
    s.speak(texts('second read-back'), 'en', undefined, undefined, newEnd);
    second.resolve(reply()); await vi.advanceTimersByTimeAsync(0);
    first.resolve(reply()); await vi.advanceTimersByTimeAsync(0);
    expect(s.made).toHaveLength(1); expect(s.create).toHaveBeenCalledTimes(1);
    s.synth.cancel(); expect(s.revoke).toHaveBeenCalledTimes(1); expect(s.revoke).toHaveBeenCalledWith(s.made[0].src);
    expect(oldEnd).not.toHaveBeenCalled(); expect(newEnd).toHaveBeenCalledTimes(1);
  });

  it('does not disable the current voice when a replaced request fails late', async () => {
    const s = await setup(), first = deferred<Response>(), second = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise));
    s.speak(texts('first read-back'), 'en'); s.speak(texts('second read-back'), 'en');
    second.resolve(reply()); await vi.advanceTimersByTimeAsync(0);
    first.reject(new Error('old request failed')); await vi.advanceTimersByTimeAsync(0);
    expect(s.sarvam.sarvamUp('tts')).toBe(true); expect(s.made).toHaveLength(1); s.synth.cancel();
  });

  it('stops a stalled audio element before reporting that the read-back has ended', async () => {
    const s = await setup(); vi.stubGlobal('fetch', vi.fn(async () => reply()));
    const ended = vi.fn(); s.speak(texts('stalled read-back'), 'en', undefined, undefined, ended);
    await vi.advanceTimersByTimeAsync(0); expect(s.made).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(30000);
    expect(s.made[0].pause).toHaveBeenCalledTimes(1); expect(ended).toHaveBeenCalledTimes(1);
    expect(s.revoke).toHaveBeenCalledWith(s.made[0].src); expect(s.speechIdle()).toBe(true);
  });
});

describe('queued lines and the server cache', () => {
  it('says queued lines one after another and ends once after the last', async () => {
    const s = await setup(); vi.stubGlobal('fetch', vi.fn(async () => reply()));
    const ended = vi.fn();
    s.speak([texts('Lakshmi present'), texts('Padma?')], 'en', undefined, undefined, ended);
    await vi.advanceTimersByTimeAsync(0);
    expect(s.made).toHaveLength(1);
    s.made[0].onended?.(); await vi.advanceTimersByTimeAsync(0);
    expect(s.made).toHaveLength(2); expect(ended).not.toHaveBeenCalled();
    s.made[1].onended?.(); await vi.advanceTimersByTimeAsync(0);
    expect(ended).toHaveBeenCalledTimes(1);
  });
  it('while the server voice rests, plays a cached line and asks once for one it does not have', async () => {
    const s = await setup();
    s.sarvam.resetSarvam({ sarvam: false, voices: [], ttsCache: true });
    const bodies: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => { const b = JSON.parse(String(init.body)); bodies.push(b); return b.text === 'Padma?' ? reply() : { ok: true, status: 204, blob: async () => new Blob([]) } as unknown as Response; }));
    s.speak(texts('Padma?'), 'en'); await vi.advanceTimersByTimeAsync(0);
    expect(s.made).toHaveLength(1); expect(bodies[0]).toMatchObject({ text: 'Padma?', cached: true });
    s.speak(texts('Rani?'), 'en'); await vi.advanceTimersByTimeAsync(0);
    expect(s.synth.speak).toHaveBeenCalledTimes(1);
    s.speak(texts('Rani?'), 'en'); await vi.advanceTimersByTimeAsync(0);
    expect(bodies).toHaveLength(2); expect(s.synth.speak).toHaveBeenCalledTimes(2);
    expect(s.sarvam.serverCached('Padma?', 'en')).toBe(true);
  });
  it('without a server cache the resting voice goes straight to the phone', async () => {
    const s = await setup();
    s.sarvam.resetSarvam({ sarvam: false, voices: [] });
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    s.speak(texts('Padma?'), 'en'); await vi.advanceTimersByTimeAsync(0);
    expect(fetch).not.toHaveBeenCalled(); expect(s.synth.speak).toHaveBeenCalledTimes(1);
  });
});

describe('warming the server voice', () => {
  it('fetches the coming lines one at a time and stops at the first busy answer', async () => {
    const { warmVoice, sarvam } = await setup();
    vi.useRealTimers();
    const fetch = vi.fn(async () => (fetch.mock.calls.length === 2 ? { ok: false, status: 429 } as Response : reply()));
    vi.stubGlobal('fetch', fetch);
    await warmVoice([texts('one'), texts('two'), texts('three')], 'en');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sarvam.sarvamUp('tts')).toBe(false);
  });
});
