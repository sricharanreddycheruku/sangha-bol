import { isIP } from 'node:net';

export function clientAddress(req, trustProxy = false) {
  if (trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim();
    if (forwarded && isIP(forwarded)) return forwarded;
  }
  return req.socket.remoteAddress ?? '?';
}

/** Browser cross-origin requests must not consume paid API quota. CLI clients
 * without Origin/Fetch Metadata remain supported; this is not authentication. */
export function sameOriginRequest(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  if (req.headers.origin === undefined) return true;
  try {
    const origin = new URL(req.headers.origin);
    return ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host;
  } catch { return false; }
}

/** Bound total usage and address-map memory even when a client rotates IPs. */
export function requestBudget({ perMinute, globalPerMinute, now = Date.now, maxKeys = 5000 }) {
  const hits = new Map();
  let reset = -Infinity, total = 0;
  return (key) => {
    const t = now();
    if (t >= reset) { hits.clear(); total = 0; reset = t + 60000; }
    if (total >= globalPerMinute) return false;
    if (!hits.has(key) && hits.size >= maxKeys) return false;
    const n = hits.get(key) ?? 0;
    if (n >= perMinute) return false;
    hits.set(key, n + 1); total++;
    return true;
  };
}
export function positiveLimit(value, fallback) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}
