// Bump VERSION when this file or the app shell changes; old caches are deleted on activate.
const VERSION = '7';
const PREFIX = 'sangha-bol-v';
const CACHE = PREFIX + VERSION;
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];

// keep the page and its script and style files, so the first visit also works offline
async function precache() {
  const c = await caches.open(CACHE);
  await c.addAll(SHELL);
  const html = await (await fetch('/')).text();
  const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  // a failed file fails the install, so the old worker stays and the next visit tries again
  await Promise.all(files.map((f) => c.add(f)));
  // recorded voice clips are optional: a missing manifest or clip never fails the install
  try {
    const res = await fetch('/voice/manifest.json');
    if (!res.ok) return;
    const m = await res.clone().json();
    await c.put('/voice/manifest.json', res);
    const clips = Object.entries(m).flatMap(([lang, map]) => Object.values(map).map((f) => `/voice/${lang}/${f}`));
    await Promise.all(clips.map((f) => c.add(f).catch(() => {})));
  } catch { /* no clips */ }
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache());
  self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
// network first so a new deploy shows up; the cache answers when there is no signal.
// Pages are kept by path only, so ?screen=... and other query variants do not pile up as separate copies.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const key = url.pathname;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key).then((hit) => hit || (e.request.mode === 'navigate' ? caches.match('/') : Response.error())))
  );
});
