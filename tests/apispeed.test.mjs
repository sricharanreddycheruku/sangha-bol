// Spoken-line safety (no instruction in the request, long-clip guard, cache version) and the hedged speech and parse calls.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CACHE_VERSION, cacheName, geminiCacheKey, makeApi, pcmToWav, speechTooLong, wavSeconds } from '../api.mjs';

let server;
const dirs = [];
async function start(opts) {
  const api = makeApi({ key: '', geminiKey: '', ...opts });
  server = createServer(async (req, res) => { if (!(await api(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${server.address().port}`;
}
afterEach(async () => { await new Promise((r) => (server ? server.close(r) : r())); while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });
const post = (base, path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const isGemini = (u) => String(u).includes('generativelanguage');
const pcm = (seconds) => Buffer.alloc(Math.round(seconds * 24000) * 2);
const gemAudio = (data) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: data.toString('base64') } }] } }] }), { status: 200 });
const heard = (text) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });

describe('Gemini speech request', () => {
  it('sends the line alone, for every language, so no instruction can be spoken', async () => {
    const bodies = [];
    const fetch = vi.fn(async (u, i) => { bodies.push(JSON.parse(i.body)); return gemAudio(pcm(1)); });
    const base = await start({ geminiKey: 'g', fetch });
    for (const lang of ['te', 'hi', 'en', 'bn']) await post(base, '/api/tts', { text: 'Padma garu?', lang });
    expect(bodies).toHaveLength(4);
    for (const b of bodies) {
      expect(b.contents).toEqual([{ parts: [{ text: 'Padma garu?' }] }]);
      expect(JSON.stringify(b)).not.toMatch(/read aloud|warmly|clearly/i);
    }
    expect(bodies.map((b) => b.generationConfig.speechConfig.languageCode)).toEqual(['te-IN', 'hi-IN', 'en-IN', undefined]);
  });
  it('asks again without languageCode when a model refuses it', async () => {
    const seen = [];
    const fetch = vi.fn(async (u, i) => { const b = JSON.parse(i.body); seen.push(b.generationConfig.speechConfig.languageCode); return seen.length === 1 ? new Response('{}', { status: 400 }) : gemAudio(pcm(1)); });
    const base = await start({ geminiKey: 'g', fetch });
    expect((await post(base, '/api/tts', { text: 'Padma garu?', lang: 'en' })).status).toBe(200);
    expect(seen).toEqual(['en-IN', undefined]);
  });
  it('never serves or caches a clip far longer than its text, and asks once more first', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tts-')); dirs.push(dir);
    let n = 0;
    const fetch = vi.fn(async () => gemAudio(pcm(++n === 1 ? 6 : 1)));
    const base = await start({ geminiKey: 'g', fetch, ttsCacheMax: 10, ttsCacheDir: dir });
    const r = await post(base, '/api/tts', { text: 'Padma?', lang: 'en' });
    expect(r.status).toBe(200);
    expect(wavSeconds(Buffer.from(await r.arrayBuffer()))).toBeCloseTo(1, 1);
    expect(fetch).toHaveBeenCalledTimes(2);
    const bad = vi.fn(async () => gemAudio(pcm(6)));
    await new Promise((r2) => server.close(r2));
    const base2 = await start({ geminiKey: 'g', fetch: bad });
    expect((await post(base2, '/api/tts', { text: 'Ravi?', lang: 'en' })).status).toBe(502);
    expect(bad).toHaveBeenCalledTimes(2);
  });
  it('the length guard allows normal speech and catches an added sentence', () => {
    expect(speechTooLong(1.2, 'Padma?', 'en-IN')).toBe(false);
    expect(speechTooLong(4.5, 'Padma?', 'en-IN')).toBe(true);
    expect(speechTooLong(2.5, 'పద్మ గారు?', 'te-IN')).toBe(false);
    expect(speechTooLong(9, 'పద్మ గారు?', 'te-IN')).toBe(true);
    expect(wavSeconds(pcmToWav(pcm(2)))).toBeCloseTo(2, 2);
    expect(wavSeconds(Buffer.from('nope'))).toBe(0);
  });
});

describe('spoken line cache version', () => {
  it('keys and files carry the version, and files of the old naming are ignored', async () => {
    expect(geminiCacheKey('te-IN', 'x')).toContain(CACHE_VERSION);
    expect(cacheName('k').startsWith(CACHE_VERSION + '-')).toBe(true);
    const dir = mkdtempSync(join(tmpdir(), 'tts-')); dirs.push(dir);
    // a clip from before the fix, under the name the old key would have had
    writeFileSync(join(dir, 'abcdef0123456789abcdef0123456789.wav'), pcmToWav(pcm(5)));
    const fetch = vi.fn(async () => gemAudio(pcm(1)));
    const base = await start({ geminiKey: 'g', fetch, ttsCacheMax: 10, ttsCacheDir: dir });
    expect((await post(base, '/api/tts', { text: 'Padma?', lang: 'en' })).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(readdirSync(dir).filter((f) => f.startsWith(CACHE_VERSION + '-'))).toHaveLength(1));
  });
});

describe('hedged calls', () => {
  const stt = (base) => post(base, '/api/stt', { audio: 'AAAA', mime: 'audio/webm', lang: 'te' });
  const sarvamSlow = (ms, transcript) => (u, i) => new Promise((ok, no) => {
    const t = setTimeout(() => ok(new Response(JSON.stringify({ transcript }), { status: 200 })), ms);
    i.signal?.addEventListener('abort', () => { clearTimeout(t); no(Object.assign(new Error('x'), { name: 'AbortError' })); });
  });
  it('speech to text: Gemini joins when Sarvam is slow and the first answer wins', async () => {
    const fetch = vi.fn(async (u, i) => (isGemini(u) ? heard('gemini words') : sarvamSlow(8000, 'sarvam words')(u, i)));
    const base = await start({ key: 'k', geminiKey: 'g', fetch });
    const t = Date.now();
    expect(await (await stt(base)).json()).toEqual({ transcript: 'gemini words' });
    expect(Date.now() - t).toBeLessThan(4000);
  });
  it('speech to text: a quick Sarvam answer never calls Gemini', async () => {
    const fetch = vi.fn(async (u, i) => (isGemini(u) ? heard('gemini words') : sarvamSlow(50, 'sarvam words')(u, i)));
    const base = await start({ key: 'k', geminiKey: 'g', fetch });
    expect(await (await stt(base)).json()).toEqual({ transcript: 'sarvam words' });
    expect(fetch.mock.calls.filter(([u]) => isGemini(u))).toHaveLength(0);
  });
  it('speech to text: Gemini starts at once when Sarvam fails', async () => {
    const fetch = vi.fn(async (u) => (isGemini(u) ? heard('gemini words') : new Response('{}', { status: 429 })));
    const base = await start({ key: 'k', geminiKey: 'g', fetch });
    const t = Date.now();
    expect(await (await stt(base)).json()).toEqual({ transcript: 'gemini words' });
    expect(Date.now() - t).toBeLessThan(1500);
  });
  it('speech to text: "no speech" in words is no transcript', async () => {
    const base = await start({ geminiKey: 'g', fetch: vi.fn(async () => heard('(No speech)')) });
    expect(await (await stt(base)).json()).toEqual({ transcript: '' });
  });
  it('parse: Gemini joins when Sarvam is slow, and Sarvam still wins when it answers first', async () => {
    const reply = (obj) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) } }] }), { status: 200 });
    const parse = (base) => post(base, '/api/parse', { text: 'present', mode: 'rollcall', members: ['Lakshmi'], member: 'Lakshmi' });
    let fetch = vi.fn((u, i) => (isGemini(u)
      ? Promise.resolve(heard(JSON.stringify({ present: ['Lakshmi'] })))
      : new Promise((ok, no) => { i.signal?.addEventListener('abort', () => no(Object.assign(new Error('x'), { name: 'AbortError' }))); })));
    let base = await start({ key: 'k', geminiKey: 'g', fetch });
    let t = Date.now();
    expect(await (await parse(base)).json()).toMatchObject({ present: ['Lakshmi'], via: 'gemini' });
    expect(Date.now() - t).toBeLessThan(2500);
    await new Promise((r) => server.close(r));
    fetch = vi.fn(async (u) => (isGemini(u) ? heard('{}') : reply({ present: ['Lakshmi'] })));
    base = await start({ key: 'k', geminiKey: 'g', fetch });
    expect(await (await parse(base)).json()).toMatchObject({ present: ['Lakshmi'], via: 'sarvam' });
    expect(fetch.mock.calls.filter(([u]) => isGemini(u))).toHaveLength(0);
  });
});
