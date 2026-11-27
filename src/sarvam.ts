import type { Lang } from './ledger';
import { chooseAlternative, matchName, parseUtterance, type Field } from './parser';

// Optional Sarvam voice through our own server (/api/*). Everything here fails soft: any error means
// the caller uses the browser voice or recogniser instead.

export const LOCALE: Record<Lang, string> = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };
export const AI_FIELDS = ['savings', 'instalment', 'interest', 'fine'] as const;
export type AiField = typeof AI_FIELDS[number];
const MAX_AMOUNT = 200000;
const COOL_MS = 60000;

let caps: { sarvam: boolean; voices: string[] } | null = null;
let capsWait: Promise<void> | null = null;
const capsListeners = new Set<() => void>();
const down: Record<'tts' | 'stt' | 'parse', number> = { tts: 0, stt: 0, parse: 0 };

async function fetchJson(url: string, init: RequestInit, ms: number): Promise<any> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ac.signal });
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

/** Asks the server once whether it has a Sarvam key. */
export function loadCaps(): Promise<void> {
  if (capsWait) return capsWait;
  capsWait = (async () => {
    try {
      const j = await fetchJson('/api/caps', {}, 3000);
      caps = { sarvam: j?.sarvam === true, voices: Array.isArray(j?.voices) ? j.voices.filter((v: unknown) => typeof v === 'string') : [] };
    } catch { caps = { sarvam: false, voices: [] }; }
    capsListeners.forEach((f) => f());
  })();
  return capsWait;
}
export const capsKnown = () => caps !== null;
export const sarvamVoices = () => caps?.voices ?? [];
/** Call back once the server has answered; returns the way to stop listening. */
export function onCaps(cb: () => void): () => void { capsListeners.add(cb); return () => { capsListeners.delete(cb); }; }

/** True when the server has a key and this part has not failed in the last minute. */
export function sarvamUp(part: keyof typeof down): boolean {
  return !!caps?.sarvam && Date.now() - down[part] > COOL_MS;
}
export function markDown(part: keyof typeof down) { down[part] = Date.now(); }

/** For tests: forget what the server said. */
export function resetSarvam(c: typeof caps = null) {
  caps = c; capsWait = c ? Promise.resolve() : null; down.tts = down.stt = down.parse = 0; ttsCache.clear(); clips = null;
}

// ---- read-back audio ----

const ttsCache = new Map<string, Blob>();
const TTS_CACHE_MAX = 80;

/** Sarvam speech for one text, kept in memory so repeated prompts start at once. */
export async function fetchTts(text: string, lang: Lang, voice: string, ms = 6000): Promise<Blob> {
  const k = `${lang}|${voice}|${text}`;
  const hit = ttsCache.get(k);
  if (hit) return hit;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch('/api/tts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal,
      body: JSON.stringify({ text, lang, voice }),
    });
    if (!r.ok) throw new Error('http ' + r.status);
    const b = await r.blob();
    if (!b.size) throw new Error('empty');
    if (ttsCache.size >= TTS_CACHE_MAX) ttsCache.delete(ttsCache.keys().next().value!);
    ttsCache.set(k, b);
    return b;
  } finally { clearTimeout(t); }
}

// Pre-recorded clips of the fixed prompts (scripts/voice-clips.mjs), used when the server has no key.
let clips: Record<string, Record<string, string>> | null = null;
let clipsWait: Promise<void> | null = null;
export function loadClips(): Promise<void> {
  if (clipsWait) return clipsWait;
  clipsWait = fetchJson('/voice/manifest.json', {}, 3000)
    .then((j) => { clips = j && typeof j === 'object' ? j : {}; })
    .catch(() => { clips = {}; })
    .then(() => capsListeners.forEach((f) => f()));
  return clipsWait;
}
export function setClips(m: Record<string, Record<string, string>> | null) { clips = m; clipsWait = Promise.resolve(); }
export const hasClips = (lang: Lang) => !!clips?.[lang] && Object.keys(clips[lang]).length > 0;
/** URL of the recorded clip for exactly this text, if there is one. */
export function clipFor(text: string, lang: Lang): string | null {
  const f = clips?.[lang]?.[text.trim()];
  return typeof f === 'string' && /^[\w-]+\.mp3$/.test(f) ? `/voice/${lang}/${f}` : null;
}

// ---- voice choice (Settings) ----

export type VoiceChoice = string | null;
const choiceKey = (lang: Lang) => 'sangha-voice-' + lang;
export function getVoiceChoice(lang: Lang): VoiceChoice {
  try { return localStorage.getItem(choiceKey(lang)); } catch { return null; }
}
export function setVoiceChoice(lang: Lang, id: VoiceChoice) {
  try { if (id) localStorage.setItem(choiceKey(lang), id); else localStorage.removeItem(choiceKey(lang)); } catch { /* private window */ }
}

// ---- recognition ----

let keyterms: string[] = [];
/** Member names and other words the recogniser should expect; sent to Sarvam as key terms. */
export function setKeyterms(words: string[]) { keyterms = [...new Set(words.map((w) => w.trim()).filter((w) => w && w.length <= 64))].slice(0, 50); }

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Sends recorded speech to Sarvam in the app's language and returns the words heard. */
export async function transcribe(audio: Blob, lang: Lang, ms = 15000): Promise<string> {
  const body = JSON.stringify({ lang, mime: audio.type || 'audio/webm', audio: toBase64(await audio.arrayBuffer()), keyterms });
  const j = await fetchJson('/api/stt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, ms);
  return typeof j?.transcript === 'string' ? j.transcript.trim() : '';
}

// ---- wrong language from the browser recogniser ----

const SCRIPT: Partial<Record<Lang, RegExp>> = { te: /[ఀ-౿]/, hi: /[ऀ-ॿ]/ };
/**
 * True when Telugu or Hindi was chosen but every guess came back in Latin letters with no digits,
 * which is what a browser without that language does (it hears English words instead).
 */
export function wrongScript(alts: string[], lang: Lang): boolean {
  const re = SCRIPT[lang];
  if (!re || !alts.length) return false;
  return alts.every((a) => !re.test(a) && !/\d/.test(a) && /[a-z]/i.test(a));
}

// ---- AI backup for a sentence the rules cannot read ----

export interface AiResult { member: string | null; values: Partial<Record<AiField, number>> }

/** Same checks as the server: known fields only, whole rupees from 0 to 200000, names from the list. */
export function checkAi(obj: unknown, members: string[]): AiResult | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const o = obj as Record<string, unknown>;
  const out: AiResult = { member: null, values: {} };
  for (const [k, v] of Object.entries(o)) {
    if (k === 'values' && v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [f, n] of Object.entries(v as Record<string, unknown>)) {
        if (n === null || n === undefined) continue;
        if (!(AI_FIELDS as readonly string[]).includes(f)) return null;
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > MAX_AMOUNT) return null;
        out.values[f as AiField] = n;
      }
    } else if (k === 'member') {
      if (v === null) continue;
      if (typeof v !== 'string' || !members.includes(v)) return null;
      out.member = v;
    } else return null;
  }
  return out;
}

/** Every amount the words contain, as digits or as number words the rules can read. */
function amountsIn(text: string): Set<number> {
  const got = new Set<number>((text.match(/\d+/g) ?? []).map(Number));
  const p = parseUtterance(text);
  p.loose.forEach((n) => got.add(n));
  Object.values(p.fields).forEach((n) => got.add(n as number));
  return got;
}

/**
 * Keeps only what she really said: an amount stays when that number is in the words,
 * a name stays when the name matcher finds the same member in the words.
 */
export function guardAi(r: AiResult, heard: string, members: string[]): AiResult {
  const nums = amountsIn(heard);
  const values: AiResult['values'] = {};
  for (const [f, n] of Object.entries(r.values) as [AiField, number][]) if (nums.has(n)) values[f] = n;
  const m = r.member && matchName(heard, members).best === r.member ? r.member : null;
  return { member: m, values };
}

/** True when the rules found no amount for a field, no command and no correction in any guess. */
export function needsAi(alts: string[], members: string[]): boolean {
  if (!alts.length || !alts.some((a) => a.trim())) return false;
  const p = chooseAlternative(alts, {}).parsed;
  if (Object.keys(p.fields).length || p.cmds.length || p.corrections.length || p.doubt.length) return false;
  // a name on its own is a clear "go to her"; only call the model when there are numbers or no name
  return !!p.loose.length || !matchName(alts[0], members).best;
}

const FIELD_WORD: Record<AiField, string> = { savings: 'savings', instalment: 'instalment', interest: 'interest', fine: 'fine' };
/** A plain sentence the rule parser reads the same way, so the normal read-back and yes step follow. */
export function aiSentence(r: AiResult): string {
  const parts = AI_FIELDS.filter((f) => r.values[f] !== undefined).map((f) => `${FIELD_WORD[f]} ${r.values[f]}`);
  return [r.member ?? '', ...parts].filter(Boolean).join(' ');
}

/**
 * Asks the chat model to read a sentence the rules could not. Returns a sentence for the normal
 * parse path, or null. Nothing is saved here: the screen still reads it back and waits for yes.
 */
export async function aiRescue(alts: string[], lang: Lang, members: string[], ms = 7000): Promise<string | null> {
  if (!sarvamUp('parse') || !needsAi(alts, members)) return null;
  const heard = alts[0];
  try {
    const j = await fetchJson('/api/parse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: heard.slice(0, 400), lang, fields: AI_FIELDS, members }),
    }, ms);
    const r = checkAi(j, members);
    if (!r) return null;
    const kept = guardAi(r, alts.join(' '), members);
    if (!Object.keys(kept.values).length) return null;
    return aiSentence(kept);
  } catch {
    markDown('parse');
    return null;
  }
}

export const isAiField = (f: Field): f is AiField => (AI_FIELDS as readonly string[]).includes(f);

// ---- status line ----

export type VoicePath = 'sarvam' | 'clips' | 'browser';
export const VOICE_PATH_TEXT: Record<VoicePath, Record<Lang, string>> = {
  sarvam: { te: 'సర్వం వాయిస్', hi: 'सर्वम आवाज़', en: 'Sarvam voice' },
  // only the fixed prompts are recorded; read-backs still use the browser voice
  clips: { te: 'బ్రౌజర్ వాయిస్ + రికార్డ్ చేసిన మాటలు', hi: 'ब्राउज़र आवाज़ + रिकॉर्ड की गई बातें', en: 'Browser voice + recorded prompts' },
  browser: { te: 'బ్రౌజర్ వాయిస్', hi: 'ब्राउज़र आवाज़', en: 'Browser voice' },
};
export const VOICE_LABELS = {
  sarvam: { te: 'సర్వం (సహజ)', hi: 'सर्वम (प्राकृतिक)', en: 'Sarvam (natural)' },
  clips: { te: 'రికార్డ్ చేసిన క్లిప్స్', hi: 'रिकॉर्ड की गई क्लिप', en: 'Recorded clips' },
  auto: { te: 'ఆటోమేటిక్', hi: 'अपने आप', en: 'Automatic' },
};
