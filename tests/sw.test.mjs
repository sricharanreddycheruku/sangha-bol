import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
function worker(network) {
  const handlers = new Map(), items = new Map(), calls = [], precached = [];
  const cache = {
    match: async (key) => items.get(key)?.clone(),
    put: async (key, res) => { items.set(key, res.clone()); },
    addAll: async (files) => { precached.push(...files); },
    add: async () => {},
  };
  runInNewContext(code, {
    URL, Response, Set,
    fetch: async (req) => { calls.push(req); return network(req); },
    caches: { open: async () => cache, keys: async () => [] },
    self: { location: { origin: 'https://app.example' }, addEventListener: (k, fn) => handlers.set(k, fn), skipWaiting: async () => {}, clients: { claim: async () => {} } },
  });
  const send = (path, opts = {}) => {
    let answer;
    handlers.get('fetch')({ request: { url: 'https://app.example' + path, method: 'GET', mode: 'cors', headers: new Headers(), ...opts }, respondWith: (p) => { answer = p; } });
    return answer;
  };
  return { send, calls, items, cache, handlers, precached };
}

describe('offline service worker', () => {
  it('precaches lazy screen assets from the production build manifest', async () => {
    const w = worker((req) => {
      if (req === '/') return new Response('<script src="/assets/main.js"></script>');
      if (req === '/asset-manifest.json') return new Response(JSON.stringify({
        'index.html': { file: 'assets/main.js', css: ['assets/main.css'] },
        'src/screens/Reports.tsx': { file: 'assets/reports.js', css: ['assets/reports.css'] },
      }));
      return new Response(null, { status: 404 });
    });
    let installed;
    w.handlers.get('install')({ waitUntil: (p) => { installed = p; } });
    await installed;
    expect(w.precached).toEqual(expect.arrayContaining(['/assets/main.js', '/assets/main.css', '/assets/reports.js', '/assets/reports.css']));
    expect(await w.items.get('/').text()).toContain('/assets/main.js');
  });
  it('rejects an install when HTML and the asset manifest came from different deployments', async () => {
    const w = worker((req) => req === '/' ? new Response('<script src="/assets/new.js"></script>') : new Response(JSON.stringify({ 'index.html': { file: 'assets/old.js' } })));
    let installed;
    w.handlers.get('install')({ waitUntil: (p) => { installed = p; } });
    await expect(installed).rejects.toThrow('manifest disagree');
    expect(w.items.has('/')).toBe(false);
  });
  it('does not replace a complete cached shell during a network navigation', async () => {
    const w = worker(() => new Response('new deployment'));
    await w.cache.put('/', new Response('complete previous shell'));
    expect(await (await w.send('/', { mode: 'navigate' })).text()).toBe('new deployment');
    expect(await w.items.get('/').text()).toBe('complete previous shell');
  });
  it('does not intercept financial APIs, health checks, or authorized requests', () => {
    const w = worker(() => new Response('network'));
    for (const path of ['/api', '/api/sync/group', '/healthz']) expect(w.send(path)).toBeUndefined();
    expect(w.send('/assets/a.js', { headers: new Headers({ Range: 'bytes=0-10' }) })).toBeUndefined();
    expect(w.send('/private', { headers: new Headers({ Authorization: 'Bearer secret' }) })).toBeUndefined();
    expect(w.calls).toHaveLength(0);
  });
  it('plays a cached voice clip offline using byte ranges', async () => {
    const w = worker(() => { throw new Error('offline'); });
    await w.cache.put('/voice/a.mp3', new Response('0123456789', { headers: { 'Content-Type': 'audio/mpeg' } }));
    const part = await w.send('/voice/a.mp3', { headers: new Headers({ Range: 'bytes=2-5' }) });
    expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe('bytes 2-5/10');
    expect(await part.text()).toBe('2345');
    const tail = await w.send('/voice/a.mp3', { headers: new Headers({ Range: 'bytes=-3' }) });
    expect(await tail.text()).toBe('789');
    const bad = await w.send('/voice/a.mp3', { headers: new Headers({ Range: 'bytes=20-' }) });
    expect(bad.status).toBe(416);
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
  it('falls back to the cached shell when the server is unavailable', async () => {
    const w = worker(() => new Response('down', { status: 503 }));
    await w.cache.put('/', new Response('offline shell'));
    expect(await (await w.send('/records?lang=en', { mode: 'navigate' })).text()).toBe('offline shell');
    expect(w.items.has('/records')).toBe(false);
  });
});
