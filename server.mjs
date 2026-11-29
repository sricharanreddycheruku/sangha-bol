// Small static file server for the built app. Listens on $PORT (default 8080).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { isWithin, staticPath } from './static-path.mjs';
import { fileURLToPath } from 'node:url';
import { makeApi } from './api.mjs';
import { makeSync } from './sync.mjs';
import { buildReady } from './build-readiness.mjs';
import { byteRange } from './public/byte-range.mjs';

const root = resolve(fileURLToPath(new URL('./dist', import.meta.url)));
const port = Number(process.env.PORT) || 8080;
const api = makeApi();
const sync = makeSync();

// the app loads only its own files; inline styles are allowed because the screens set a few style attributes
const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), geolocation=(), payment=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; "
    + "worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

async function load(urlPath) {
  const resolved = staticPath(root, urlPath);
  if (resolved === 'bad') return 'bad';
  if (!resolved) return null;
  const file = resolved.file;
  try {
    return { file, body: await readFile(file) };
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  let path;
  try { path = new URL(req.url, 'http://x').pathname; } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad request');
    return;
  }
  if (path === '/healthz') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { 'Content-Type': 'text/plain', Allow: 'GET, HEAD' }); res.end('Method not allowed'); return; }
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : 'ok');
    return;
  }
  if (path === '/readyz') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { 'Content-Type': 'text/plain', Allow: 'GET, HEAD' }); res.end('Method not allowed'); return; }
    const ready = await buildReady(file => readFile(join(root, file), 'utf8'),
      async file => { try { const s = await stat(join(root, file)); return s.isFile() && s.size > 0; } catch { return false; } });
    res.writeHead(ready ? 200 : 503, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : ready ? 'ready' : 'build unavailable');
    return;
  }
  if (await sync(req, res, path)) return;
  if (await api(req, res, path)) return;
  if (path === '/api' || path.startsWith('/api/')) { res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify({ error: 'Not found' })); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { 'Content-Type': 'text/plain', Allow: 'GET, HEAD' }); res.end('Method not allowed'); return; }
  let hit = await load(path);
  if (hit === 'bad') {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad request');
    return;
  }
  // unknown paths without a file extension open the app
  if (!hit && !extname(path)) hit = await load('/index.html');
  if (!hit) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }
  const hashed = isWithin(join(root, 'assets'), hit.file);
  const headers = {
    ...security,
    'Content-Type': types[extname(hit.file)] ?? 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'Accept-Ranges': 'bytes',
  };
  // A range applies only to GET. Ignore If-Range unless a validator is implemented.
  const range = req.method === 'GET' && !req.headers['if-range'] ? byteRange(req.headers.range, hit.body.length) : {kind:'full'};
  if (range.kind === 'unsatisfiable') {
    res.writeHead(416, {...headers, 'Content-Range': 'bytes */' + hit.body.length, 'Content-Length': '0'});
    res.end(); return;
  }
  if (range.kind === 'partial') {
    const {start,end} = range;
    res.writeHead(206, {...headers, 'Content-Range': `bytes ${start}-${end}/${hit.body.length}`, 'Content-Length': String(end-start+1)});
    res.end(hit.body.subarray(start,end+1)); return;
  }
  res.writeHead(200, {...headers,'Content-Length':String(hit.body.length)});
  res.end(req.method === 'HEAD' ? undefined : hit.body);
}).listen(port, '0.0.0.0', () => console.log(`Sangha Bol is running on port ${port}`));
