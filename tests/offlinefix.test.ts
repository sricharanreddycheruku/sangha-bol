import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import serverSource from '../server.mjs?raw';
import werSource from '../scripts/pack-wer.mjs?raw';
import { LANGS } from '../src/lang';
import { os } from '../src/features/offlineStrings';
import type { Group } from '../src/ledger';

vi.mock('../src/voicepack/store', async (load) => ({ ...(await load<typeof import('../src/voicepack/store')>()), packReady: (l: string) => l === 'te' }));
vi.mock('../src/voicepack/listen', () => ({ packTranscribe: async () => 'savings 100' }));

const local = new Map<string, string>();
beforeEach(() => {
  local.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => local.set(k, v) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('offline speech notice', () => {
  it('says the service notice is not due on the offline pack path', async () => {
    const navigator = { onLine: false, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } };
    vi.stubGlobal('navigator', navigator);
    vi.stubGlobal('MediaRecorder', class {});
    const speech = await import('../src/speech');
    vi.stubGlobal('window', { AudioContext: class {}, webkitSpeechRecognition: class {} });
    expect(speech.micPath('te')).toBe('pack');
    expect(speech.noticeDue()).toBe(false);
    navigator.onLine = true;
    expect(speech.noticeDue()).toBe(true);
  });

  it('keeps the notice unseen after the pack transcribes locally, so the next online take shows it', async () => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'Date', 'performance'] });
    let level = 0.001;
    class Context {
      get currentTime() { return Date.now() / 1000; }
      resume = async () => {};
      close = async () => {};
      createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData: (b: Float32Array) => b.fill(level) }; }
      createMediaStreamSource() { return { connect() {} }; }
    }
    let recorder: any;
    class Recorder {
      static isTypeSupported = () => true;
      state = 'inactive'; mimeType = 'audio/webm'; ondataavailable?: (e: { data: Blob }) => void; onstop?: () => void;
      constructor() { recorder = this; }
      start() { this.state = 'recording'; }
      stop() { if (this.state === 'inactive') return; this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['x']) }); this.onstop?.(); }
    }
    const navigator = { onLine: false, mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } };
    vi.stubGlobal('navigator', navigator);
    vi.stubGlobal('AudioContext', Context);
    vi.stubGlobal('MediaRecorder', Recorder);
    vi.stubGlobal('window', { AudioContext: Context, speechSynthesis: { cancel() {} }, setTimeout, setInterval });
    const speech = await import('../src/speech');
    const sarvam = await import('../src/sarvam');
    sarvam.resetSarvam({ sarvam: true, voices: [] });
    const onResult = vi.fn();
    speech.speechIn.start('te', { onResult, onError() {}, onEnd() {} });
    await vi.advanceTimersByTimeAsync(400);
    level = 0.2;
    await vi.advanceTimersByTimeAsync(600);
    level = 0.001;
    await vi.advanceTimersByTimeAsync(2500);
    expect(recorder.state).toBe('inactive');
    expect(onResult).toHaveBeenCalledWith(['savings 100']);
    expect(local.has('sb-voice-notice')).toBe(false);
    navigator.onLine = true;
    expect(speech.noticeDue()).toBe(true);
    speech.speechIn.stop();
    sarvam.resetSarvam(null);
    vi.useRealTimers();
  });
});

describe('offline voice pack wording', () => {
  it('explains the offline-only pack and online speech service in all ten languages', () => {
    expect(os('intro', 'en')).toBe('Speech pack works only offline. Online speech uses a speech service.');
    const lines = LANGS.map((l) => os('intro', l));
    expect(new Set(lines).size).toBe(10);
    expect(lines.every((line) => line.length < 180)).toBe(true);
  });
});

describe('offline pack download sizes', () => {
  it('includes the shared runtime only before it is already stored', async () => {
    const store = await import('../src/voicepack/store');
    expect(store.WASM_BYTES).toBe(14_848_852);
    expect((store as any).packMb(false)).toBe(153);
    expect((store as any).packMb(true)).toBe(138);
    const say = await import('../src/voicepack/sayStore');
    expect(say.voiceMb('te', false, false)).toBe(97);
    expect(say.voiceMb('te', true, false)).toBe(82);
    expect(say.voiceMb('te', true, true)).toBe(64);
  });
});

describe('seed before selecting a new group', () => {
  it('leaves the current group selected when seeding the new group fails', async () => {
    const groups = await import('../src/groups');
    const { sampleGroup } = await import('../src/sample');
    const broken = { ...sampleGroup(), invalid: () => 1 } as unknown as Group;
    await expect((groups as any).addSeededSlot('New group', broken, 7001)).rejects.toBeTruthy();
    expect(groups.currentSlot()).toBe(groups.MAIN);
  });

  it('selects the new group after its books are seeded', async () => {
    const groups = await import('../src/groups');
    const { sampleGroup } = await import('../src/sample');
    const id = await (groups as any).addSeededSlot('New group', { ...sampleGroup(), name: 'New group' }, 7002);
    expect(groups.currentSlot()).toBe(id);
    const { openDB } = await import('idb');
    const db = await openDB(groups.dbName(id), 1);
    expect((await db.get('kv', 'group')).name).toBe('New group');
    db.close();
  });
});

describe('low-space cache promotion', () => {
  it('deletes the temporary response before writing the final cache key', async () => {
    const store = await import('../src/voicepack/store');
    const entries = new Map<string, Response>();
    entries.set('model.part', new Response(new Uint8Array([1, 2, 3])));
    const cache = {
      match: async (key: string) => entries.get(key)?.clone(),
      delete: async (key: string) => entries.delete(key),
      put: async (key: string, response: Response) => {
        if (key === 'model.onnx' && entries.has('model.part')) throw new Error('quota');
        entries.set(key, response.clone());
      },
    } as unknown as Cache;
    await (store as any).promoteDownloaded(cache, 'model.part', 'model.onnx', 3);
    expect(entries.has('model.part')).toBe(false);
    expect(entries.get('model.onnx')?.headers.get('X-Size')).toBe('3');
    expect(await entries.get('model.onnx')?.arrayBuffer()).toEqual(new Uint8Array([1, 2, 3]).buffer);
  });
});

describe('Node WER script and Hugging Face redirect policy', () => {
  it('does not import a TypeScript extension directly in Node', () => {
    expect(werSource).not.toMatch(/from\s+['"][^'"]+\.ts['"]/);
  });

  it('allows the download hosts that Hugging Face redirects to', () => {
    expect(serverSource).toMatch(/connect-src[^;\n]*https:\/\/huggingface\.co/);
    expect(serverSource).toMatch(/connect-src[^;\n]*https:\/\/\*\.hf\.co/);
    expect(serverSource).not.toContain('https://*.huggingface.co');
  });
});
