// Small static file server for the built app. Listens on $PORT (default 8080).
import { createServer } from 'node:http';
import { realpathSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { makeApi } from './api.mjs';
import { makeSync } from './sync.mjs';
import { makePhone } from './phone.mjs';

// keys for local runs can sit in .env next to this file; real environment variables win
if (!process.env.NO_ENV_FILE) { try { process.loadEnvFile(fileURLToPath(new URL('.env', import.meta.url))); } catch {} }

const DEFAULT_ROOT = resolve(fileURLToPath(new URL('./dist', import.meta.url)));
const DEFAULT_MAX_BODY = 4 * 1024 * 1024;

// the app loads only its own files; inline styles are allowed because the screens set a few style attributes
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'" + (process.env.WISPR_API_KEY ? ' wss://platform-api.wisprflow.ai' : '') + " https://huggingface.co https://*.hf.co; "
    + "worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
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
  '.wasm': 'application/wasm',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest']);

// X-Forwarded-For can be set by anyone; only Render's edge header is trusted, and only on Render
function trustedForwardedIp(req) {
  const forwarded = req.headers['cf-connecting-ip'];
  return process.env.RENDER === 'true' && typeof forwarded === 'string' && isIP(forwarded) ? forwarded : null;
}

/** One RFC 9110 byte range for a body of `size` bytes; multi-range and malformed headers get the full body. */
export function byteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? '').trim());
  if (!m || (!m[1] && !m[2])) return { kind: 'full' };
  const a = m[1] ? Number(m[1]) : null, b = m[2] ? Number(m[2]) : null;
  if ((a !== null && !Number.isSafeInteger(a)) || (b !== null && !Number.isSafeInteger(b)) || size === 0 || (a === null && b === 0)) return { kind: 'unsatisfiable' };
  const start = a === null ? Math.max(0, size - b) : a;
  const end = a === null || b === null ? size - 1 : Math.min(size - 1, b);
  return start >= size || end < start ? { kind: 'unsatisfiable' } : { kind: 'partial', start, end };
}

function acceptsGzip(req) {
  return String(req.headers['accept-encoding'] ?? '').split(',')
    .some((s) => /^\s*gzip\s*(?:;\s*q=(?!0(?:\.0*)?\s*$)[\d.]+)?\s*$/i.test(s));
}

function sendJson(res, status, body, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}

function sendText(res, status, text, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...extra });
  res.end(text);
}

/** Creates the HTTP server handler without binding a port. */
export function makeHandler(opts = {}) {
  const root = resolve(opts.root ?? DEFAULT_ROOT);
  const assetsRoot = join(root, 'assets');
  const maxBodyBytes = opts.maxBodyBytes ?? DEFAULT_MAX_BODY;
  const apiPerMinute = opts.apiPerMinute ?? 450;
  const now = opts.now ?? Date.now;
  const api = opts.api ?? makeApi(opts.apiOpts);
  const sync = opts.sync ?? makeSync(opts.syncOpts);
  const phone = opts.phone ?? makePhone(opts.phoneOpts);
  const hits = new Map();
  const gzCache = new Map();
  let buildAssets;

  // the service worker gets the build's hashed files, including the lazily loaded screens
  // the speech runtime (.wasm, 15 MB) and the read-back voice's sound rules (.data, 18 MB) are kept with the offline
  // voice pack, only on phones that download it
  const listAssets = () => (buildAssets ??= readdir(assetsRoot, { withFileTypes: true })
    .catch(() => [])
    .then((entries) => entries.filter((e) => e.isFile() && !/\.(wasm|data)$/.test(e.name)).map((e) => '/assets/' + encodeURIComponent(e.name)).sort()));

  const apiLimited = (ip) => {
    const t = now();
    if (hits.size > 1000) for (const [k, h] of hits) if (h.reset <= t) hits.delete(k);
    let h = hits.get(ip);
    if (!h || h.reset <= t) {
      if (!h && hits.size >= 5000) return true;
      h = { n: 0, reset: t + 60000 };
      hits.set(ip, h);
    }
    return ++h.n > apiPerMinute;
  };

  async function load(urlPath) {
    let decoded;
    try { decoded = decodeURIComponent(urlPath); } catch { return 'bad'; }
    const rel = normalize(decoded).replace(/^([/\\]|\.\.[/\\])+/, '');
    const file = join(root, rel || 'index.html');
    if (!file.startsWith(root + sep)) return null;
    try {
      return { file, body: await readFile(file) };
    } catch {
      return null;
    }
  }

  return async function handler(req, res) {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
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
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : 'ok');
      return;
    }
    if (path.startsWith('/api/')) {
      // other sites must not spend this server's speech and AI quota from a visitor's browser;
      // tools without Fetch Metadata (curl, tests) still work, so this is not authentication
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin' && site !== 'none') {
        req.resume();
        sendJson(res, 403, { error: 'cross-origin' });
        return;
      }
      const forwarded = trustedForwardedIp(req);
      if (apiLimited(forwarded ?? req.socket?.remoteAddress ?? '?')) {
        req.resume();
        sendJson(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
        return;
      }
      // the route limiters share the verified client address and keep their own route budgets
      if (forwarded) req.headers['x-forwarded-for'] = forwarded;
      else delete req.headers['x-forwarded-for'];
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
      if (await phone(req, res, path)) return;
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
    if (path === '/sw.js') {
      const assets = JSON.stringify(await listAssets());
      hit.body = Buffer.from(hit.body.toString('utf8').replace('const BUILD_ASSETS = [];', 'const BUILD_ASSETS = ' + assets + ';'));
    }
    const ext = extname(hit.file);
    const hashed = hit.file.startsWith(assetsRoot + sep);
    let payload = hit.body;
    const headers = {
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (COMPRESSIBLE.has(ext)) headers['Vary'] = 'Accept-Encoding';
    if (acceptsGzip(req) && COMPRESSIBLE.has(ext) && hit.body.length >= 256) {
      let gz = gzCache.get(hit.file);
      if (!gz || gz.rawLen !== hit.body.length) {
        if (gzCache.size > 128) gzCache.clear();
        gz = { rawLen: hit.body.length, buf: gzipSync(hit.body) };
        gzCache.set(hit.file, gz);
      }
      if (gz.buf.length < hit.body.length) {
        payload = gz.buf;
        headers['Content-Encoding'] = 'gzip';
      }
    }
    // audio elements (Safari in particular) ask for byte ranges; only plain, uncompressed bodies are sliced
    if (!headers['Content-Encoding']) {
      headers['Accept-Ranges'] = 'bytes';
      const range = req.method === 'GET' && req.headers.range && !req.headers['if-range'] ? byteRange(req.headers.range, payload.length) : { kind: 'full' };
      if (range.kind === 'unsatisfiable') {
        res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + payload.length, 'Content-Length': '0' });
        res.end();
        return;
      }
      if (range.kind === 'partial') {
        res.writeHead(206, { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${payload.length}`, 'Content-Length': String(range.end - range.start + 1) });
        res.end(payload.subarray(range.start, range.end + 1));
        return;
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
  const requested = process.env.PORT;
  const port = requested === '0' ? 0 : Number(requested) || 8080;
  // spoken read-backs are kept under data/ (gitignored) so repeated prompts do not call the voice service again
  const apiOpts = { checkKeys: true, ttsCacheMax: 300, ttsCacheDir: process.env.TTS_CACHE_DIR || fileURLToPath(new URL('./data/tts-cache', import.meta.url)) };
  // STATIC_ROOT serves another build folder (used to test a build without touching dist/)
  const server = makeServer({ root: process.env.STATIC_ROOT || undefined, apiOpts });
  server.listen(port, '0.0.0.0', () => console.log(`Sangha Bol is running on port ${server.address().port}`));
}
