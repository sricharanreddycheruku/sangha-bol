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
