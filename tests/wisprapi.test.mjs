import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { makeApi } from '../api.mjs';

// No Wispr key exists for this project yet: the Wispr endpoint here is a mock built from the public docs
// (api-docs.wisprflow.ai/generate_access_token), not a live check.

describe('/api/wispr-token', () => {
  let server;
  afterEach(() => new Promise((r) => (server ? server.close(() => r()) : r())));
  const start = async (opts) => {
    const api = makeApi({ key: '', geminiKey: '', ...opts });
    server = createServer(async (req, res) => { if (!(await api(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end(); } });
    await new Promise((r) => server.listen(0, '127.0.0.1', () => r()));
    return `http://127.0.0.1:${server.address().port}`;
  };
  const caps = async (base) => (await fetch(base + '/api/caps')).json();
  it('does not exist without a key, and caps say nothing about Wispr', async () => {
    const base = await start({ wisprKey: '' });
    expect((await fetch(base + '/api/wispr-token', { method: 'POST' })).status).toBe(404);
    expect(await caps(base)).not.toHaveProperty('wispr');
  });
  it('turns the key into a short client token without ever sending the key back', async () => {
    const f = vi.fn(async (_url, _init) => new Response(JSON.stringify({ access_token: 'eyJ.client', expires_in: 300 }), { status: 200 }));
    const base = await start({ wisprKey: 'fl-secret', wisprUrl: 'https://wispr.test/api/v1/dash', fetch: f });
    expect((await caps(base)).wispr).toBe(true);
    const r = await fetch(base + '/api/wispr-token', { method: 'POST' });
    const body = await r.text();
    expect(r.status).toBe(200);
    expect(JSON.parse(body)).toEqual({ token: 'eyJ.client', expires_in: 300 });
    expect(body).not.toContain('fl-secret');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://wispr.test/api/v1/dash/generate_access_token');
    expect(init.headers.Authorization).toBe('Bearer fl-secret');
    expect(JSON.parse(String(init.body)).duration_secs).toBe(300);
  });
  it('is rate limited per client', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ access_token: 't', expires_in: 300 }), { status: 200 }));
    const base = await start({ wisprKey: 'k', fetch: f });
    const codes = [];
    for (let i = 0; i < 8; i++) codes.push((await fetch(base + '/api/wispr-token', { method: 'POST' })).status);
    expect(codes.slice(0, 6)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(codes.slice(6)).toEqual([429, 429]);
  });
  it('a refused key turns Wispr off until restart', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 401 }));
    const base = await start({ wisprKey: 'bad', fetch: f });
    expect((await fetch(base + '/api/wispr-token', { method: 'POST' })).status).toBe(503);
    expect((await fetch(base + '/api/wispr-token', { method: 'POST' })).status).toBe(503);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await caps(base)).not.toHaveProperty('wispr');
  });
});

describe('content security policy', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
  it('lets the page reach Wispr only when the server has a Wispr key', async () => {
    vi.stubEnv('NO_ENV_FILE', '1');
    vi.stubEnv('WISPR_API_KEY', '');
    vi.resetModules();
    const off = (await import('../server.mjs')).SECURITY_HEADERS['Content-Security-Policy'];
    expect(off).not.toContain('wisprflow');
    vi.stubEnv('WISPR_API_KEY', 'k');
    vi.resetModules();
    const on = (await import('../server.mjs')).SECURITY_HEADERS['Content-Security-Policy'];
    expect(on).toContain("connect-src 'self' wss://platform-api.wisprflow.ai;");
  });
});
