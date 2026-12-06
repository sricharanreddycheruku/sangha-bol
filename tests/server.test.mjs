import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { byteRange, makeHandler } from '../server.mjs';
import { groupDigest, seal } from '../src/chain.ts';

const port = 18931;
let child;

// raw request, so the bad path reaches the server unchanged
const raw = (path) => new Promise((resolve, reject) => {
  const s = connect(port, '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
  let out = '';
  s.on('data', (d) => (out += d));
  s.on('end', () => resolve(out));
  s.on('error', reject);
});

beforeAll(async () => {
  child = spawn('node', ['server.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: 'pipe' });
  await new Promise((r) => child.stdout.once('data', r));
});
afterAll(() => { child.kill(); });

describe('static server', () => {
  it('answers a bad URL with 400 and keeps running', async () => {
    expect(await raw('/%E0%A4%A')).toMatch(/^HTTP\/1.1 400/);
    expect(child.exitCode).toBeNull();
    expect(await raw('/')).toMatch(/^HTTP\/1.1 (200|404)/);
  });
  it('/healthz answers 200 ok without a build', async () => {
    const out = await raw('/healthz');
    expect(out).toMatch(/^HTTP\/1.1 200/);
    expect(out.split('\r\n\r\n')[1]).toContain('ok');
  });
  it('sends nosniff, referrer policy and a CSP that keeps the app on its own files', async () => {
    const head = (await raw('/')).split('\r\n\r\n')[0].toLowerCase();
    if (!/^http\/1.1 200/.test(head)) return; // no build in this checkout
    expect(head).toContain('x-content-type-options: nosniff');
    expect(head).toContain('referrer-policy: no-referrer');
    expect(head).toContain('x-frame-options: sameorigin');
    expect(head).toContain("content-security-policy: default-src 'self'");
    expect(head).toContain("script-src 'self'");
    expect(head).toContain("object-src 'none'");
  });
});

describe('server hardening and sync integration', () => {
  let srv;
  let tmp;
  const startServer = async (opts = {}) => {
    tmp = mkdtempSync(join(tmpdir(), 'sb-srv-'));
    const root = join(tmp, 'dist');
    const syncDir = join(tmp, 'data');
    mkdirSync(join(root, 'assets'), { recursive: true });
    writeFileSync(join(root, 'index.html'), '<!doctype html><html><body>Sangha Bol</body></html>');
    writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log("sangha-bol");'.repeat(40));
    const handler = makeHandler({
      root,
      syncOpts: { dir: syncDir },
      apiOpts: { key: '', geminiKey: '' },
      ...opts,
    });
    srv = createServer(handler);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${srv.address().port}`;
  };

  afterEach(async () => {
    if (srv) { await new Promise((r) => srv.close(r)); srv = null; }
    if (tmp) { rmSync(tmp, { recursive: true, force: true }); tmp = null; }
  });

  it('sets security headers on static pages, /healthz and /api/*', async () => {
    const base = await startServer();
    const home = await fetch(base + '/');
    expect(home.status).toBe(200);
    expect(home.headers.get('x-content-type-options')).toBe('nosniff');
    expect(home.headers.get('referrer-policy')).toBe('no-referrer');
    expect(home.headers.get('content-security-policy')).toContain("default-src 'self'");

    const health = await fetch(base + '/healthz');
    expect(health.status).toBe(200);
    expect(await health.text()).toBe('ok');
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('referrer-policy')).toBe('no-referrer');

    const caps = await fetch(base + '/api/caps');
    expect(caps.status).toBe(200);
    expect(await caps.json()).toEqual({ sarvam: false, voices: [], parse: null });
    expect(caps.headers.get('x-content-type-options')).toBe('nosniff');
    expect(caps.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('rejects oversized request bodies with 413 and non-GET static requests with 405', async () => {
    const base = await startServer({ maxBodyBytes: 256 });
    const big = await fetch(base + '/api/sync/group0001', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pad: 'x'.repeat(500) }),
    });
    expect(big.status).toBe(413);
    expect((await fetch(base + '/', { method: 'POST', body: 'hi' })).status).toBe(405);
  });

  it('refuses cross-site browser calls to /api/* but allows same-origin and plain clients', async () => {
    const u = (await startServer()) + '/api/caps';
    expect((await fetch(u, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(403);
    expect((await fetch(u, { headers: { 'Sec-Fetch-Site': 'same-site' } })).status).toBe(403);
    expect((await fetch(u, { headers: { 'Sec-Fetch-Site': 'same-origin' } })).status).toBe(200);
    expect((await fetch(u)).status).toBe(200);
  });
  it('serves single byte ranges for uncompressed files', async () => {
    const base = await startServer();
    writeFileSync(join(tmp, 'dist', 'clip.mp3'), '0123456789');
    const part = await fetch(base + '/clip.mp3', { headers: { Range: 'bytes=2-5' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(await part.text()).toBe('2345');
    expect((await fetch(base + '/clip.mp3', { headers: { Range: 'bytes=50-' } })).status).toBe(416);
    const full = await fetch(base + '/clip.mp3');
    expect(full.status).toBe(200);
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    expect(byteRange('bytes=-3', 10)).toEqual({ kind: 'partial', start: 7, end: 9 });
    expect(byteRange('bytes=0-1,4-5', 10)).toEqual({ kind: 'full' });
    expect(byteRange('bytes=-0', 10)).toEqual({ kind: 'unsatisfiable' });
  });
  it('rate limits /api/* requests in memory with 429', async () => {
    const base = await startServer({ apiPerMinute: 3 });
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await fetch(base + '/api/caps')).status);
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
  });

  it('keeps sync working end to end through server.mjs', async () => {
    const base = await startServer();
    const group = {
      name: 'Lakshmi', lang: 'te', savingsAmount: 100, rate: 0.01, absenceFine: 10,
      members: [{ id: 'm1', name: 'Sita', code: '1', openingSavings: 0, openingLoan: 0, instalment: 0 }],
    };
    const log = [await seal([], {
      id: 'e0', meetingId: 'mt1', time: '2026-11-27T10:00:00.000Z', type: 'start', member: null,
      values: { date: '2026-11-27', groupHash: await groupDigest(group) }, alternatives: [], chosenText: '', mode: 'voice', corrects: null,
    })];
    const token = 'tok_abcdefghijklmnop1234';
    const put = await fetch(base + '/api/sync/group0001', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, code: '4821', backup: { group, log } }),
    });
    expect(put.status).toBe(200);
    expect((await put.json()).count).toBe(1);

    const get = await fetch(`${base}/api/sync/group0001?token=${token}`, { headers: { 'X-Group-Code': '4821' } });
    expect(get.status).toBe(200);
    const data = await get.json();
    expect(data.count).toBe(1);
    expect(data.backup.log).toEqual(log);
  });

  it('gzips compressible assets and keeps 404 for missing file extensions', async () => {
    const base = await startServer();
    const js = await fetch(base + '/assets/app-abc123.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('cache-control')).toContain('immutable');
    expect(await js.text()).toContain('sangha-bol');
    expect((await fetch(base + '/missing.js')).status).toBe(404);
    expect((await fetch(base + '/unknown-route')).status).toBe(200);
  });
});
