import type { Entry } from './ledger';

export const GENESIS = '0'.repeat(64);

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

export function hashEntry(e: Omit<Entry, 'hash'>): Promise<string> {
  const { prevHash, ...body } = e;
  return sha256(prevHash + canonical(body));
}

export async function seal(log: Entry[], body: Omit<Entry, 'hash' | 'prevHash' | 'seq'>): Promise<Entry> {
  const prevHash = log.length ? log[log.length - 1].hash : GENESIS;
  const e = { ...body, seq: log.length, prevHash };
  return { ...e, hash: await hashEntry(e) };
}

export async function verifyChain(log: Entry[]): Promise<{ ok: boolean; brokenAt: number }> {
  let prev = GENESIS;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.prevHash !== prev) return { ok: false, brokenAt: i };
    const { hash, ...rest } = e;
    if ((await hashEntry(rest)) !== hash) return { ok: false, brokenAt: i };
    prev = hash;
  }
  return { ok: true, brokenAt: -1 };
}
