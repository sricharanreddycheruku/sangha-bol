import { checkMeetingEvents } from '../meeting-rules.mjs';
import { goodEntry, goodGroup, goodValues } from './validate';
import type { Entry, Group } from './ledger';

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
  const ids = new Set<string>();
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.seq !== i || ids.has(e.id) || e.prevHash !== prev) return { ok: false, brokenAt: i };
    const { hash, ...rest } = e;
    if ((await hashEntry(rest)) !== hash) return { ok: false, brokenAt: i };
    ids.add(e.id);
    prev = hash;
  }
  return { ok: true, brokenAt: -1 };
}

/**
 * Fingerprint of the group setup (names, opening balances, rate, fines). The display language is left out
 * because it can be changed any time. Each meeting-start entry carries it, so the chain covers the setup.
 */
export function groupDigest(g: Group): Promise<string> {
  const { lang: _lang, ...setup } = g;
  return sha256(canonical(setup));
}

export interface BooksCheck {
  ok: boolean;
  /** entry number where the chain breaks, -1 when it holds */
  brokenAt: number;
  /** a meeting-start entry holds a different setup fingerprint than the saved group */
  groupChanged: boolean;
  /** at least one meeting started on a version that fingerprints the setup; older books are not covered */
  groupCovered: boolean;
}

/** Chain check plus the group-setup check. ok is false when either fails. */
export async function verifyBooks(group: Group, log: Entry[]): Promise<BooksCheck> {
  if (!goodGroup(group) || !log.every(goodEntry)) return { ok: false, brokenAt: -1, groupChanged: false, groupCovered: false };
  const chain = await verifyChain(log);
  const starts = log.filter((e) => e.type === 'start' && typeof e.values.groupHash === 'string');
  const digest = await groupDigest(group);
  const groupChanged = starts.some((e) => e.values.groupHash !== digest);
  const ids = new Set(group.members.map((m) => m.id));
  const coherent = log.every((e) => goodValues(e, ids)) && checkMeetingEvents(log).ok;
  return { ok: chain.ok && !groupChanged && coherent, brokenAt: chain.brokenAt, groupChanged, groupCovered: starts.length > 0 };
}

/** What to tell the user about the books: broken, intact with the opening balances not covered (older books), or intact. */
export type BooksState = 'intact' | 'intact_opening_not_covered' | 'broken';
export function booksState(c: BooksCheck): BooksState {
  if (!c.ok) return 'broken';
  return c.groupCovered ? 'intact' : 'intact_opening_not_covered';
}
