// Bump VERSION when this file or the app shell changes; old caches are deleted on activate.
const VERSION = '8';
const PREFIX = 'sangha-bol-v';
const CACHE = PREFIX + VERSION;
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];

// keep the page, its script/style assets, and lazy screen chunks so the first visit works offline
async function precache() {
  const c = await caches.open(CACHE);
  await c.addAll(SHELL);
  const rootRes = await c.match('/');
  const html = rootRes ? await rootRes.text() : await (await fetch('/')).text();
  const files = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];
  const extras = new Set();
  await Promise.all(files.map(async (f) => {
    await c.add(f);
    if (!f.endsWith('.js')) return;
    const res = await c.match(f);
    if (!res) return;
    const code = await res.text();
    for (const m of code.matchAll(/['"](?:\.\/|\/?assets\/)([A-Za-z0-9_.-]+\.(?:js|css))['"]/g)) {
      extras.add('/assets/' + m[1]);
    }
  }));
  await Promise.all([...extras].filter((f) => !files.includes(f)).map((f) => c.add(f)));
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
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;
  const key = url.pathname;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key).then((hit) => hit || (e.request.mode === 'navigate' ? caches.match('/') : Response.error())))
  );
});
