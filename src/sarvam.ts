import type { Lang } from './ledger';
import { LOCALE, withPacks } from './lang';
import { setWisprCaps } from './wispr';
import { chooseAlternative, hasCmd, hasUnsafeAmount, matchName, normalise, parseLoanRequest, parseUtterance, paymentMember, type Field } from './parser';

// Optional Sarvam voice through our own server (/api/*). Everything here fails soft: any error means
// the caller uses the browser voice or recogniser instead.

export { LOCALE };
export const AI_FIELDS = ['savings', 'instalment', 'interest', 'fine'] as const;
export type AiField = typeof AI_FIELDS[number];
const MAX_AMOUNT = 200000;
const COOL_MS = 60000;

let caps: { sarvam: boolean; voices: string[]; parse: boolean; stt?: 'sarvam' | 'gemini' | null; tts?: 'gemini'; ttsCache?: boolean; phone?: boolean } | null = null;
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
      setWisprCaps(j?.wispr === true);
      caps = { sarvam: j?.sarvam === true, voices: Array.isArray(j?.voices) ? j.voices.filter((v: unknown) => typeof v === 'string') : [], parse: j?.parse === undefined ? j?.sarvam === true : j?.parse === 'gemini' || j?.parse === 'sarvam', stt: j?.stt === 'sarvam' || j?.stt === 'gemini' ? j.stt : j?.stt !== 'off' && j?.sarvam === true ? 'sarvam' : null, ...(j?.tts === 'gemini' ? { tts: 'gemini' as const } : {}), ...(j?.ttsCache === true ? { ttsCache: true } : {}), ...(j?.phone === true ? { phone: true } : {}) };
    } catch { caps = { sarvam: false, voices: [], parse: false }; }
    capsListeners.forEach((f) => f());
  })();
  return capsWait;
}
export const capsKnown = () => caps !== null;
/** True when the server serves the phone line's review list. */
export const phoneLineOn = () => caps?.phone === true;
// which model read the last sentence the rules could not (shown in the timing strip)
let aiVia: 'sarvam' | 'gemini' | null = null;
export const lastAiVia = () => aiVia;
export function setAiVia(v: unknown) { aiVia = v === 'sarvam' || v === 'gemini' ? v : null; }
/** Which server engine hears the recorded take. */
export const sttVia = (): 'sarvam' | 'gemini' => (caps?.stt === 'gemini' ? 'gemini' : 'sarvam');
export const sarvamVoices = () => caps?.voices ?? [];
/** Call back once the server has answered; returns the way to stop listening. */
export function onCaps(cb: () => void): () => void { capsListeners.add(cb); return () => { capsListeners.delete(cb); }; }

// parts the server refused outright (no credit, bad key, service off): not tried again this session
const off = new Set<keyof typeof down>();
/** True when the server has a key for this part, has not refused it, and it has not failed in the last minute. */
export function sarvamUp(part: keyof typeof down): boolean {
  return !off.has(part) && !!(part === 'parse' ? caps?.parse : part === 'stt' ? caps?.stt ?? caps?.sarvam : caps?.sarvam || caps?.tts === 'gemini') && Date.now() - down[part] > COOL_MS;
}
/** A failed call: a refusal (401-403, 503 or "voice service off") turns Sarvam off for the session, anything else waits a minute. */
export function markDown(part: keyof typeof down, err?: unknown) {
  down[part] = Date.now();
  if (!/http 40[123]\b|http 503\b|voice service off/.test(String((err as Error)?.message ?? err ?? ''))) return;
  // Gemini still hears when Sarvam's voice is refused, so only a refused Sarvam-only listen turns listening off
  if (part === 'parse') off.add('parse'); else { if (part === 'tts' || caps?.tts !== 'gemini') off.add('tts'); if (part === 'stt' || caps?.stt !== 'gemini') off.add('stt'); }
  capsListeners.forEach((f) => f());
}

/**
 * While the server voice rests, a line the server has already spoken can still come from its cache.
 * A line it does not have is remembered, so it is asked for once.
 */
export function serverCached(text: string, lang: Lang): boolean {
  return !!caps?.ttsCache && !notCached.has(`${lang}|${text}`);
}

/** For tests: forget what the server said. */
export function resetSarvam(c: { sarvam: boolean; voices: string[]; parse?: boolean; stt?: 'sarvam' | 'gemini' | null; tts?: 'gemini'; ttsCache?: boolean } | null = null) {
  caps = c ? { ...c, parse: c.parse ?? c.sarvam } : null; capsWait = c ? Promise.resolve() : null; down.tts = down.stt = down.parse = 0; off.clear(); ttsCache.clear(); ttsPending.clear(); notCached.clear(); clips = null;
}

// ---- read-back audio ----

const ttsCache = new Map<string, Blob>();
const ttsPending = new Map<string, Promise<Blob>>();
const TTS_CACHE_MAX = 80;
const notCached = new Set<string>();

/** Server speech (Sarvam, or Gemini when Sarvam is off) for one text, kept in memory so repeated prompts start at once. */
export async function fetchTts(text: string, lang: Lang, voice: string, ms = 7000): Promise<Blob> {
  const k = `${lang}|${voice}|${text}`;
  const hit = ttsCache.get(k);
  if (hit) return hit;
  // a line already being fetched ahead of time is shared, not asked for twice
  const going = ttsPending.get(k);
  if (going) return going;
  const p = fetchTtsNow(k, text, lang, voice, ms, !sarvamUp('tts'));
  ttsPending.set(k, p);
  p.then(() => ttsPending.delete(k), () => ttsPending.delete(k));
  return p;
}

/** True when this line's server speech is already on the phone, so it plays at once. */
export const ttsReady = (text: string, lang: Lang, voice: string) => ttsCache.has(`${lang}|${voice}|${text}`);

async function fetchTtsNow(k: string, text: string, lang: Lang, voice: string, ms: number, cached: boolean): Promise<Blob> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch('/api/tts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal,
      body: JSON.stringify(cached ? { text, lang, voice, cached } : { text, lang, voice }),
    });
    if (cached && (!r.ok || r.status === 204)) { notCached.add(`${lang}|${text}`); throw new Error('not cached'); }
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
export async function transcribe(audio: Blob, lang: Lang, ms = 12000): Promise<string> {
  const body = JSON.stringify({ lang, mime: audio.type || 'audio/webm', audio: toBase64(await audio.arrayBuffer()), keyterms });
  const j = await fetchJson('/api/stt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, ms);
  return typeof j?.transcript === 'string' ? j.transcript.trim() : '';
}

// ---- wrong language from the browser recogniser ----

const SCRIPT: Partial<Record<Lang, RegExp>> = {
  te: /[ఀ-౿]/, hi: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, bn: /[ঀ-৿]/, gu: /[઀-૿]/, od: /[଀-୿]/, ta: /[஀-௿]/, kn: /[ಀ-೿]/, ml: /[ഀ-ൿ]/,
};
/**
 * True when an Indian language was chosen but every guess came back in Latin letters with no digits,
 * which is what a browser without that language does (it hears English words instead).
 */
export function wrongScript(alts: string[], lang: Lang): boolean {
  const re = SCRIPT[lang];
  if (!re || !alts.length) return false;
  return alts.every((a) => !re.test(a) && !/\d/.test(a) && /[a-z]/i.test(a));
}

// ---- AI backup for a sentence the rules cannot read ----

export const AI_INTENTS = ['yes', 'no', 'next', 'pause', 'balance'] as const;
export type AiIntent = typeof AI_INTENTS[number];
export const AI_PURPOSES = ['goats', 'buffalo', 'cow', 'education', 'medical', 'wedding', 'business', 'farming'] as const;
export type AiMode = 'turn' | 'rollcall' | 'loan';
/** What is on the screen when the sentence was heard, so the model can read a correction against it. */
export interface AiContext {
  mode: AiMode;
  /** amounts read back for a yes (turn) */
  shown?: Partial<Record<AiField, number>>;
  due?: Partial<Record<AiField, number>>;
  member?: string | null;
  stage?: 'confirm' | null;
}
export interface AiResult {
  member: string | null; values: Partial<Record<AiField, number>>;
  intent?: AiIntent; present?: string[]; absent?: string[]; amount?: number; months?: number; purpose?: string;
}

const wholeIn = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi;

/** Same checks as the server: known keys only, whole rupees from 0 to 200000, names from the list, intents from the list. */
export function checkAi(obj: unknown, members: string[], mode?: AiMode): AiResult | null {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const o = obj as Record<string, unknown>;
  const out: AiResult = { member: null, values: {} };
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined || k === 'via') continue;
    if (k === 'values' && typeof v === 'object' && !Array.isArray(v)) {
      for (const [f, n] of Object.entries(v as Record<string, unknown>)) {
        if (n === null || n === undefined) continue;
        if (mode && mode !== 'turn') return null;
        if (!(AI_FIELDS as readonly string[]).includes(f)) return null;
        if (!wholeIn(n, 0, MAX_AMOUNT)) return null;
        out.values[f as AiField] = n;
      }
    } else if (k === 'member') {
      if (typeof v !== 'string' || !members.includes(v)) return null;
      out.member = v;
    } else if (k === 'intent') {
      if (!(AI_INTENTS as readonly unknown[]).includes(v)) return null;
      out.intent = v as AiIntent;
    } else if (k === 'present' || k === 'absent') {
      if (mode && mode !== 'rollcall') return null;
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !members.includes(x))) return null;
      out[k] = [...new Set(v as string[])];
    } else if (k === 'amount' || k === 'months') {
      if (mode && mode !== 'loan') return null;
      if (!wholeIn(v, 1, k === 'amount' ? MAX_AMOUNT : 120)) return null;
      out[k] = v;
    } else if (k === 'purpose') {
      if (mode && mode !== 'loan') return null;
      if (!(AI_PURPOSES as readonly unknown[]).includes(v)) return null;
      out.purpose = v as string;
    } else return null;
  }
  if (out.present?.some((name) => out.absent?.includes(name))) return null;
  return out;
}

/** Every amount the words contain, as digits or as number words the rules can read. */
export function amountsIn(text: string): Set<number> {
  const got = new Set<number>((normalise(text).match(/\d+/g) ?? []).map(Number));
  const p = parseUtterance(text);
  p.loose.forEach((n) => got.add(n));
  Object.values(p.fields).forEach((n) => got.add(n as number));
  p.corrections.forEach((c) => { got.add(c.from); got.add(c.to); });
  const loan = parseLoanRequest(text);
  if (loan.amount !== null) got.add(loan.amount);
  if (loan.months !== undefined) got.add(loan.months);
  return got;
}

/** True when a word or two of the sentence sound like this member and no other. */
export function nameSaid(heard: string, name: string, members: string[]): boolean {
  const w = heard.split(/[\s,.!?]+/).filter(Boolean);
  return w.some((x, i) => matchName(x, members).best === name || (i + 1 < w.length && matchName(x + ' ' + w[i + 1], members).best === name));
}

/**
 * Keeps only what she really said: a labeled amount stays with its field,
 * a name stays when the name matcher finds the same member in the words. In the roll call
 * the name being called counts as said when the sentence names nobody ("vachindi").
 */
export function guardAi(r: AiResult, heard: string, members: string[], current?: string | null, mode?: AiMode): AiResult {
  if (mode === 'loan' && hasCmd(heard, 'refuse')) return { member: null, values: {} };
  const parsed = parseUtterance(heard);
  const finalAmounts = { ...parsed.fields };
  for (const c of parsed.corrections) if (c.field) finalAmounts[c.field] = c.to;
  const values: AiResult['values'] = {};
  const safeAmount = !hasUnsafeAmount(parsed);
  // "savings 100 is wrong, it is 150": with a correction word the other amount said may replace the one the rules took
  const fixes = saysWrong(heard);
  if (safeAmount) {
    const proposed = Object.entries(r.values) as [AiField, number][];
    const withoutLocalField = proposed.filter(([field]) => finalAmounts[field] === undefined);
    for (const [field, amount] of proposed) {
      const local = finalAmounts[field];
      if (local !== undefined) {
        if (amount === local || (fixes && parsed.loose.includes(amount))) values[field] = amount;
        continue;
      }
      const available = parsed.loose.filter((spoken) => spoken === amount).length;
      const assigned = withoutLocalField.filter(([, spoken]) => spoken === amount).length;
      if (available >= assigned) values[field] = amount;
    }
  }
  const named = paymentMember(heard, members, parsed);
  const m = r.member && named.best === r.member ? r.member : null;
  const out: AiResult = { member: m, values };
  if (r.intent && parsed.cmds.includes(r.intent)) out.intent = r.intent;
  if (r.present || r.absent) {
    const named = new Set(members.filter((n) => nameSaid(heard, n, members)));
    const keepName = (n: string) => named.has(n) || (n === current && !named.size);
    const present = parsed.cmds.includes('present'), absent = parsed.cmds.includes('absent');
    if (r.present) out.present = absent && !present ? [] : r.present.filter(keepName);
    if (r.absent) out.absent = present && !absent ? [] : r.absent.filter(keepName);
  }
  if (mode === 'loan' || r.amount !== undefined || r.months !== undefined || r.purpose) {
    const loan = parseLoanRequest(heard);
    if (safeAmount) {
      if (r.amount !== undefined && r.amount === loan.amount) out.amount = r.amount;
      if (r.months !== undefined && r.months === loan.months) out.months = r.months;
    }
    if (r.purpose && r.purpose === loan.purpose) out.purpose = r.purpose;
  }
  return out;
}

/** True when the rules found no amount for a field, no command and no correction in any guess. */
export function needsAi(alts: string[], members: string[]): boolean {
  if (!alts.length || !alts.some((a) => a.trim())) return false;
  const p = chooseAlternative(alts, {}).parsed;
  if (Object.keys(p.fields).length || p.cmds.length || p.corrections.length || p.doubt.length) return false;
  // a name on its own is a clear "go to her"; only call the model when there are numbers or no name
  return !!p.loose.length || !matchName(alts[0], members).best;
}

// "kaadu", "tappu", "not", "nahi", "change": a word that says something read back was wrong
const NEG = ['kaadu', 'kadu', 'kaadhu', 'kadhu', 'tappu', 'thappu', 'ledu', 'no', 'not', 'wrong', 'change', 'actually', 'nahi', 'nahin', 'nai', 'galat', 'badlo', 'marchu', 'maarchu',
  'కాదు', 'తప్పు', 'లేదు', 'మార్చు', 'नहीं', 'नही', 'गलत', 'ग़लत', 'बदलो'];
/**
 * At the read-back: the sentence has a correction word and an amount, but the rules made no
 * correction of it. Then the model is asked, since "500 kaadu" said in a new way is easy to misread.
 */
export function correctionMiss(text: string, corrections: number): boolean {
  if (corrections) return false;
  return saysWrong(text) && amountsIn(text).size > 0;
}

function saysWrong(text: string): boolean {
  const words = text.toLowerCase().split(/[\s,.!?]+/).filter(Boolean);
  return words.some((w) => NEG.some((n) => w === n || (n.length > 3 && w.startsWith(n))));
}

const FIELD_WORD: Record<AiField, string> = { savings: 'savings', instalment: 'instalment', interest: 'interest', fine: 'fine' };
/**
 * A plain sentence the rule parser reads the same way, so the normal read-back and yes step follow.
 * A "yes" from the model at a read-back is dropped: only the secretary's own yes saves.
 */
export function aiSentence(r: AiResult, mode: AiMode = 'turn', stage?: 'confirm' | null): string {
  const cmdOnly = r.intent && !(r.intent === 'yes' && stage === 'confirm') ? r.intent : '';
  if (mode === 'rollcall') {
    const ab = r.absent?.length ? r.absent.join(' ') + ' absent' : '';
    const pr = r.present?.length ? r.present.join(' ') + ' present' : '';
    return [ab, pr].filter(Boolean).join(', ') || cmdOnly;
  }
  if (mode === 'loan') {
    const line = [r.member ?? '', r.amount ? String(r.amount) : '', r.purpose ? 'for ' + r.purpose : '', r.months ? r.months + ' months' : ''].filter(Boolean).join(' ');
    return line || cmdOnly;
  }
  const parts = AI_FIELDS.filter((f) => r.values[f] !== undefined).map((f) => `${FIELD_WORD[f]} ${r.values[f]}`);
  const cmd = !parts.length ? cmdOnly : '';
  if (!parts.length && !cmd) return '';
  return [r.member ?? '', ...parts, cmd].filter(Boolean).join(' ');
}

/**
 * Asks the chat model to read a sentence the rules could not, with what is on the screen.
 * Returns a sentence for the normal parse path, or null. Nothing is saved here: the screen
 * still reads it back and waits for yes.
 */
export async function aiRescue(alts: string[], lang: Lang, members: string[], c: AiContext = { mode: 'turn' }, ms = 6000): Promise<string | null> {
  if (!sarvamUp('parse')) return null;
  const heard = alts[0] ?? '';
  if (!heard.trim()) return null;
  if (c.mode === 'loan') {
    if (alts.some((a) => hasCmd(a, 'refuse'))) return null;
    const named = new Set(alts.map((a) => paymentMember(a, members).best).filter(Boolean));
    if (named.size > 1) return null;
  }
  const reading = chooseAlternative(alts, {}, undefined, members);
  if (reading.ambiguous || (c.mode !== 'rollcall' && hasUnsafeAmount(reading.parsed))) return null;
  try {
    const j = await fetchJson('/api/parse', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Soft-Errors': '1' },
      body: JSON.stringify({ text: heard.slice(0, 400), lang, fields: AI_FIELDS, members, mode: c.mode, shown: c.shown, due: c.due, member: c.member, stage: c.stage }),
    }, Math.min(ms, 3500));
    if (j?.error) { if (j.error !== 'unreadable') markDown('parse', j.error); return null; }
    const r = checkAi(j, members, c.mode);
    if (!r) return null;
    const safe = guardAi(r, heard, members, c.member, c.mode);
    if (c.mode !== 'rollcall') {
      const named = paymentMember(heard, members);
      // the model often repeats the member on screen when the sentence names nobody: that is no disagreement
      const echoedCurrent = !!c.member && r.member === c.member && !named.best;
      if (named.ambiguous || (r.member !== safe.member && !echoedCurrent) || (named.best && !safe.member)) return null;
    }
    const s = aiSentence(safe, c.mode, c.stage);
    if (s) setAiVia(j?.via);
    return s || null;
  } catch (e) {
    markDown('parse', e);
    return null;
  }
}

/** Shown while the model reads the sentence, and the roll call check of what it understood. */
export const AI_TEXT = {
  thinking: withPacks({ te: 'అర్థం చేసుకుంటోంది…', hi: 'समझ रहा है…', en: 'Understanding…' }, (p) => p.ai.thinking),
  rollCheck: withPacks({ te: '{line}. సరేనా? అవును లేదా కాదు అనండి.', hi: '{line}. ठीक है? हाँ या नहीं बोलिए.', en: '{line}. Is that right? Say yes or no.' }, (p) => p.ai.rollCheck),
};

export const isAiField = (f: Field): f is AiField => (AI_FIELDS as readonly string[]).includes(f);

// ---- status line ----

export type VoicePath = 'sarvam' | 'clips' | 'browser';
export const VOICE_PATH_TEXT: Record<VoicePath, Record<Lang, string>> = {
  sarvam: withPacks({ te: 'సర్వం వాయిస్', hi: 'सर्वम आवाज़', en: 'Sarvam voice' }, (p) => p.voicePath.sarvam),
  // only the fixed prompts are recorded; read-backs still use the browser voice
  clips: withPacks({ te: 'బ్రౌజర్ వాయిస్ + రికార్డ్ చేసిన మాటలు', hi: 'ब्राउज़र आवाज़ + रिकॉर्ड की गई बातें', en: 'Browser voice + recorded prompts' }, (p) => p.voicePath.clips),
  browser: withPacks({ te: 'బ్రౌజర్ వాయిస్', hi: 'ब्राउज़र आवाज़', en: 'Browser voice' }, (p) => p.voicePath.browser),
};
export const VOICE_LABELS = {
  sarvam: withPacks({ te: 'సర్వం (సహజ)', hi: 'सर्वम (प्राकृतिक)', en: 'Sarvam (natural)' }, (p) => p.voiceLabels.sarvam),
  clips: withPacks({ te: 'రికార్డ్ చేసిన క్లిప్స్', hi: 'रिकॉर्ड की गई क्लिप', en: 'Recorded clips' }, (p) => p.voiceLabels.clips),
  auto: withPacks({ te: 'ఆటోమేటిక్', hi: 'अपने आप', en: 'Automatic' }, (p) => p.voiceLabels.auto),
};
