// server.mjs fills in the build's hashed files, including the lazily loaded screens.
const BUILD_ASSETS = [];
const VERSION = '9';
const PREFIX = 'sangha-bol-v';
const buildId = BUILD_ASSETS.join('|').split('').reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) | 0, 0);
const CACHE = PREFIX + VERSION + '-' + buildId.toString(36);
const SHELL = ['/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable.png'];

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
// network first so a new deploy shows up; the cache answers when there is no signal.
// Pages are kept by path only, so ?screen=... and other query variants do not pile up as separate copies.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;
  const key = url.pathname;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (key.startsWith('/assets/')) {
        const cached = await cache.match(key);
        if (cached) return cached;
      }
      try {
        const res = await fetch(e.request);
        if (res.ok) await cache.put(key, res.clone()).catch(() => {});
        return res;
      } catch {
        return (await cache.match(key)) || (e.request.mode === 'navigate' && await cache.match('/')) || Response.error();
      }
    })()
  );
});
