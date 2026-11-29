import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { connect } from 'node:net';

const port = 18931;
let child;

// raw request, so the bad path reaches the server unchanged
const raw = (path, method = 'GET', extra = '') => new Promise((resolve, reject) => {
  const s = connect(port, '127.0.0.1', () => s.write(`${method} ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n${extra}\r\n`));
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
  it('/readyz reports unavailable rather than claiming a missing build is ready', async () => {
    const root = await raw('/');
    const ready = await raw('/readyz');
    if (/^HTTP\/1.1 404/.test(root)) expect(ready).toMatch(/^HTTP\/1.1 503/);
    else expect(ready).toMatch(/^HTTP\/1.1 (200|503)/);
    expect(ready.toLowerCase()).toContain('cache-control: no-store');
    expect(await raw('/readyz', 'PUT')).toMatch(/^HTTP\/1.1 405/);
  });
  it('never serves HTML as an unknown API response', async () => {
    const out = await raw('/api/not-a-real-endpoint');
    expect(out).toMatch(/^HTTP\/1.1 404/);
    expect(out.toLowerCase()).toContain('content-type: application/json');
  });
  it('sends nosniff and a CSP that keeps the app on its own files', async () => {
    const head = (await raw('/')).split('\r\n\r\n')[0].toLowerCase();
    if (!/^http\/1.1 200/.test(head)) return; // no build in this checkout
    expect(head).toContain('x-content-type-options: nosniff');
    expect(head).toContain("content-security-policy: default-src 'self'");
    expect(head).toContain("script-src 'self'");
    expect(head).toContain("object-src 'none'");
  });
  it('does not expose repository files through encoded traversal paths', async () => {
    expect(await raw('/%2e%2e%2fpackage.json')).toMatch(/^HTTP\/1\.1 404/);
    expect(await raw('/..%5cpackage.json')).toMatch(/^HTTP\/1\.1 404/);
  });
  it('does not serve static assets for write methods', async () => {
    expect(await raw('/', 'POST')).toMatch(/^HTTP\/1\.1 405/);
    expect(await raw('/healthz', 'PUT')).toMatch(/^HTTP\/1\.1 405/);
  });

});

describe('audio range delivery', () => {
  it('serves byte ranges with correct bounds when production is built', async () => {
    const full = await raw('/voice/en/1d715775ad5b.mp3', 'HEAD');
    if (!full.startsWith('HTTP/1.1 200')) return;
    const head = full.toLowerCase();
    expect(head).toContain('accept-ranges: bytes');
    const part = await raw('/voice/en/1d715775ad5b.mp3', 'GET', 'Range: bytes=0-9\r\n');
    expect(part).toMatch(/^HTTP\/1\.1 206/);
    expect(part.toLowerCase()).toContain('content-range: bytes 0-9/');
    expect(part.toLowerCase()).toContain('content-length: 10');
    const bad = await raw('/voice/en/1d715775ad5b.mp3', 'GET', 'Range: bytes=-0\r\n');
    expect(bad).toMatch(/^HTTP\/1\.1 416/);
  });
});
