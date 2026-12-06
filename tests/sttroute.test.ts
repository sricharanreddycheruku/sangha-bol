// Which listener hears each language: Gemini for eight, the browser for Hindi and English, the browser for all with no key.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { markDown, resetSarvam } from '../src/sarvam';
import { micPath, setSimulated } from '../src/speech';

describe('mic path by language', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const recorder = (webSpeech: boolean) => {
    setSimulated(false);
    vi.stubGlobal('MediaRecorder', class {});
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => {} } });
    vi.stubGlobal('window', { AudioContext: class {}, ...(webSpeech ? { webkitSpeechRecognition: class {} } : {}) });
  };

  it('sends Telugu and the seven other languages to Gemini and keeps Hindi and English on the browser', () => {
    recorder(true);
    resetSarvam({ sarvam: false, voices: [], stt: 'gemini' });
    for (const l of ['te', 'ta', 'kn', 'ml', 'mr', 'bn', 'gu', 'od'] as const) expect(micPath(l)).toBe('sarvam');
    expect(micPath('hi')).toBe('browser');
    expect(micPath('en')).toBe('browser');
  });

  it('sends Hindi and English to the server when the browser has no recogniser of its own', () => {
    recorder(false);
    resetSarvam({ sarvam: false, voices: [], stt: 'gemini' });
    expect(micPath('hi')).toBe('sarvam');
    expect(micPath('te')).toBe('sarvam');
  });

  it('uses the browser for every language with no key, and for a minute after a busy reply', () => {
    recorder(true);
    resetSarvam({ sarvam: false, voices: [] });
    expect(micPath('te')).toBe('browser');
    resetSarvam({ sarvam: false, voices: [], stt: 'gemini' });
    markDown('stt', new Error('http 429'));
    expect(micPath('te')).toBe('browser');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
    expect(micPath('te')).toBe('sarvam');
    vi.restoreAllMocks();
  });
});
