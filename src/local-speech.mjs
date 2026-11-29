// Optional browser-native local speech; no network recognizer fallback in local mode.
export const LOCAL_KEY = 'sangha-local-voice-v1';
const locales = {te:'te-IN',hi:'hi-IN',en:'en-IN'};
let preference = false;
export function localOnly() {
  try { const value = globalThis.localStorage?.getItem(LOCAL_KEY); if (value !== undefined && value !== null) preference = value === 'yes'; } catch { /* retain last preference */ }
  return preference;
}
export function setLocalOnly(value) {
  preference = !!value;
  try { globalThis.localStorage?.setItem(LOCAL_KEY, preference ? 'yes' : 'no'); } catch { /* session setting still applies */ }
}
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
