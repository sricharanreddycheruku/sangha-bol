// Optional browser-native local speech; no network recognizer fallback in local mode.
export const LOCAL_KEY = 'sangha-local-voice-v1';
const locales = {te:'te-IN',hi:'hi-IN',en:'en-IN'};
export function createLocalPreference(storage, events) {
  let preference = false, sessionOverride = false;
  const listeners = new Set();
  const apply = next => {
    if (next === preference) return;
    preference = next;
    for (const listener of listeners) listener(next);
  };
  const refresh = () => {
    if (sessionOverride) return;
    try { apply(storage()?.getItem(LOCAL_KEY) === 'yes'); } catch { /* preserve last choice */ }
  };
  refresh();
  events?.addEventListener?.('storage', e => {
    if (e.key === LOCAL_KEY || e.key === null) refresh();
  });
  return {
    get: () => preference,
    set(next) {
      try {
        const store = storage();
        if (!store) throw Error('Storage unavailable');
        store.setItem(LOCAL_KEY, next ? 'yes' : 'no');
        sessionOverride = false;
      } catch { sessionOverride = true; }
      apply(!!next);
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  };
}
const pref = createLocalPreference(() => globalThis.localStorage, globalThis);
export const localOnly = pref.get;
export const setLocalOnly = pref.set;
export const onLocalOnly = pref.subscribe;
export function localRecognizer(w) {
  return [w?.SpeechRecognition,w?.webkitSpeechRecognition].find(c => typeof c === 'function' && typeof c.available === 'function');
}
export async function localAvailability(C, lang) {
  if (!C || typeof C.available !== 'function' || !locales[lang]) return 'unavailable';
  try {
    const state = await C.available({langs:[locales[lang]],processLocally:true});
    return ['available','downloadable','downloading','unavailable'].includes(state) ? state : 'unavailable';
  } catch { return 'unavailable'; }
}
export async function installLocal(C,lang) {
  if (!C || typeof C.install !== 'function' || !locales[lang]) return false;
  try { return (await C.install({langs:[locales[lang]],processLocally:true})) === true && await localAvailability(C,lang) === 'available'; }
  catch { return false; }
}
export function requireLocal(rec) {
  try { if (!rec || !('processLocally' in rec)) return false; rec.processLocally=true; return rec.processLocally === true; } catch { return false; }
}
export function localOutput(voices,lang) {
  return voices.find(v=>v.localService===true && typeof v.lang==='string' && v.lang.replace('_','-').split('-')[0].toLowerCase()===lang);
}
