// Small static file server for the built app. Listens on $PORT (default 8080).
import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { makeApi } from './api.mjs';
import { makeSync } from './sync.mjs';

const DEFAULT_ROOT = resolve(fileURLToPath(new URL('./dist', import.meta.url)));
const DEFAULT_MAX_BODY = 4 * 1024 * 1024;

// the app loads only its own files; inline styles are allowed because the screens set a few style attributes
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; "
    + "worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

const BASE_SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest']);

function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] ?? req.socket?.remoteAddress ?? '?';
}

function sendJson(res, status, body, extra = {}) {
  res.writeHead(status, {
    ...BASE_SECURITY,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extra,
  });
  res.end(JSON.stringify(body));
}

function sendText(res, status, text, extra = {}) {
  res.writeHead(status, {
    ...BASE_SECURITY,
    'Content-Type': 'text/plain; charset=utf-8',
    ...extra,
  });
  res.end(text);
}

/** Creates the HTTP server handler without binding a port. */
export function makeHandler(opts = {}) {
  const root = resolve(opts.root ?? DEFAULT_ROOT);
  const maxBodyBytes = opts.maxBodyBytes ?? DEFAULT_MAX_BODY;
  const apiPerMinute = opts.apiPerMinute ?? 300;
  const now = opts.now ?? Date.now;
  const api = opts.api ?? makeApi(opts.apiOpts);
  const sync = opts.sync ?? makeSync(opts.syncOpts);
  const hits = new Map();
  const gzCache = new Map();

  const apiLimited = (ip) => {
    const t = now();
    if (hits.size > 5000) for (const [k, h] of hits) if (h.reset < t) hits.delete(k);
    let h = hits.get(ip);
    if (!h || h.reset < t) { h = { n: 0, reset: t + 60000 }; hits.set(ip, h); }
    return ++h.n > apiPerMinute;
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

  return async function handler(req, res) {
    let path;
    try { path = new URL(req.url, 'http://x').pathname; } catch {
      sendText(res, 400, 'Bad request');
      return;
    }
    const len = Number(req.headers['content-length']);
    if (Number.isFinite(len) && len > maxBodyBytes) {
      req.resume();
      sendJson(res, 413, { error: 'too large' });
      return;
    }
    if (path === '/healthz') {
      res.writeHead(200, { ...BASE_SECURITY, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : 'ok');
      return;
    }
    if (path.startsWith('/api/')) {
      for (const [k, v] of Object.entries(BASE_SECURITY)) res.setHeader(k, v);
      if (apiLimited(clientIp(req))) {
        sendJson(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
        return;
      }
      // guard chunked bodies without Content-Length from exceeding maxBodyBytes
      if (!Number.isFinite(len) && req.headers['transfer-encoding']) {
        let size = 0;
        req.on('data', (c) => {
          size += c.length;
          if (size > maxBodyBytes) {
            if (!res.headersSent) sendJson(res, 413, { error: 'too large' });
            req.destroy();
          }
        });
      }
      if (await sync(req, res, path)) return;
      if (await api(req, res, path)) return;
      sendJson(res, 404, { error: 'not found' });
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
      return;
    }
    let hit = await load(path);
    if (hit === 'bad') {
      sendText(res, 400, 'Bad request');
      return;
    }
    // unknown paths without a file extension open the app
    if (!hit && !extname(path)) hit = await load('/index.html');
    if (!hit) {
      sendText(res, 404, 'Not found');
      return;
    }
    const ext = extname(hit.file);
    const hashed = hit.file.startsWith(join(root, 'assets'));
    const acceptsGz = /\bgzip\b/i.test(String(req.headers['accept-encoding'] ?? ''));
    let payload = hit.body;
    const headers = {
      ...SECURITY_HEADERS,
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (acceptsGz && COMPRESSIBLE.has(ext) && hit.body.length >= 256) {
      let gz = gzCache.get(hit.file);
      if (!gz || gz.rawLen !== hit.body.length) {
        if (gzCache.size > 128) gzCache.clear();
        gz = { rawLen: hit.body.length, buf: gzipSync(hit.body) };
        gzCache.set(hit.file, gz);
      }
      if (gz.buf.length < hit.body.length) {
        payload = gz.buf;
        headers['Content-Encoding'] = 'gzip';
        headers['Vary'] = 'Accept-Encoding';
      }
    }
    headers['Content-Length'] = String(payload.length);
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : payload);
  };
}

export function makeServer(opts = {}) {
  return createServer(makeHandler(opts));
}

let isMain = false;
try {
  isMain = !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
} catch { isMain = false; }

if (isMain) {
  const port = Number(process.env.PORT) || 8080;
  makeServer().listen(port, '0.0.0.0', () => console.log(`Sangha Bol is running on port ${port}`));
}
