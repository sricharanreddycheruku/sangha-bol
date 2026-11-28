// Small static file server for the built app. Listens on $PORT (default 8080).
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { makeApi } from './api.mjs';
import { makeSync } from './sync.mjs';

const root = resolve(fileURLToPath(new URL('./dist', import.meta.url)));
const requestedPort = process.env.PORT;
const port = requestedPort === '0' ? 0 : Number(requestedPort) || 8080;
const api = makeApi();
const sync = makeSync();
const assetsRoot = join(root, 'assets');
const buildAssets = (await readdir(assetsRoot, { withFileTypes: true }).catch(() => []))
  .filter((entry) => entry.isFile())
  .map((entry) => '/assets/' + encodeURIComponent(entry.name))
  .sort();
const windows = new Map();
const compressed = new Map();
const API_LIMIT = 450;
const MAX_BODY = 4 * 1024 * 1024;
const WINDOW_MS = 60_000;

function trustedForwardedIp(req) {
  const forwarded = req.headers['cf-connecting-ip'];
  return process.env.RENDER === 'true' && typeof forwarded === 'string' && isIP(forwarded) ? forwarded : null;
}

function apiLimited(ip) {
  const now = Date.now();
  if (windows.size > 1000) {
    for (const [key, count] of windows) if (count.until <= now) windows.delete(key);
  }
  let count = windows.get(ip);
  if (!count || count.until <= now) {
    if (!count && windows.size >= 5000) return true;
    count = { until: now + WINDOW_MS, requests: 0 };
    windows.set(ip, count);
  }
  return ++count.requests > API_LIMIT;
}

// the app loads only its own files; inline styles are allowed because the screens set a few style attributes
const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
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
  for (const [key, value] of Object.entries(security)) res.setHeader(key, value);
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
  if (path.startsWith('/api/')) {
    const forwarded = trustedForwardedIp(req);
    const tooLarge = Number(req.headers['content-length']) > MAX_BODY;
    if (tooLarge || apiLimited(forwarded ?? req.socket.remoteAddress)) {
      res.writeHead(tooLarge ? 413 : 429, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: tooLarge ? 'too large' : 'too many requests' }));
      req.resume();
      return;
    }
    // The route limiters share the verified client address and retain their own route budgets.
    if (forwarded) req.headers['x-forwarded-for'] = forwarded;
    else delete req.headers['x-forwarded-for'];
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
  const hashed = hit.file.startsWith(assetsRoot + sep);
  if (path === '/sw.js') {
    hit.body = hit.body.toString('utf8').replace('const BUILD_ASSETS = [];', 'const BUILD_ASSETS = ' + JSON.stringify(buildAssets) + ';');
  }
  const ext = extname(hit.file);
  if (hashed && (ext === '.js' || ext === '.css')) {
    res.setHeader('Vary', 'Accept-Encoding');
    const acceptsGzip = String(req.headers['accept-encoding'] ?? '').split(',').some((s) => /^\s*gzip\s*(?:;\s*q=(?!0(?:\.0*)?\s*$)[\d.]+)?\s*$/i.test(s));
    if (acceptsGzip) {
      if (!compressed.has(hit.file)) compressed.set(hit.file, gzipSync(hit.body));
      hit.body = compressed.get(hit.file);
      res.setHeader('Content-Encoding', 'gzip');
    }
  }
  res.writeHead(200, {
    'Content-Type': types[ext] ?? 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  res.end(req.method === 'HEAD' ? undefined : hit.body);
}).listen(port, '0.0.0.0', function () { console.log(`Sangha Bol is running on port ${this.address().port}`); });
