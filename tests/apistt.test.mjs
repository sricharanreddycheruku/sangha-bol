// What the server does with a recorded take when Sarvam or Gemini is missing, refused or out of quota.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { makeApi } from '../api.mjs';

describe('/api/stt routing', () => {
  let server = null;
  afterEach(() => new Promise((r) => (server ? server.close(() => r()) : r())));
  const start = async (opts) => {
    const api = makeApi({ key: '', geminiKey: '', ...opts });
    server = createServer(async (req, res) => { if (!(await api(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end(); } });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const stt = (base, lang = 'te') => fetch(base + '/api/stt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: 'AAAA', mime: 'audio/webm', lang, keyterms: ['Lakshmi'] }) });
  const caps = async (base) => (await fetch(base + '/api/caps')).json();
  const heard = (text) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
  const isGemini = (u) => String(u).includes('generativelanguage');

  it('has no server listener without keys, so the page keeps the browser', async () => {
    const fetch2 = vi.fn();
    const base = await start({ fetch: fetch2 });
    expect((await caps(base)).stt).toBeUndefined();
    expect((await stt(base)).status).toBe(503);
    expect(fetch2).not.toHaveBeenCalled();
  });

  it('hears with Gemini when only a Gemini key is set, in the meeting language with the names', async () => {
    const calls = [];
    const base = await start({ geminiKey: 'g', fetch: vi.fn(async (u, i) => { calls.push([String(u), i]); return heard('లక్ష్మి వచ్చింది'); }) });
    expect((await caps(base)).stt).toBe('gemini');
    const r = await stt(base);
    expect(await r.json()).toEqual({ transcript: 'లక్ష్మి వచ్చింది' });
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toContain('generativelanguage');
    const prompt = JSON.parse(String(calls[0][1].body)).contents[0].parts[0].text;
    expect(prompt).toMatch(/Telugu/);
    expect(prompt).toContain('Lakshmi');
  });

  it('tries Sarvam first, and after it refuses goes straight to Gemini', async () => {
    const urls = [];
    const base = await start({ key: 'k', geminiKey: 'g', fetch: vi.fn(async (u) => { urls.push(String(u)); return isGemini(u) ? heard('ok') : new Response('{}', { status: 402 }); }) });
    expect((await stt(base)).status).toBe(200);
    expect(urls.map(isGemini)).toEqual([false, true]);
    expect((await stt(base)).status).toBe(200);
    expect(urls.map(isGemini)).toEqual([false, true, true]);
    expect((await caps(base)).stt).toBe('gemini');
  });

  it('answers 429 when Gemini is out of free quota, so the page moves to the browser', async () => {
    const base = await start({ geminiKey: 'g', fetch: vi.fn(async () => new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 })) });
    expect((await stt(base)).status).toBe(429);
  });
});
