import { afterEach, describe, expect, it, vi } from 'vitest';

// The chosen language is the only one ever spoken, whatever the phone's voices or the Sarvam key do.
const texts = { te: 'పొదుపు వంద', hi: 'बचत सौ', en: 'savings hundred' };
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function setup(voiceLangs: string[], caps: { sarvam: boolean; voices: string[] } | null) {
  vi.resetModules(); vi.useFakeTimers();
  const said: { text: string; lang: string }[] = [];
  class Synth {
    cancel = vi.fn(); addEventListener() {}
    speak = vi.fn((u: { text: string; lang: string; voice?: { lang: string } }) => said.push({ text: u.text, lang: u.voice?.lang ?? u.lang }));
    getVoices() { return voiceLangs.map((l) => ({ lang: l, name: l, voiceURI: l })); }
    get speaking() { return false; } get pending() { return false; }
  }
  const synth = new Synth();
  class Audio { pause = vi.fn(); play = vi.fn(async () => {}); onended?: () => void; onerror?: () => void; constructor(public src: string) {} }
  vi.stubGlobal('SpeechSynthesis', Synth); vi.stubGlobal('window', { speechSynthesis: synth });
  vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; voice?: unknown; constructor(public text: string) {} }); vi.stubGlobal('Audio', Audio);
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:x');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const speech = await import('../src/speech'), sarvam = await import('../src/sarvam');
  sarvam.resetSarvam(caps);
  return { said, ...speech, sarvam };
}

describe('never speaks a language other than the chosen one', () => {
  it('Telugu chosen, the phone has only Hindi and English voices: nothing is said, and no Hindi', async () => {
    const s = await setup(['hi-IN', 'en-US'], { sarvam: false, voices: [] });
    const end = vi.fn();
    expect(s.speak(texts, 'te', undefined, undefined, end)).toBeNull();
    await vi.advanceTimersByTimeAsync(10);
    expect(s.said).toEqual([]);
    expect(end).toHaveBeenCalledTimes(1);
  });
  for (const status of [402, 429, 502, 503]) {
    it(`Telugu chosen, no Telugu voice, Sarvam answers ${status}: nothing is said in Hindi`, async () => {
      const s = await setup(['hi-IN', 'en-US'], { sarvam: true, voices: ['priya'] });
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status, json: async () => ({ error: 'x' }), blob: async () => new Blob([]) }) as unknown as Response));
      s.speak(texts, 'te');
      await vi.advanceTimersByTimeAsync(50);
      expect(s.said.filter((x) => x.lang.startsWith('hi'))).toEqual([]);
      expect(s.said).toEqual([]);
    });
  }
  it('Hindi is used for Telugu only when the secretary chose it', async () => {
    const s = await setup(['hi-IN'], { sarvam: false, voices: [] });
    expect(s.speak(texts, 'te', 'hi')).toBe('hi');
    expect(s.said).toEqual([{ text: 'बचत सौ', lang: 'hi-IN' }]);
  });
  it('a Telugu voice speaks Telugu', async () => {
    const s = await setup(['te-IN', 'hi-IN'], { sarvam: false, voices: [] });
    expect(s.speak(texts, 'te')).toBe('te');
    expect(s.said).toEqual([{ text: 'పొదుపు వంద', lang: 'te-IN' }]);
  });
});

describe('a Sarvam refusal is off for the session, other failures wait a minute', () => {
  for (const [status, off] of [[402, true], [401, true], [403, true], [503, true], [429, false], [502, false]] as const) {
    it(`read-back audio answered ${status}: ${off ? 'off until reload' : 'back after a minute'}`, async () => {
      const s = await setup(['en-US'], { sarvam: true, voices: ['priya'] });
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status, blob: async () => new Blob([]) }) as unknown as Response));
      s.speak(texts, 'en');
      await vi.advanceTimersByTimeAsync(50);
      expect(s.sarvam.sarvamUp('tts')).toBe(false);
      await vi.advanceTimersByTimeAsync(61000);
      expect(s.sarvam.sarvamUp('tts')).toBe(!off);
      expect(s.sarvam.sarvamUp('stt')).toBe(!off);
    });
  }
  it('the parse route saying "voice service off" turns the AI reading off for the session', async () => {
    const s = await setup(['en-US'], { sarvam: true, voices: [] });
    s.sarvam.markDown('parse', 'voice service off');
    await vi.advanceTimersByTimeAsync(61000);
    expect(s.sarvam.sarvamUp('parse')).toBe(false);
    expect(s.sarvam.sarvamUp('tts')).toBe(true);
  });
});
