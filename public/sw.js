// The production build stamps this marker from the shell and asset manifest.
// Shared byte range logic is installed as a module dependency.
import { byteRange } from './byte-range.mjs';
const VERSION = 'build';
const PREFIX = 'sangha-bol-v';
const CACHE = PREFIX + VERSION;
const SHELL = ['/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];

// Cache exactly the HTML whose hashed asset URLs we discover, avoiding a deploy race.
async function precache() {
  const c = await caches.open(CACHE);
  const page = await fetch('/', { cache: 'no-store' });
  if (!page.ok) throw new Error('App shell unavailable');
  const html = await page.clone().text();
  const entryFiles = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  // The build manifest includes lazy Reports, About and Speech Test chunks.
  // Require the manifest for a complete production offline install.
  const manifestRes = await fetch('/asset-manifest.json', { cache: 'no-store' });
  if (!manifestRes.ok) throw new Error('Offline asset manifest unavailable');
  const manifest = await manifestRes.json();
  const files = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('Invalid offline manifest');
  for (const item of Object.values(manifest)) {
    if (!item || typeof item !== 'object') throw new Error('Invalid offline manifest entry');
    for (const path of [item.file, ...(item.css || []), ...(item.assets || [])]) {
      if (typeof path !== 'string' || !/^assets\/[\w./-]+$/.test(path) || path.split('/').some(p => p === '..' || p === '.')) throw new Error('Invalid offline asset path');
      files.push('/' + path);
    }
  }
  // A deployment between the two requests must not install a mixed shell.
  if (!entryFiles.length || entryFiles.some((f) => !files.includes(f))) throw new Error('Offline shell and manifest disagree');
  await c.addAll([...new Set([...SHELL, ...files])]);
  await c.put('/', page);
  // Voice clips are optional and never prevent offline text/keypad use.
  try {
    const res = await fetch('/voice/manifest.json');
    if (!res.ok) return;
    const m = await res.clone().json();
    await c.put('/voice/manifest.json', res);
    const clips = Object.entries(m).filter(([lang, map]) => ['te','hi','en'].includes(lang) && map && typeof map === 'object')
      .flatMap(([lang, map]) => Object.values(map).filter(f => typeof f === 'string' && /^[\w-]+\.mp3$/.test(f)).map(f => `/voice/${lang}/${f}`));
    await Promise.all(clips.map((f) => c.add(f).catch(() => {})));
  } catch { /* no clips */ }
}

self.addEventListener('install', (e) => e.waitUntil(precache().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => {
    // Keep one previous complete build for tabs that still reference its lazy chunks.
    const old = ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE);
    return Promise.all(old.map(async (name) => ({ name, complete: !!(await (await caches.open(name)).match('/')) }))).then((rows) => {
      const keep = rows.filter((r) => r.complete).at(-1)?.name;
      return Promise.all(rows.filter((r) => r.name !== keep).map((r) => caches.delete(r.name)));
    });
  }).then(() => self.clients.claim())
));

// Audio elements often request a byte range. A full cached clip can answer that
// request offline without ever caching a partial response.
async function audioRange(req, key) {
  const c = await caches.open(CACHE).catch(() => null);
  const hit = await c?.match(key).catch(() => undefined);
  if (!hit) return fetch(req);
  // No validator is available for If-Range: return the complete cached clip.
  if (req.headers.has('If-Range')) return hit;
  const data = await hit.arrayBuffer();
  const size = data.byteLength;
  const range = byteRange(req.headers.get('Range'), size);
  if (range.kind === 'full' || range.kind === 'ignore') return hit;
  if (range.kind === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  }
  const {start,end} = range;
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

async function respond(request, url) {
  const key = url.pathname;
  const c = await caches.open(CACHE).catch(() => null);
  const cached = async () => {
    try { return await c?.match(key) || (request.mode === 'navigate' ? await c?.match('/') : undefined); }
    catch { return undefined; }
  };
  // Vite assets are content-addressed; never pay for another download when cached.
  if (key.startsWith('/assets/') && request.mode !== 'navigate') {
    const hit = await cached();
    if (hit) return hit;
    // A previous tab may still request an immutable asset from the old build.
    try {
      for (const name of (await caches.keys()).filter((n) => n.startsWith(PREFIX) && n !== CACHE)) {
        const old = await (await caches.open(name)).match(key);
        if (old) return old;
      }
    } catch { /* storage unavailable */ }
  }
  try {
    const res = await fetch(request);
    if (res.status >= 500 && request.mode === 'navigate') {
      const hit = await cached();
      if (hit) return hit;
    }
    // Partial responses cannot be stored in CacheStorage. Await writes so the
    // worker cannot be terminated before the offline copy has been saved.
    if (res.status === 200 && c && !res.redirected && !/\b(?:private|no-store)\b/i.test(res.headers.get('Cache-Control') || '')) {
      try {
        // Navigation may already be from a new deployment. Only install() can
        // replace a complete offline shell; never pair fresh HTML with old chunks.
        if (request.mode !== 'navigate' && !url.search) await c.put(key, res.clone());
      } catch { /* quota or unavailable storage: keep serving online */ }
    }
    return res;
  } catch {
    return await cached() || Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('Authorization')) return;
  const url = new URL(req.url);
  // Financial books, speech APIs and health probes must never be served from the offline cache.
  if (url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname === '/healthz' || url.pathname === '/readyz') return;
  if (req.mode !== 'navigate' && !SHELL.includes(url.pathname) && !url.pathname.startsWith('/assets/') && !/^\/voice\/(?:manifest\.json|(?:te|hi|en)\/[\w-]+\.mp3)$/.test(url.pathname)) return;
  // Query-bearing resources may have different semantics; never satisfy them
  // from a pathname-only cache. Navigation query parameters remain supported.
  if (req.mode !== 'navigate' && url.search) return;
  if (req.headers.has('Range')) {
    if (/^\/voice\/(?:te|hi|en)\/[\w-]+\.mp3$/.test(url.pathname)) e.respondWith(audioRange(req, url.pathname));
    return;
  }
  e.respondWith(respond(req, url));
});
