import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { makeApi } from '../api.mjs';

let server;
async function start(opts) {
  const api = makeApi({ geminiKey: '', key: 'k', ...opts });
  server = createServer(async (req, res) => { if (!(await api(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${server.address().port}`;
}
afterEach(() => new Promise((r) => (server ? server.close(r) : r())));
const tts = (base) => fetch(base + '/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'hello', lang: 'en' }) });
const okAudio = () => vi.fn(async () => new Response(JSON.stringify({ audios: [Buffer.from('a').toString('base64')] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

describe('SARVAM_DAILY_LIMIT', () => {
  it('answers 503 and reports voices off once the day is used up, then resets next day', async () => {
    let t = Date.parse('2026-11-30T10:00:00Z');
    const fetch = okAudio();
    const base = await start({ dailyLimit: 2, fetch, now: () => t });
    expect((await tts(base)).status).toBe(200);
    expect((await tts(base)).status).toBe(200);
    expect((await tts(base)).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await (await globalThis.fetch(base + '/api/caps')).json()).toEqual({ sarvam: false, voices: [], parse: null });
    t += 24 * 3600 * 1000;
    expect((await tts(base)).status).toBe(200);
    expect((await (await globalThis.fetch(base + '/api/caps')).json()).sarvam).toBe(true);
  });
  it('has no cap by default', async () => {
    const base = await start({ fetch: okAudio() });
    for (let i = 0; i < 5; i++) expect((await tts(base)).status).toBe(200);
  });
  it('parse falls back to Gemini when Sarvam is capped', async () => {
    const calls = [];
    const fetch = vi.fn(async (url) => {
      calls.push(String(url));
      if (String(url).includes('generativelanguage')) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"savings":100}' }] } }] }), { status: 200 });
      return new Response(JSON.stringify({ audios: [Buffer.from('a').toString('base64')] }), { status: 200 });
    });
    const base = await start({ dailyLimit: 1, geminiKey: 'g', fetch });
    expect((await tts(base)).status).toBe(200);
    await globalThis.fetch(base + '/api/parse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'hundred', fields: ['savings'], members: [] }) });
    expect(calls.filter((u) => u.includes('api.sarvam.ai'))).toHaveLength(1);
    expect(calls.some((u) => u.includes('generativelanguage'))).toBe(true);
    expect((await (await globalThis.fetch(base + '/api/caps')).json()).parse).toBe('gemini');
  });
});

describe('a Sarvam key with no credit', () => {
  for (const [status, body] of [[429, '{"error":{"code":"insufficient_quota_error"}}'], [402, '{}'], [401, '{}'], [403, '{}']]) {
    it(`a ${status} refusal turns Sarvam off until restart, and parse moves to Gemini`, async () => {
      const calls = [];
      const fetch = vi.fn(async (url) => {
        calls.push(String(url));
        if (String(url).includes('generativelanguage')) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"savings":100}' }] } }] }), { status: 200 });
        return new Response(body, { status });
      });
      const base = await start({ geminiKey: 'g', fetch });
      // the voice moves to Gemini too; this fake answers text, not audio, so it is an upstream error
      expect((await tts(base)).status).toBe(502);
      expect((await tts(base)).status).toBe(502);
      expect(calls.filter((u) => u.includes('api.sarvam.ai'))).toHaveLength(1);
      expect(await (await globalThis.fetch(base + '/api/caps')).json()).toEqual({ sarvam: false, voices: [], parse: 'gemini', stt: 'gemini', tts: 'gemini' });
    });
  }
  it('listening moves to Gemini when Sarvam refuses the audio, and skips Sarvam after that', async () => {
    const calls = [];
    const sent = [];
    const fetch = vi.fn(async (url, init) => {
      calls.push(String(url));
      if (String(url).includes('generativelanguage')) { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ' లక్ష్మి పొదుపు 100\n' }] } }] }), { status: 200 }); }
      return new Response('{}', { status: 402 });
    });
    const base = await start({ geminiKey: 'g', fetch });
    const stt = () => globalThis.fetch(base + '/api/stt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: 'te', mime: 'audio/webm;codecs=opus', audio: 'AAAA', keyterms: ['Lakshmi'] }) });
    for (let i = 0; i < 2; i++) {
      const r = await stt();
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ transcript: 'లక్ష్మి పొదుపు 100' });
    }
    expect(calls.filter((u) => u.includes('api.sarvam.ai'))).toHaveLength(1);
    const parts = sent[0].contents[0].parts;
    expect(parts[0].text).toMatch(/Telugu/);
    expect(parts[0].text).toMatch(/Lakshmi/);
    expect(parts[1].inline_data).toEqual({ mime_type: 'audio/webm', data: 'AAAA' });
  });
  it('with no keys at all, listening stays off', async () => {
    const base = await start({ key: '', geminiKey: '', fetch: vi.fn() });
    const r = await globalThis.fetch(base + '/api/stt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: 'te', audio: 'AAAA' }) });
    expect(r.status).toBe(503);
  });
  it('a plain 429 (busy) does not turn the key off', async () => {
    const fetch = vi.fn(async () => new Response('{"error":"rate limited"}', { status: 429 }));
    const base = await start({ fetch });
    expect((await tts(base)).status).toBe(429);
    expect((await (await globalThis.fetch(base + '/api/caps')).json()).sarvam).toBe(true);
  });
});
