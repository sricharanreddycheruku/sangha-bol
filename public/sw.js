// server.mjs fills in the build's hashed files, including the lazily loaded screens.
const BUILD_ASSETS = [];
const VERSION = '9';
const PREFIX = 'sangha-bol-v';
const buildId = BUILD_ASSETS.join('|').split('').reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) | 0, 0);
const CACHE = PREFIX + VERSION + '-' + buildId.toString(36);
const SHELL = ['/manifest.webmanifest', '/ear-worklet.js', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable.png'];

// keep the page, its script/style assets, and lazy screen chunks so the first visit works offline
async function precache() {
  const c = await caches.open(CACHE);
  const cachePage = async () => {
    const res = await fetch('/', { cache: 'reload' });
    if (!res.ok) throw new Error('App shell unavailable');
    if (!BUILD_ASSETS.length) {
      const html = await res.clone().text();
      const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
      await c.addAll([...new Set(files)]);
    }
    await c.put('/', res);
  };
  await Promise.all([cachePage(), c.addAll([...SHELL, ...BUILD_ASSETS])]);
}

// Recorded prompts are optional. The books and keypad are ready before they finish.
async function precacheVoice() {
  try {
    const c = await caches.open(CACHE);
    const res = await fetch('/voice/manifest.json');
    if (!res.ok) return;
    const m = await res.clone().json();
    await c.put('/voice/manifest.json', res);
    const clips = Object.entries(m).flatMap(([lang, map]) => Object.values(map).map((f) => `/voice/${lang}/${f}`));
    await Promise.all(clips.map((f) => c.add(f).catch(() => {})));
  } catch { /* no clips */ }
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)));
  await self.clients.claim();
  await precacheVoice();
})()));
// Audio elements often ask for a byte range. A full cached clip answers it offline as a 206,
// and no partial response is ever cached.
async function audioRange(req, key) {
  const c = await caches.open(CACHE).catch(() => null);
  const hit = await c?.match(key).catch(() => undefined);
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
  if (!hit) return fetch(req);
  if (!m || (!m[1] && !m[2]) || req.headers.has('If-Range')) return hit;
  const data = await hit.arrayBuffer();
  const size = data.byteLength;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  }
  return new Response(data.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg',
    'Content-Range': `bytes ${start}-${end}/${size}`,
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
  } });
}

// network first so a new deploy shows up; the cache answers when there is no signal.
// Pages are kept by path only, so ?screen=... and other query variants do not pile up as separate copies.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || e.request.headers.has('Authorization')) return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;
  const key = url.pathname;
  // the speech runtime is stored with the offline voice pack, never in the app cache
  if (key.endsWith('.wasm')) return;
  if (e.request.headers.has('Range') && /^\/voice\/[a-z]{2}\/[\w-]+\.mp3$/.test(key)) { e.respondWith(audioRange(e.request, key)); return; }
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE).catch(() => null); // storage can be unavailable; still serve online
      const cached = async () => {
        try { return (await cache?.match(key)) || (e.request.mode === 'navigate' ? await cache?.match('/') : undefined); } catch { return undefined; }
      };
      if (key.startsWith('/assets/')) {
        const hit = await cached();
        if (hit) return hit;
      }
      try {
        const res = await fetch(e.request);
        // a server error on a page load falls back to the last good copy
        if (res.status >= 500 && e.request.mode === 'navigate') {
          const hit = await cached();
          if (hit) return hit;
        }
        // only full responses are stored: a 206 cannot go into CacheStorage
        if (res.status === 200 && cache) await cache.put(key, res.clone()).catch(() => {});
        return res;
      } catch {
        return (await cached()) || Response.error();
      }
    })()
  );
});
