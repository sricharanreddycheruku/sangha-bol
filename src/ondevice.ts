// Chrome's own speech recognition that runs on the phone (Chrome 139 and later): once its language pack is on the
// phone, the mic works with no internet. Other browsers lack the calls and report 'unavailable'.
import type { Lang } from './ledger';
import { LOCALE } from './lang';

export type LocalState = 'available' | 'downloadable' | 'downloading' | 'unavailable';

const rec = () => (typeof window === 'undefined' ? null : (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
const locale = (l: Lang) => (l === 'od' ? 'or-IN' : LOCALE[l]);

const state = new Map<Lang, LocalState>();
const subs = new Set<() => void>();
const set = (l: Lang, s: LocalState) => { if (state.get(l) === s) return; state.set(l, s); subs.forEach((f) => f()); };

export function onLocalChange(cb: () => void): () => void { subs.add(cb); return () => { subs.delete(cb); }; }

/** True when this browser has the on-phone calls at all. */
export const localApi = () => { const C = rec(); return !!C && typeof C.available === 'function'; };

/** Last known state for this language; 'unavailable' until checked. */
export const localState = (l: Lang): LocalState => state.get(l) ?? 'unavailable';

/** The phone can turn speech into text in this language with no internet. */
export const localReady = (l: Lang) => localState(l) === 'available';

/** Asks Chrome whether its on-phone recogniser has this language. Never throws. */
export async function checkLocal(l: Lang): Promise<LocalState> {
  const C = rec();
  if (!localApi()) { set(l, 'unavailable'); return 'unavailable'; }
  try {
    const s = await C.available({ langs: [locale(l)], processLocally: true });
    const v: LocalState = s === 'available' || s === 'downloadable' || s === 'downloading' ? s : 'unavailable';
    set(l, v); return v;
  } catch { set(l, 'unavailable'); return 'unavailable'; }
}

/** Downloads Chrome's on-phone pack for this language (needs internet once). True when it is ready. */
export async function installLocal(l: Lang): Promise<boolean> {
  const C = rec();
  if (!localApi() || typeof C.install !== 'function') return false;
  set(l, 'downloading');
  try {
    const ok = await C.install({ langs: [locale(l)], processLocally: true });
    if (ok) { set(l, 'available'); return true; }
  } catch { /* refused or failed */ }
  await checkLocal(l);
  return localReady(l);
}

/** Puts a recogniser into on-phone mode; false when this browser cannot. */
export function useLocal(r: any): boolean {
  if (!('processLocally' in r)) return false;
  try { r.processLocally = true; return true; } catch { return false; }
}
