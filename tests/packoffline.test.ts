// With no internet and the voice pack in, a take that cannot be recorded or heard goes to the keypad: the browser
// recogniser would only sit at "listening", since it needs the internet unless Chrome's own on-phone pack is in.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/voicepack/store', async (orig) => ({ ...(await orig<object>()), packReady: () => true }));
vi.mock('../src/voicepack/listen', () => ({ packTranscribe: () => Promise.reject(new Error('worker')), warmPack: async () => false }));

const { speechIn, setSimulated, micPath } = await import('../src/speech');

describe('offline take with the voice pack', () => {
  afterEach(() => { speechIn.stop(); setSimulated(false); vi.unstubAllGlobals(); });
  const setup = (capture: 'fails' | 'works') => {
    setSimulated(false);
    const browserStart = vi.fn();
    class Context { resume = async () => {}; close = async () => {}; createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData: (b: Float32Array) => b.fill(0) }; } createMediaStreamSource() { return { connect() {} }; } }
    class Recorder {
      static isTypeSupported() { return true; }
      state = 'inactive'; mimeType = 'audio/webm'; ondataavailable?: (e: { data: Blob }) => void; onstop?: () => void;
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['x']) }); this.onstop?.(); }
    }
    class Browser { start = browserStart; stop() {} abort() {} }
    vi.stubGlobal('AudioContext', Context); vi.stubGlobal('MediaRecorder', Recorder);
    vi.stubGlobal('window', { AudioContext: Context, webkitSpeechRecognition: Browser, setTimeout, setInterval });
    vi.stubGlobal('navigator', { onLine: false, mediaDevices: { getUserMedia: () => capture === 'fails' ? Promise.reject(new Error('busy')) : Promise.resolve({ getTracks: () => [{ stop() {} }] }) } });
    return { browserStart };
  };

  it('records on the pack path', () => {
    setup('works');
    expect(micPath('te')).toBe('pack');
  });

  it('a mic that will not open gives the keypad, not a deaf recogniser', async () => {
    const r = setup('fails'), onError = vi.fn(), onEnd = vi.fn();
    speechIn.start('te', { onResult() {}, onError, onEnd });
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
    expect(onError).toHaveBeenCalledWith('network');
    expect(r.browserStart).not.toHaveBeenCalled();
  });
});
