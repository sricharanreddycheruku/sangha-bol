import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCloudAllowed } from '../src/cloud-consent.mjs';
import { parseUtterance } from '../src/parser';
import { fetchTts, aiRescue, aiSentence, checkAi, correctionMiss, guardAi, needsAi, resetSarvam, loadCaps, setKeyterms, transcribe, setClips, wrongScript, sarvamUp, markDown } from '../src/sarvam';
import { listVoices, setVoiceChoice, getVoiceChoice, speak, voicePath, voiceState, micPath, speechIn, setSimulated } from '../src/speech';

const members = ['Lakshmi', 'Padma', 'Saraswathi'];
const T = { te: 'మళ్ళీ చెప్పండి', hi: 'फिर से बोलिए', en: 'Please say again' };

function store() {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) });
}
function synth() {
  const made: any[] = [];
  const s = { getVoices: () => [{ lang: 'te-IN', name: 'Telugu', voiceURI: 'te1' }, { lang: 'en-IN', name: 'English', voiceURI: 'en1' }], cancel: vi.fn(), speak: (u: any) => made.push(u), speaking: false, pending: false };
  vi.stubGlobal('window', { speechSynthesis: s });
  vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; rate = 1; voice: any; constructor(public text: string) {} });
  return made;
}
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => { store(); setCloudAllowed(true); resetSarvam(null); });
afterEach(() => { setCloudAllowed(false); vi.unstubAllGlobals(); resetSarvam(null); });

describe('wrong script from the browser recogniser', () => {
  it('flags Latin-only results for Telugu and Hindi', () => {
    expect(wrongScript(['Panniyaathu. Sunidhi.'], 'te')).toBe(true);
    expect(wrongScript(['Panniyaathu', 'sunny the'], 'hi')).toBe(true);
  });
  it('passes native script, digits and English', () => {
    expect(wrongScript(['పొదుపు వంద'], 'te')).toBe(false);
    expect(wrongScript(['savings 100'], 'te')).toBe(false);
    expect(wrongScript(['बचत सौ'], 'hi')).toBe(false);
    expect(wrongScript(['savings hundred'], 'en')).toBe(false);
    expect(wrongScript([], 'te')).toBe(false);
  });
});

describe('AI backup checks', () => {
  it('asks the model only when the rules read nothing', () => {
    expect(needsAi(['savings 100 instalment 500'], members)).toBe(false);
    expect(needsAi(['avunu'], members)).toBe(false);
    expect(needsAi(['Padma'], members)).toBe(false);
    expect(needsAi(['blah blah something'], members)).toBe(true);
    expect(needsAi(['Padma 200 500'], members)).toBe(true);
    expect(needsAi([''], members)).toBe(false);
  });
  it('rejects unknown fields, bad numbers and unknown members', () => {
    expect(checkAi({ member: 'Padma', values: { savings: 200 } }, members)).toEqual({ member: 'Padma', values: { savings: 200 } });
    expect(checkAi({ member: null, values: { loan: 5000 } }, members)).toBeNull();
    expect(checkAi({ values: { savings: -1 } }, members)).toBeNull();
    expect(checkAi({ values: { savings: 2.5 } }, members)).toBeNull();
    expect(checkAi({ values: { savings: 500000 } }, members)).toBeNull();
    expect(checkAi({ member: 'Rani', values: {} }, members)).toBeNull();
    expect(checkAi({ extra: 1 }, members)).toBeNull();
  });
  it('keeps only amounts and names that were really said', () => {
    expect(guardAi({ member: 'Padma', values: { savings: 200, instalment: 500 } }, 'Padma 200 ఇచ్చింది', members))
      .toEqual({ member: 'Padma', values: { savings: 200 } });
    expect(guardAi({ member: 'Lakshmi', values: { savings: 100 } }, 'padma vanda', members))
      .toEqual({ member: null, values: { savings: 100 } });
  });
  it('does not invent affirmative approval, conflicting attendance or a loan purpose', () => {
    expect(guardAi({ member: null, values: {}, intent: 'yes' }, 'unreadable', members).intent).toBeUndefined();
    expect(aiSentence({ member: null, values: {}, intent: 'yes' }, 'turn')).toBe('');
    expect(checkAi({ present: ['Padma'], absent: ['Padma'] }, members)).toBeNull();
    expect(guardAi({ member: null, values: {}, purpose: 'medical' }, '5000 loan', members).purpose).toBeUndefined();
    expect(guardAi({ member: null, values: {}, purpose: 'medical' }, '5000 loan for medical', members).purpose).toBe('medical');
  });
  it('does not ask the model to decide between conflicting amounts', async () => {
    resetSarvam({ sarvam: true, voices: [] });
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect(await aiRescue(['savings 100', 'savings 200'], 'en', members)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it('builds a sentence the rule parser reads the same way', () => {
    const s = aiSentence({ member: 'Padma', values: { savings: 200, instalment: 500, interest: 70, fine: 10 } });
    expect(parseUtterance(s).fields).toEqual({ savings: 200, instalment: 500, interest: 70, fine: 10 });
  });
  it('aiRescue: server answer is checked, guarded and turned into a sentence; errors give null', async () => {
    resetSarvam({ sarvam: true, voices: ['priya'] });
    const f = vi.fn(async () => new Response(JSON.stringify({ member: 'Padma', values: { savings: 200, fine: 50 } })));
    vi.stubGlobal('fetch', f);
    expect(await aiRescue(['Padma 200 ichindi'], 'te', members)).toBe('Padma savings 200');
    const body = JSON.parse((f.mock.calls[0] as any)[1].body);
    expect(body.members).toEqual(members);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 502 })));
    expect(await aiRescue(['Padma 200 ichindi'], 'te', members)).toBeNull();
    expect(sarvamUp('parse')).toBe(false);
  });
  it('aiRescue does nothing without a key', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect(await aiRescue(['blah 200'], 'te', members)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});

describe('AI backup with what is on screen', () => {
  it('checks intents, roll call names and loan keys like the server', () => {
    expect(checkAi({ member: null, values: {}, intent: 'no' }, members)).toEqual({ member: null, values: {}, intent: 'no' });
    expect(checkAi({ intent: 'save' }, members)).toBeNull();
    expect(checkAi({ values: {}, present: ['Padma'], absent: ['Lakshmi'] }, members)).toEqual({ member: null, values: {}, present: ['Padma'], absent: ['Lakshmi'] });
    expect(checkAi({ present: ['Rani'] }, members)).toBeNull();
    expect(checkAi({ amount: 10000, months: 10, purpose: 'buffalo' }, members)).toEqual({ member: null, values: {}, amount: 10000, months: 10, purpose: 'buffalo' });
    expect(checkAi({ amount: 1.5 }, members)).toBeNull();
    expect(checkAi({ purpose: 'house' }, members)).toBeNull();
  });
  it('keeps roll call names that were said, and the name being called when none was', () => {
    expect(guardAi({ member: null, values: {}, present: ['Padma'], absent: ['Lakshmi'] }, 'padma vachindi', members))
      .toEqual({ member: null, values: {}, present: ['Padma'], absent: [] });
    expect(guardAi({ member: null, values: {}, present: ['Lakshmi'] }, 'vachindi andi', members, 'Lakshmi').present).toEqual(['Lakshmi']);
    expect(guardAi({ member: null, values: {}, present: ['Lakshmi'] }, 'padma vachindi', members, 'Lakshmi').present).toEqual([]);
  });
  it('keeps a loan amount and months only when they were said', () => {
    expect(guardAi({ member: 'Lakshmi', values: {}, amount: 10000, months: 12 }, 'lakshmi ki padi velu appu padi nelalu', members))
      .toEqual({ member: 'Lakshmi', values: {}, amount: 10000 });
  });
  it('finds a correction word with an amount that the rules did not turn into a correction', () => {
    expect(correctionMiss('nahi, kisht 400 hai', 0)).toBe(true);
    expect(correctionMiss('instalment tappu 400 raasuko', 0)).toBe(true);
    expect(correctionMiss('padma vaayida 500 kaadu 400', 1)).toBe(false);
    expect(correctionMiss('kaadu', 0)).toBe(false);
    expect(correctionMiss('savings 300', 0)).toBe(false);
  });
  it('turns each mode into a sentence the screens already read; a yes at the read-back is dropped', () => {
    expect(aiSentence({ member: null, values: { instalment: 400 }, intent: 'no' }, 'turn', 'confirm')).toBe('instalment 400');
    expect(aiSentence({ member: null, values: {}, intent: 'yes' }, 'turn', 'confirm')).toBe('');
    expect(aiSentence({ member: null, values: {}, intent: 'balance' }, 'turn')).toBe('balance');
    expect(aiSentence({ member: null, values: {}, present: ['Padma'], absent: ['Lakshmi', 'Saraswathi'] }, 'rollcall')).toBe('Lakshmi Saraswathi absent, Padma present');
    expect(aiSentence({ member: 'Lakshmi', values: {}, amount: 10000, purpose: 'buffalo', months: 10 }, 'loan')).toBe('Lakshmi 10000 for buffalo 10 months');
  });
  it('aiRescue sends the screen to the server and reads a correction back as a sentence', async () => {
    resetSarvam({ sarvam: true, voices: [] });
    const f = vi.fn(async () => new Response(JSON.stringify({ member: 'Padma', values: { instalment: 400 } })));
    vi.stubGlobal('fetch', f);
    const s = await aiRescue(['padma vaayida 500 kaadu 400 raasuko'], 'te', members, { mode: 'turn', member: 'Padma', shown: { instalment: 500 }, stage: 'confirm' });
    expect(s).toBe('Padma instalment 400');
    expect(parseUtterance(s!).fields).toEqual({ instalment: 400 });
    expect(JSON.parse((f.mock.calls[0] as any)[1].body)).toMatchObject({ mode: 'turn', member: 'Padma', shown: { instalment: 500 }, stage: 'confirm' });
  });
});

describe('read-back voice path', () => {
  it('uses the browser voice without a key, exactly as before', () => {
    const made = synth();
    expect(voicePath('te')).toBe('browser');
    expect(speak(T, 'te')).toBe('te');
    expect(made[0].text).toBe(T.te);
  });
  it('plays Sarvam audio when the server has a key, and the browser voice stays quiet', async () => {
    const made = synth();
    resetSarvam({ sarvam: true, voices: ['priya', 'ishita'] });
    const f = vi.fn(async () => new Response(new Blob(['mp3'], { type: 'audio/mpeg' })));
    vi.stubGlobal('fetch', f);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    let audio: any;
    vi.stubGlobal('Audio', class { onended: any; onplaying: any; onerror: any; constructor(public src: string) { audio = this; } play() { return Promise.resolve(); } pause() {} });
    const end = vi.fn();
    expect(speak(T, 'te', undefined, undefined, end)).toBe('te');
    await tick(); await tick();
    expect(JSON.parse((f.mock.calls[0] as any)[1].body)).toMatchObject({ lang: 'te', voice: 'priya' });
    audio.onended();
    expect(end).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(0);
  });
  it('falls back to the browser voice when Sarvam fails, and skips Sarvam for a while', async () => {
    const made = synth();
    resetSarvam({ sarvam: true, voices: ['priya'] });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    speak(T, 'te');
    await tick(); await tick();
    expect(made).toHaveLength(1);
    expect(voicePath('te')).toBe('browser');
  });
  it('honours the voice chosen in Settings', async () => {
    const made = synth();
    resetSarvam({ sarvam: true, voices: ['priya', 'ishita'] });
    setVoiceChoice('te', 'browser:te1');
    expect(getVoiceChoice('te')).toBe('browser:te1');
    speak(T, 'te');
    expect(made[0].voice.voiceURI).toBe('te1');
    setVoiceChoice('te', null);
    expect(getVoiceChoice('te')).toBeNull();
    expect(voicePath('te')).toBe('sarvam');
  });
  it('plays a recorded clip for a fixed prompt when there is no key', () => {
    synth();
    setClips({ te: { [T.te]: 'abc123.mp3' } });
    expect(voicePath('te', T.te)).toBe('clips');
    expect(voicePath('te', 'లక్ష్మి గారు?')).toBe('browser');
  });
  it('lists Sarvam voices, clips and the browser voices for the language', () => {
    synth();
    resetSarvam({ sarvam: true, voices: ['priya', 'ishita'] });
    setClips({ te: { x: 'a.mp3' } });
    const ids = listVoices('te').map((v) => v.id);
    expect(ids).toEqual(['auto', 'sarvam:priya', 'sarvam:ishita', 'clips', 'browser:te1']);
    expect(listVoices('en').map((v) => v.id)).toEqual(['auto', 'sarvam:priya', 'sarvam:ishita', 'browser:en1']);
  });
  it('every language has a voice when Sarvam is on', () => {
    vi.stubGlobal('window', { speechSynthesis: { getVoices: () => [] } });
    resetSarvam({ sarvam: true, voices: ['priya'] });
    expect(voiceState('te')).toBe('yes');
    markDown('tts');
    expect(voiceState('te')).not.toBe('yes');
  });
});

describe('mic path', () => {
  it('uses the browser recogniser without a key or without a recorder', () => {
    setSimulated(false);
    vi.stubGlobal('window', {});
    expect(micPath()).toBe('browser');
    resetSarvam({ sarvam: true, voices: [] });
    expect(micPath()).toBe('browser');
    vi.stubGlobal('MediaRecorder', class {});
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => {} } });
    vi.stubGlobal('window', { AudioContext: class {} });
    expect(micPath()).toBe('sarvam');
    markDown('stt');
    expect(micPath()).toBe('browser');
  });
});


describe('capability recovery and cancelled audio', () => {
  it('blocks speech uploads and AI parsing without consent even when the server has keys', async () => {
    resetSarvam({ sarvam: true, voices: ['priya'] });
    setCloudAllowed(false);
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(sarvamUp('stt')).toBe(false);
    expect(await aiRescue(['savings unknown'], 'en', members)).toBeNull();
    await expect(transcribe(new Blob(['audio']), 'en')).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('retries a failed capability probe after reconnect and recognises recorder-only support', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: true, json: async () => ({ sarvam: true, voices: [] }) });
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('window', { AudioContext: class {} });
    vi.stubGlobal('MediaRecorder', class {});
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn() } });
    setSimulated(false);
    await loadCaps();
    expect(speechIn.supported).toBe(false);
    await loadCaps();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await loadCaps(true);
    expect(speechIn.supported).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('does not upload a recording cancelled before its bytes are read', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const controller = new AbortController();
    controller.abort();
    await expect(transcribe(new Blob(['audio']), 'te', 1000, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('snapshots recognition keyterms before awaiting the recording bytes', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ transcript: 'yes' }) });
    vi.stubGlobal('fetch', fetcher);
    setKeyterms(['Original']);
    const result = transcribe(new Blob(['audio']), 'te');
    setKeyterms(['Next group']);
    expect(await result).toBe('yes');
    expect(JSON.parse(fetcher.mock.calls[0][1].body).keyterms).toEqual(['Original']);
  });
});

describe('cancelled cloud speech', () => {
  afterEach(() => { vi.unstubAllGlobals(); resetSarvam(); });
  it('rejects an already cancelled playback before network access', async () => {
    setCloudAllowed(true);
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const ac = new AbortController(); ac.abort();
    await expect(fetchTts('test', 'en', 'priya', 6000, ac.signal)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});
