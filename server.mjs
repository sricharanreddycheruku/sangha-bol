// Small static file server for the built app. Listens on $PORT (default 8080).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeApi } from './api.mjs';
import { makeSync } from './sync.mjs';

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
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

async function load(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { return 'bad'; }
  const rel = normalize(decoded).replace(/^([/\\]|\.\.[/\\])+/, '');
  const file = join(root, rel || 'index.html');
  if (!file.startsWith(root)) return null;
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
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : 'ok');
    return;
  }
  if (await sync(req, res, path)) return;
  if (await api(req, res, path)) return;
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
  const hashed = hit.file.startsWith(join(root, 'assets'));
  res.writeHead(200, {
    ...security,
    'Content-Type': types[extname(hit.file)] ?? 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  res.end(req.method === 'HEAD' ? undefined : hit.body);
}).listen(port, '0.0.0.0', () => console.log(`Sangha Bol is running on port ${port}`));
