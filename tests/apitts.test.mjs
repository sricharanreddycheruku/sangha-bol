import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GEMINI_TTS, makeApi, pcmToWav, untilPacificMidnight, validateNotes } from '../api.mjs';

let server;
async function start(opts) {
  const api = makeApi({ key: '', geminiKey: '', ...opts });
  server = createServer(async (req, res) => { if (!(await api(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${server.address().port}`;
}
const stop = () => new Promise((r) => (server ? server.close(r) : r()));
afterEach(stop);
const dirs = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });

const tts = (base, text = 'లక్ష్మి గారు?', lang = 'te') => fetch(base + '/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang }) });
const caps = async (base) => (await fetch(base + '/api/caps')).json();
const PCM = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]);
const gemAudio = (mimeType = 'audio/L16;codec=pcm;rate=24000', data = PCM) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType, data: data.toString('base64') } }] } }] }), { status: 200 });
const isGemini = (url) => String(url).includes('generativelanguage');

describe('pcmToWav', () => {
  it('writes a 44-byte header for 16-bit mono PCM at the given rate', () => {
    const w = pcmToWav(PCM, 24000);
    expect(w.length).toBe(44 + PCM.length);
    expect(w.subarray(0, 4).toString()).toBe('RIFF');
    expect(w.subarray(8, 16).toString()).toBe('WAVEfmt ');
    expect(w.readUInt16LE(22)).toBe(1);
    expect(w.readUInt32LE(24)).toBe(24000);
    expect(w.readUInt32LE(28)).toBe(48000);
    expect(w.readUInt16LE(34)).toBe(16);
    expect(w.readUInt32LE(40)).toBe(PCM.length);
    expect(w.subarray(44)).toEqual(PCM);
  });
});

describe('/api/tts with Gemini speech', () => {
  it('moves to Gemini when Sarvam refuses, wraps raw PCM as WAV and asks for the Kore voice in the line language', async () => {
    const calls = [];
    const fetch = vi.fn(async (url, init) => { calls.push([String(url), init]); return isGemini(url) ? gemAudio() : new Response('{}', { status: 402 }); });
    const base = await start({ key: 'k', geminiKey: 'g', fetch });
    const r = await tts(base);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('audio/wav');
    const buf = Buffer.from(await r.arrayBuffer());
    expect(buf.subarray(0, 4).toString()).toBe('RIFF');
    expect(buf.subarray(44)).toEqual(PCM);
    const [url, init] = calls.find(([u]) => isGemini(u));
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent');
    expect(init.headers['x-goog-api-key']).toBe('g');
    const sent = JSON.parse(init.body);
    expect(sent.generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(sent.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Kore');
    // only the line itself is sent, so nothing but the line can be spoken; the language goes in speechConfig
    expect(sent.contents[0].parts).toEqual([{ text: 'లక్ష్మి గారు?' }]);
    expect(sent.generationConfig.speechConfig.languageCode).toBe('te-IN');
    expect(await caps(base)).toMatchObject({ sarvam: false, tts: 'gemini' });
  });
  it('passes WAV from Gemini through unchanged', async () => {
    const wav = pcmToWav(PCM, 16000);
    const base = await start({ geminiKey: 'g', fetch: vi.fn(async () => gemAudio('audio/wav', wav)) });
    const r = await tts(base, 'नमस्ते', 'hi');
    expect(Buffer.from(await r.arrayBuffer())).toEqual(wav);
  });
  it('a slow Sarvam gives way to Gemini after a short wait', async () => {
    const fetch = vi.fn(async (url, init) => {
      if (isGemini(url)) return gemAudio();
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('t'), { name: 'TimeoutError' }))));
    });
    const base = await start({ key: 'k', geminiKey: 'g', fetch });
    const t = Date.now();
    expect((await tts(base)).status).toBe(200);
    expect(Date.now() - t).toBeLessThan(5000);
  });
  it('reports tts only when Gemini is the working path', async () => {
    let base = await start({ key: 'k', geminiKey: 'g', fetch: vi.fn() });
    expect((await caps(base)).tts).toBeUndefined();
    await stop();
    base = await start({ geminiKey: 'g', fetch: vi.fn() });
    expect((await caps(base)).tts).toBe('gemini');
  });
  it('a Gemini refusal turns its voice off, and the daily number caps it', async () => {
    let base = await start({ geminiKey: 'g', fetch: vi.fn(async () => new Response('{}', { status: 403 })) });
    expect((await tts(base)).status).toBe(503);
    expect((await caps(base)).tts).toBeUndefined();
    expect((await tts(base)).status).toBe(503);
    await stop();
    const fetch = vi.fn(async () => gemAudio());
    base = await start({ geminiKey: 'g', fetch, dailyLimit: 1 });
    expect((await tts(base, 'one')).status).toBe(200);
    expect((await tts(base, 'two')).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await caps(base)).tts).toBeUndefined();
  });
  it('an answer with no audio is an upstream error', async () => {
    const base = await start({ geminiKey: 'g', fetch: vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }), { status: 200 })) });
    expect((await tts(base)).status).toBe(502);
  });
});

const quota = (id, delay) => new Response(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', details: [
  { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: id }] },
  ...(delay ? [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: delay }] : []),
] } }), { status: 429 });
const modelOf = (url) => /models\/([^:]+):/.exec(String(url))[1];

describe('Gemini speech models and quotas', () => {
  it('a spent daily quota moves to the next model and rests the spent one until the reset', async () => {
    let t = Date.UTC(2026, 11, 5, 12);
    const asked = [];
    const fetch = vi.fn(async (url) => { asked.push(modelOf(url)); return modelOf(url) === GEMINI_TTS[0] ? quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '78411s') : gemAudio(); });
    const base = await start({ geminiKey: 'g', fetch, now: () => t });
    expect((await tts(base, 'one')).status).toBe(200);
    expect((await tts(base, 'two')).status).toBe(200);
    expect(asked).toEqual([GEMINI_TTS[0], GEMINI_TTS[1], GEMINI_TTS[1]]);
    t += 78412 * 1000;
    await tts(base, 'three');
    expect(asked[3]).toBe(GEMINI_TTS[0]);
  });
  it('wraps the preview model\'s L16 PCM as WAV', async () => {
    const fetch = vi.fn(async (url) => (modelOf(url) === GEMINI_TTS[2] ? gemAudio('audio/L16;codec=pcm;rate=24000') : quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier')));
    const base = await start({ geminiKey: 'g', fetch });
    const buf = Buffer.from(await (await tts(base)).arrayBuffer());
    expect(buf.subarray(0, 4).toString()).toBe('RIFF');
    expect(buf.subarray(44)).toEqual(PCM);
  });
  it('with every model spent, caps stop offering Gemini speech and nothing more is sent', async () => {
    const fetch = vi.fn(async () => quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier'));
    const base = await start({ geminiKey: 'g', fetch });
    expect((await caps(base)).tts).toBe('gemini');
    expect((await tts(base)).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(GEMINI_TTS.length);
    expect((await caps(base)).tts).toBeUndefined();
    expect((await tts(base, 'again')).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(GEMINI_TTS.length);
  });
  it('without a retry delay a spent model rests until midnight in California', async () => {
    const t = Date.UTC(2026, 11, 5, 20); // 12:00 PST
    expect(untilPacificMidnight(t)).toBe(12 * 3600 * 1000);
    let now = t;
    const fetch = vi.fn(async (url) => (modelOf(url) === GEMINI_TTS[0] ? quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : gemAudio()));
    const base = await start({ geminiKey: 'g', fetch, now: () => now });
    await tts(base, 'one');
    now += 12 * 3600 * 1000 - 1000;
    await tts(base, 'two');
    expect(fetch.mock.calls.map(([u]) => modelOf(u))).toEqual([GEMINI_TTS[0], GEMINI_TTS[1], GEMINI_TTS[1]]);
    now += 2000;
    await tts(base, 'three');
    expect(modelOf(fetch.mock.calls[3][0])).toBe(GEMINI_TTS[0]);
  });
  it('a per-minute limit with a short delay is waited out once on the same model; a long one answers busy', async () => {
    let n = 0;
    const fetch = vi.fn(async () => (++n === 1 ? quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '0.2s') : gemAudio()));
    let base = await start({ geminiKey: 'g', fetch });
    expect((await tts(base)).status).toBe(200);
    expect(fetch.mock.calls.map(([u]) => modelOf(u))).toEqual([GEMINI_TTS[0], GEMINI_TTS[0]]);
    await stop();
    const slow = vi.fn(async () => quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '20s'));
    base = await start({ geminiKey: 'g', fetch: slow });
    expect((await tts(base)).status).toBe(429);
    expect(slow).toHaveBeenCalledTimes(1);
    expect((await caps(base)).tts).toBe('gemini');
  });
  it('sends one Gemini call at a time and shares a line asked for twice', async () => {
    let live = 0, most = 0;
    const fetch = vi.fn(async () => { most = Math.max(most, ++live); await new Promise((r) => setTimeout(r, 50)); live--; return gemAudio(); });
    const base = await start({ geminiKey: 'g', fetch });
    const got = await Promise.all([tts(base, 'a'), tts(base, 'a'), tts(base, 'b'), tts(base, 'c')]);
    expect(got.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(most).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('serves cached lines while every model rests, and answers an empty 204 for others without calling out', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tts-'));
    dirs.push(dir);
    let spent = false;
    const fetch = vi.fn(async () => (spent ? quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : gemAudio()));
    let base = await start({ geminiKey: 'g', fetch, ttsCacheMax: 10, ttsCacheDir: dir });
    expect((await caps(base)).ttsCache).toBeUndefined();
    expect((await tts(base)).status).toBe(200);
    await vi.waitFor(() => expect(readdirSync(dir)).toHaveLength(1));
    await stop();
    spent = true;
    base = await start({ geminiKey: 'g', fetch, ttsCacheMax: 10, ttsCacheDir: dir });
    await tts(base, 'not said before');
    const c = await caps(base);
    expect(c.tts).toBeUndefined();
    expect(c.ttsCache).toBe(true);
    const calls = fetch.mock.calls.length;
    expect((await tts(base)).status).toBe(200);
    const only = (text) => globalThis.fetch(base + '/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang: 'te', cached: true }) });
    expect((await only('లక్ష్మి గారు?')).status).toBe(200);
    expect((await only('new line')).status).toBe(204);
    expect(fetch.mock.calls.length).toBe(calls);
    await stop();
    base = await start({ fetch, ttsCacheMax: 10, ttsCacheDir: dir });
    expect((await caps(base)).ttsCache).toBeUndefined();
    expect((await tts(base)).status).toBe(503);
  });
});

describe('spoken line cache', () => {
  it('serves a repeated line from memory, and from disk after a restart, without calling out again', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tts-'));
    dirs.push(dir);
    const fetch = vi.fn(async () => gemAudio());
    let base = await start({ geminiKey: 'g', fetch, ttsCacheMax: 10, ttsCacheDir: dir });
    const first = Buffer.from(await (await tts(base)).arrayBuffer());
    const again = await tts(base);
    expect(again.headers.get('content-type')).toBe('audio/wav');
    expect(Buffer.from(await again.arrayBuffer())).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(1);
    // another language is another line
    await tts(base, 'లక్ష్మి గారు?', 'hi');
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(readdirSync(dir)).toHaveLength(2));
    await stop();
    const fresh = vi.fn(async () => gemAudio());
    base = await start({ geminiKey: 'g', fetch: fresh, ttsCacheMax: 10, ttsCacheDir: dir });
    expect(Buffer.from(await (await tts(base)).arrayBuffer())).toEqual(first);
    expect(fresh).not.toHaveBeenCalled();
  });
  it('keeps Sarvam audio by voice, and is off unless asked for', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ audios: [Buffer.from('ID3').toString('base64')] }), { status: 200 }));
    let base = await start({ key: 'k', fetch, ttsCacheMax: 10 });
    const say = (voice) => globalThis.fetch(base + '/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'x', lang: 'en', voice }) });
    await say('priya'); await say('priya'); await say('ishita');
    expect(fetch).toHaveBeenCalledTimes(2);
    await stop();
    const f2 = vi.fn(fetch);
    base = await start({ key: 'k', fetch: f2 });
    await say('priya'); await say('priya');
    expect(f2).toHaveBeenCalledTimes(2);
  });
});

describe('any other business notes', () => {
  const notes = (base, body) => fetch(base + '/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const said = { text: 'next meeting on 15th Lakshmi goes to the bank', lang: 'te', members: ['Lakshmi', 'Sita'] };
  it('returns checked Gemini lines, and asks in the meeting language', async () => {
    const sent = [];
    const f = vi.fn(async (url, init) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"lines":["Next meeting on 15th","Lakshmi goes to the bank"]}' }] } }] }), { status: 200 }); });
    const base = await start({ key: '', geminiKey: 'g', fetch: f });
    const r = await notes(base, said);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ lines: ['Next meeting on 15th', 'Lakshmi goes to the bank'], via: 'gemini' });
    expect(JSON.stringify(sent[0].systemInstruction ?? sent[0])).toMatch(/Telugu/);
  });
  it('refuses lines with an amount or a member that was not said', async () => {
    for (const out of ['{"lines":["Lakshmi pays 500"]}', '{"lines":["Sita goes to the bank"]}', 'not json']) {
      const base = await start({ key: '', geminiKey: 'g', fetch: vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: out }] } }] }), { status: 200 })) });
      expect((await notes(base, said)).status).toBe(422);
      await new Promise((r) => server.close(r)); server = null;
    }
  });
  it('validateNotes refuses new digits, unnamed members and bad shapes', () => {
    const heard = 'next meeting on 15th Lakshmi takes 500 to the bank', m = ['Lakshmi', 'Sita'];
    expect(validateNotes({ lines: ['Next meeting on 15th', 'Lakshmi takes ₹500'] }, heard, m)).toEqual({ lines: ['Next meeting on 15th', 'Lakshmi takes ₹500'] });
    expect(validateNotes({ lines: ['Lakshmi takes 5,000'] }, heard, m)).toBeNull();
    expect(validateNotes({ lines: ['Meeting on 16th'] }, heard, m)).toBeNull();
    expect(validateNotes({ lines: ['Sita pays'] }, heard, m)).toBeNull();
    for (const x of [null, ['x'], { lines: [] }, { lines: ['a\nb'] }, { lines: Array(6).fill('ok') }]) expect(validateNotes(x, heard, m)).toBeNull();
  });
  it('validateNotes reads Indian-script digits and refuses number words that were not said', () => {
    const m = ['Lakshmi'];
    expect(validateNotes({ lines: ['मीटिंग १५ तारीख को'] }, 'अगली मीटिंग 15 तारीख को', m)).not.toBeNull();
    expect(validateNotes({ lines: ['మీటింగ్ ౧౬ న'] }, 'మీటింగ్ 15 న', m)).toBeNull();
    expect(validateNotes({ lines: ['Lakshmi takes five hundred'] }, 'Lakshmi goes to the bank', m)).toBeNull();
    expect(validateNotes({ lines: ['Lakshmi takes five hundred'] }, 'lakshmi takes five hundred rupees', m)).not.toBeNull();
    expect(validateNotes({ lines: ['లక్ష్మి వంద ఇస్తుంది'] }, 'లక్ష్మి బ్యాంక్ కి వెళ్తుంది', m)).toBeNull();
    expect(validateNotes({ lines: ['లక్ష్మి వందలు ఇస్తుంది'] }, 'లక్ష్మి వంద ఇస్తుంది', m)).not.toBeNull();
    expect(validateNotes({ lines: ['सरिता पाँच सौ देगी'] }, 'सरिता बैंक जाएगी', m)).toBeNull();
    expect(validateNotes({ lines: ['లక్ష్మి బ్యాంక్ కి వెళ్తుంది'] }, 'Lakshmi bank ki veltundi', m)).not.toBeNull();
  });
  it('is off without a Gemini key, and refuses empty text', async () => {
    const f = vi.fn();
    let base = await start({ key: 'k', geminiKey: '', fetch: f });
    expect((await notes(base, said)).status).toBe(503);
    await new Promise((r) => server.close(r)); server = null;
    base = await start({ key: '', geminiKey: 'g', fetch: f });
    expect((await notes(base, { ...said, text: ' ' })).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
});
