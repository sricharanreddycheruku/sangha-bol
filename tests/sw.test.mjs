import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
function worker(network, { openFails = false } = {}) {
  const handlers = new Map(), items = new Map(), calls = [];
  const cache = {
    match: async (key) => items.get(key)?.clone(),
    put: async (key, res) => { if (res.status === 206) throw new TypeError('partial'); items.set(key, res.clone()); },
    addAll: async () => {},
    add: async () => {},
  };
  runInNewContext(code, {
    URL, Response, Set, Math,
    location: { origin: 'https://app.example' },
    fetch: async (req) => { calls.push(req); return network(req); },
    caches: { open: async () => { if (openFails) throw new Error('storage blocked'); return cache; }, keys: async () => [] },
    self: { addEventListener: (k, fn) => handlers.set(k, fn), skipWaiting: async () => {}, clients: { claim: async () => {} } },
  });
  const send = (path, opts = {}) => {
    let answer;
    handlers.get('fetch')({ request: { url: 'https://app.example' + path, method: 'GET', mode: 'cors', headers: new Headers(), ...opts }, respondWith: (p) => { answer = p; } });
    return answer;
  };
  return { send, calls, items, cache };
}

describe('offline service worker', () => {
  it('does not intercept financial APIs, health checks or authorised requests', () => {
    const w = worker(() => new Response('network'));
    for (const path of ['/api/sync/group', '/api/stt', '/healthz']) expect(w.send(path)).toBeUndefined();
    expect(w.send('/private', { headers: new Headers({ Authorization: 'Bearer secret' }) })).toBeUndefined();
    expect(w.calls).toHaveLength(0);
  });
  it('serves a cached hashed asset without hitting the network', async () => {
    const w = worker(() => { throw new Error('offline'); });
    await w.cache.put('/assets/app-abc.js', new Response('cached'));
    expect(await (await w.send('/assets/app-abc.js')).text()).toBe('cached');
    expect(w.calls).toHaveLength(0);
  });
  it('finishes caching a successful page before returning it', async () => {
    const w = worker(() => new Response('fresh'));
    expect(await (await w.send('/', { mode: 'navigate' })).text()).toBe('fresh');
    expect(await w.items.get('/').text()).toBe('fresh');
  });
  it('falls back to the cached shell when the server errors on a page load', async () => {
    const w = worker(() => new Response('down', { status: 503 }));
    await w.cache.put('/', new Response('offline shell'));
    expect(await (await w.send('/records?lang=en', { mode: 'navigate' })).text()).toBe('offline shell');
    expect(w.items.has('/records')).toBe(false);
  });
  it('never stores a partial response and still returns it', async () => {
    const w = worker(() => new Response('part', { status: 206 }));
    expect((await w.send('/voice/te/a.mp3')).status).toBe(206);
    expect(w.items.has('/voice/te/a.mp3')).toBe(false);
  });
  it('keeps serving online when CacheStorage cannot be opened', async () => {
    const w = worker(() => new Response('online'), { openFails: true });
    expect(await (await w.send('/', { mode: 'navigate' })).text()).toBe('online');
  });
});

describe('offline voice clips', () => {
  it('answers a byte range from a cached clip with 206 and never caches the slice', async () => {
    const w = worker(() => { throw new Error('offline'); });
    await w.cache.put('/voice/te/a.mp3', new Response('0123456789', { headers: { 'Content-Type': 'audio/mpeg' } }));
    const r = await w.send('/voice/te/a.mp3', { headers: new Headers({ Range: 'bytes=2-5' }) });
    expect(r.status).toBe(206);
    expect(r.headers.get('Content-Range')).toBe('bytes 2-5/10');
    expect(await r.text()).toBe('2345');
    const tail = await w.send('/voice/te/a.mp3', { headers: new Headers({ Range: 'bytes=-3' }) });
    expect(await tail.text()).toBe('789');
    expect((await w.send('/voice/te/a.mp3', { headers: new Headers({ Range: 'bytes=20-' }) })).status).toBe(416);
    expect(await w.items.get('/voice/te/a.mp3').text()).toBe('0123456789');
  });
  it('goes to the network for a range on a clip that is not cached yet', async () => {
    const w = worker(() => new Response('ab', { status: 206 }));
    expect((await w.send('/voice/hi/b.mp3', { headers: new Headers({ Range: 'bytes=0-1' }) })).status).toBe(206);
    expect(w.calls).toHaveLength(1);
  });
});
