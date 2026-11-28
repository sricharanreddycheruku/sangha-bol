// Bump VERSION when this file or the app shell changes; old caches are deleted on activate.
const VERSION = '10';
const PREFIX = 'sangha-bol-v';
const CACHE = PREFIX + VERSION;
const SHELL = ['/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];

// Cache exactly the HTML whose hashed asset URLs we discover, avoiding a deploy race.
async function precache() {
  const c = await caches.open(CACHE);
  const page = await fetch('/', { cache: 'no-store' });
  if (!page.ok) throw new Error('App shell unavailable');
  const html = await page.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  // The build manifest includes lazy Reports, About and Speech Test chunks.
  // Require the manifest for a complete production offline install.
  const manifestRes = await fetch('/asset-manifest.json', { cache: 'no-store' });
  if (!manifestRes.ok) throw new Error('Offline asset manifest unavailable');
  const manifest = await manifestRes.json();
  for (const item of Object.values(manifest)) {
    for (const path of [item.file, ...(item.css || []), ...(item.assets || [])]) {
      if (typeof path === 'string' && path.startsWith('assets/')) files.push('/' + path);
    }
  }
  await c.addAll([...new Set([...SHELL, ...files])]);
  await c.put('/', page);
  // Voice clips are optional and never prevent offline text/keypad use.
  try {
    const res = await fetch('/voice/manifest.json');
    if (!res.ok) return;
    const m = await res.clone().json();
    await c.put('/voice/manifest.json', res);
    const clips = Object.entries(m).flatMap(([lang, map]) => Object.values(map).map((f) => `/voice/${lang}/${f}`));
    await Promise.all(clips.map((f) => c.add(f).catch(() => {})));
  } catch { /* no clips */ }
}

self.addEventListener('install', (e) => e.waitUntil(precache().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));

// Audio elements often request a byte range. A full cached clip can answer that
// request offline without ever caching a partial response.
async function audioRange(req, key) {
  const c = await caches.open(CACHE).catch(() => null);
  const hit = await c?.match(key).catch(() => undefined);
  const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') || '');
  if (!hit || !match || (!match[1] && !match[2])) return fetch(req);
  const data = await hit.arrayBuffer();
  const size = data.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  }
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
  }
  try {
    const res = await fetch(request);
    if (res.status >= 500 && request.mode === 'navigate') {
      const hit = await cached();
      if (hit) return hit;
    }
    // Partial responses cannot be stored in CacheStorage. Await writes so the
    // worker cannot be terminated before the offline copy has been saved.
    if (res.status === 200 && c) {
      try { await c.put(key, res.clone()); } catch { /* quota or unavailable storage: keep serving online */ }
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
  if (url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;
  if (req.headers.has('Range')) {
    if (url.pathname.startsWith('/voice/') && url.pathname.endsWith('.mp3')) e.respondWith(audioRange(req, url.pathname));
    return;
  }
  e.respondWith(respond(req, url));
});
