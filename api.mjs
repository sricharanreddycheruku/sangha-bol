// Sarvam AI proxy: the browser calls /api/*, this file calls Sarvam with the server's key.
// The keys are read from SARVAM_API_KEY and GEMINI_API_KEY only (Gemini is used for /api/parse).
// They never go to the browser and are never logged.

import { makeIntent } from './intent.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const SARVAM = 'https://api.sarvam.ai';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';
export const LOCALE = {
  te: 'te-IN', hi: 'hi-IN', en: 'en-IN', bn: 'bn-IN', mr: 'mr-IN', ta: 'ta-IN', kn: 'kn-IN', od: 'od-IN', ml: 'ml-IN', gu: 'gu-IN',
};
/** Bulbul v3 female voices offered in Settings; the first is the default. */
export const VOICES = ['priya', 'ishita', 'kavya', 'neha', 'ritu', 'kavitha'];
export const FIELDS = ['savings', 'instalment', 'interest', 'fine'];
const MAX_AMOUNT = 200000;
const LIMITS = { tts: 4096, stt: 3 * 1024 * 1024, parse: 16384, notes: 16384 };
const TIMEOUT = { tts: 10000, ttsFirst: 2500, geminiTts: 6000, stt: 12000, sttSolo: 20000, sttHedge: 2200, parse: 4000, parseHedge: 900 };
// tried in this order; each model has its own small daily quota on the free tier
export const GEMINI_TTS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview'];
const GEMINI_VOICE = 'Kore';
/**
 * Cache key and file name (without extension) of a line spoken by Gemini; scripts/warm-voice.mjs fills the same files.
 * Version 2: clips made before it could have the old spoken instruction in them and are never served again.
 */
export const CACHE_VERSION = 'v2';
export const geminiCacheKey = (locale, text) => `gemini:${CACHE_VERSION}:${GEMINI_VOICE}|${locale}|${text}`;
export const cacheName = (k) => CACHE_VERSION + '-' + createHash('sha256').update(k).digest('hex').slice(0, 32);
// the languages Gemini speech accepts as languageCode; the others are told apart from the text itself
const GEMINI_LANGS = new Set(['te-IN', 'hi-IN', 'en-IN', 'ta-IN', 'mr-IN']);

/** Seconds of speech in a WAV buffer, or 0 when it is not a plain PCM WAV. */
export function wavSeconds(buf) {
  if (buf.length < 44 || buf.subarray(0, 4).toString() !== 'RIFF') return 0;
  const rate = buf.readUInt32LE(28);
  return rate ? (buf.length - 44) / rate : 0;
}
/**
 * True when a spoken line is far longer than its text could take, as when the model read something besides the text.
 * About 6 characters a second in the Indian scripts and 10 in English, plus a second and a half of slack.
 */
export const speechTooLong = (seconds, text, locale) => seconds > 1.5 + (locale === 'en-IN' ? 0.1 : 0.17) * text.length;

/** Least thinking each model accepts: 2.5 takes a token budget, 3.x a level (3.8 and 4 have no "minimal"). */
export function thinkingFor(model) {
  if (/^gemini-2\.5/.test(model)) return { thinkingBudget: 0 };
  if (/^gemini-(3\.8|4)/.test(model)) return { thinkingLevel: 'low' };
  return { thinkingLevel: 'minimal' };
}

/** Milliseconds from t to the next midnight in California, when Gemini's daily quotas start again. */
export function untilPacificMidnight(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return 86400000 - ((Number(p.hour) * 60 + Number(p.minute)) * 60 + Number(p.second)) * 1000;
}

/** Wraps raw 16-bit little-endian mono PCM (what Gemini speech returns) in a WAV header so any browser can play it. */
export function pcmToWav(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// number words in English, Hindi and Telugu (script and romanised): a note line may use one only if the notes did
const NUMBER_WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'twenty', 'fifty', 'hundred', 'thousand', 'lakh', 'lakhs', 'crore',
  'teen', 'paanch', 'panch', 'saat', 'aath', 'das', 'bees', 'pachaas', 'sau', 'hazaar', 'hazar', 'rendu', 'moodu', 'naalugu', 'aidu', 'padi', 'vanda', 'veyyi', 'velu', 'laksha',
  'दो', 'तीन', 'चार', 'पाँच', 'पांच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'बीस', 'पचास', 'सौ', 'हज़ार', 'हजार', 'लाख', 'करोड़',
  'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది', 'పది', 'ఇరవై', 'యాభై', 'వంద', 'వెయ్యి', 'వేలు', 'వేల', 'లక్ష'];
// digits of the Indian scripts read as 0-9: Devanagari, Bengali, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam
const INDIC_ZERO = [0x966, 0x9e6, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66];
const asciiDigits = (s) => s.replace(/[\u0966-\u096f\u09e6-\u09ef\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/g,
  (c) => String(c.charCodeAt(0) - INDIC_ZERO.find((z) => c.charCodeAt(0) >= z && c.charCodeAt(0) <= z + 9)));
const numberWords = (s) => {
  const words = s.toLowerCase().split(/[\s,.!?;:()"'\u0964\u0965-]+/).filter(Boolean);
  // Indian-script words take endings (వందలు, हज़ारों), so those match on the start of the word, unless a virama
  // joins on another consonant (లక్ష్మి is a name, not లక్ష)
  return NUMBER_WORDS.filter((n) => words.some((w) => (/^[a-z]+$/.test(n) ? w === n : w.startsWith(n) && !/^[\u094d\u0c4d]/.test(w.slice(n.length)))));
};

/**
 * Minute lines for "any other business": 1 to 5 short lines, and no digit run (any Indian script), number word
 * or member name that the spoken notes do not contain. Anything else is refused and the page keeps the notes as said.
 */
export function validateNotes(obj, text, members) {
  const lines = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj.lines : null;
  if (!Array.isArray(lines) || !lines.length || lines.length > 5) return null;
  if (lines.some((x) => typeof x !== 'string' || !x.trim() || x.length > 160 || /[\r\n]/.test(x))) return null;
  const digits = (s) => (asciiDigits(s).replace(/[,\u00a0]/g, '').match(/\d+/g) ?? []);
  const said = new Set(digits(text)), saidWords = new Set(numberWords(text)), low = text.toLowerCase();
  for (const line of lines) {
    if (digits(line).some((d) => !said.has(d))) return null;
    if (numberWords(line).some((n) => !saidWords.has(n))) return null;
    if (members.some((m) => line.toLowerCase().includes(m.toLowerCase()) && !low.includes(m.toLowerCase()))) return null;
  }
  return { lines: lines.map((x) => x.trim()) };
}

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

async function withinParseBudget(run, ms) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new HttpError(504, 'timeout'));
          controller.abort();
        }, ms);
      }),
      run(controller.signal),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runs a; when a has not answered after ms, or fails, b starts too. The first answer that passes good wins and the other is
 * aborted. When none passes, the last answer given is returned, or the last error thrown when neither answered.
 */
function hedge(runA, runB, ms, good = (v) => v != null) {
  return new Promise((resolve, reject) => {
    const abort = [new AbortController(), new AbortController()];
    let left = 2, timer, started = false, finished = false, last, answered = false, error;
    const end = (fn, v) => { finished = true; clearTimeout(timer); fn(v); };
    const lost = (i, e, v) => {
      if (finished) return;
      if (e === undefined) { last = v; answered = true; } else error = e;
      if (i === 0) startB();
      if (--left === 0) answered ? end(resolve, last) : end(reject, error);
    };
    const run = (i, fn) => fn(abort[i].signal).then((v) => {
      if (finished) return;
      if (!good(v)) { lost(i, undefined, v); return; }
      abort[1 - i].abort(); end(resolve, v);
    }, (e) => lost(i, e ?? new Error('failed')));
    const startB = () => { if (started || finished) return; started = true; clearTimeout(timer); run(1, runB); };
    timer = setTimeout(startB, ms);
    run(0, runA);
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers['content-length']) > limit) { reject(new HttpError(413, 'too large')); req.resume(); return; }
    const parts = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'too large')); req.destroy(); return; }
      parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', () => reject(new HttpError(400, 'bad body')));
  });
}

async function readJson(req, limit) {
  const buf = await readBody(req, limit);
  try { return JSON.parse(buf.toString('utf8')); } catch { throw new HttpError(400, 'bad json'); }
}

// Render puts the real client address last in X-Forwarded-For
function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] ?? req.socket.remoteAddress ?? '?';
}

/** Model text to a JSON object: drops a ```json fence or text around the braces. */
function jsonFrom(text) {
  if (typeof text !== 'string') return null;
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

export const INTENTS = ['yes', 'no', 'next', 'pause', 'balance'];
export const PURPOSES = ['goats', 'buffalo', 'cow', 'education', 'medical', 'wedding', 'business', 'farming'];
const MODES = ['turn', 'rollcall', 'loan'];
const MAX_MONTHS = 120;

/** A whole number from lo to hi (digits in a string count), else null. */
function whole(v, lo, hi) {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : null;
}
const onList = (v, members) => (typeof v === 'string' ? members.find((m) => m.trim().toLowerCase() === v.trim().toLowerCase()) ?? null : null);

/**
 * Checks what the chat model sent back. Returns { member, values } (plus intent, present, absent, amount,
 * months, purpose when given) or null when anything is off: a key with a value that this mode does not use,
 * an amount that is not a whole number from 0 to 200000, an intent off the list or a name not on the list.
 */
export function validateParse(obj, fields, members, mode = 'turn') {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = { member: null, values: {} };
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (k === 'member') {
      out.member = onList(v, members);
      if (!out.member) return null;
    } else if (k === 'intent') {
      if (!INTENTS.includes(v)) return null;
      out.intent = v;
    } else if (mode === 'turn' && fields.includes(k)) {
      const n = whole(v, 0, MAX_AMOUNT);
      if (n === null) return null;
      out.values[k] = n;
    } else if (mode === 'rollcall' && (k === 'present' || k === 'absent')) {
      if (!Array.isArray(v)) return null;
      const names = v.map((x) => onList(x, members));
      if (names.some((x) => !x)) return null;
      out[k] = [...new Set(names)];
    } else if (mode === 'loan' && (k === 'amount' || k === 'months')) {
      const n = whole(v, 1, k === 'amount' ? MAX_AMOUNT : MAX_MONTHS);
      if (n === null) return null;
      out[k] = n;
    } else if (mode === 'loan' && k === 'purpose') {
      // a purpose off the list is left out, never guessed into one
      if (typeof v !== 'string') return null;
      if (PURPOSES.includes(v.trim().toLowerCase())) out.purpose = v.trim().toLowerCase();
    } else return null;
  }
  if (out.present && out.absent && out.present.some((n) => out.absent.includes(n))) return null;
  const useful = mode === 'rollcall' ? out.present?.length || out.absent?.length || out.intent
    : mode === 'loan' ? out.member || out.amount || out.months || out.purpose || out.intent
      : Object.keys(out.values).length || out.intent;
  if (!useful) return null;
  return out;
}

/** What is on the screen, sent by the app: only known keys, whole amounts and listed names are kept. */
export function readContext(b, members) {
  const amounts = (o) => {
    const r = {};
    if (o && typeof o === 'object' && !Array.isArray(o)) for (const f of FIELDS) { const n = whole(o[f], 0, MAX_AMOUNT); if (n !== null) r[f] = n; }
    return r;
  };
  return {
    mode: MODES.includes(b.mode) ? b.mode : 'turn',
    shown: amounts(b.shown), due: amounts(b.due),
    member: onList(b.member, members),
    confirm: b.stage === 'confirm',
  };
}

const WORDS = 'savings is podupu, bachat. instalment is the loan repayment: vayida, vaayida, kisthi, kisht. interest is vaddi, byaaj. fine is jarimana, jurmana, penalty. '
  + 'In the other languages savings is sanchay, bachat, semippu, ulitaya, sampadyam; instalment is kisti, hapta, thavanai, kantu, thavana; interest is sud, vyaj, vatti, baddi, palisha; loan is rin, karj, kadan, saala, vaypa. '
  + 'Number words: vanda, sau = 100; veyyi, hazaar = 1000; padi velu, das hazaar = 10000. ';

function parsePrompt(fields, members, c) {
  const head = 'You read one sentence said at a monthly meeting of a women\'s self-help group in India. '
    + 'It may be Telugu, Hindi, English, Bengali, Marathi, Tamil, Kannada, Odia, Malayalam or Gujarati, often mixed with English, in its own script or in English letters, and speech recognition may have misheard words. '
    + `Names must be copied exactly from this member list: ${JSON.stringify(members)}. `
    + 'Never guess an amount or a name that was not said. If she corrects a member ("Lakshmi kaadu, Padma"), use only the replacement name. If you cannot tell which member she means, return null for the member and leave amounts empty. ';
  const intent = 'intent is one of "yes", "no", "next", "pause", "balance", or null: yes when she agrees (avunu, sare, haan, correct), '
    + 'no when she only says it is wrong without giving a new amount, next to go to the next member, pause to stop for a moment, balance to hear what the member has saved and owes. ';
  if (c.mode === 'rollcall') {
    return head + 'This is the roll call. Reply with only one JSON object with the keys: present, absent, intent. '
      + 'present is the list of members she says came (vachindi, vacharu, aayi, here, present); absent is the list she says did not come (raaledu, raadu, nahi aayi, absent). '
      + (c.member ? `The name being called now is ${c.member}; an answer with no name ("vachindi", "ledu") is about her. ` : '')
      + 'Use [] for an empty list. ' + intent;
  }
  if (c.mode === 'loan') {
    return head + 'This is the loan step. Reply with only one JSON object with the keys: member, amount, months, purpose, intent. '
      + 'member is the member asking for the loan, or null. amount is the whole number of rupees asked for, or null. months is the number of months to repay (nelalu, mahine), or null. '
      + 'When she says that she does not need or want the loan, leave all keys null, even if she mentions an amount or term. '
      + `purpose is one of ${JSON.stringify(PURPOSES)} (mekalu = goats, gedelu, barrelu, bhains = buffalo, avu = cow, chaduvu = education, vaidyam = medical, pelli, shaadi = wedding, vyapaaram, dukaan = business, vyavasayam, kheti = farming), or null. `
      + (c.member ? `The member on screen is ${c.member}. ` : '') + intent + WORDS;
  }
  return head + `This is one member's payment turn. Reply with only one JSON object with the keys: member, ${fields.join(', ')}, intent. `
    + 'member is the member named in the sentence, or null. Each amount key is the whole number of rupees she said for that item, or null when she did not say it. '
    + (c.member ? `The member on screen is ${c.member}. ` : '')
    + (Object.keys(c.due).length ? `Due this month: ${JSON.stringify(c.due)}. ` : '')
    + (c.confirm && Object.keys(c.shown).length ? `These amounts were just read back to her for a yes: ${JSON.stringify(c.shown)}. ` : '')
    + 'A correction ("500 kaadu 400", "not 500, 400", "nahi, 400", "change interest to 50", "instalment tappu, 400 raasuko", "no, savings was 300") replaces the field she names, '
    + 'or else the field that held the old amount. Give the FINAL new amount only for the fields she changed or said, and null for every other field; never give the old amount. '
    + 'Leave amounts and intent null when she denies making a payment without giving an explicit replacement, or gives a range instead of one amount. Never use a denied figure as paid. '
    + 'If she switches names mid-sentence ("Padma, no, Lakshmi" or "Saraswathi kaadu Lakshmi"), member is the final intended member. '
    + intent + WORDS;
}

/**
 * Returns handle(req, res, path) -> true when the path was an /api route.
 * opts: key, fetch (for tests), now (for tests), perMinute.
 */
export function makeApi(opts = {}) {
  const key = opts.key ?? process.env.SARVAM_API_KEY ?? '';
  // the phone line's review list (phone.mjs) is served only with this token; caps tells the app whether to show it
  const phoneAdmin = !!(opts.phoneAdmin ?? process.env.PHONE_ADMIN_TOKEN);
  const doFetch = opts.fetch ?? globalThis.fetch;
  const now = opts.now ?? Date.now;
  const perMinute = opts.perMinute ?? 120;
  const chatModel = process.env.SARVAM_CHAT_MODEL || 'sarvam-105b-conversations';
  const gemKey = 'geminiKey' in opts ? opts.geminiKey || '' : process.env.GEMINI_API_KEY || '';
  // gemini-2.5-flash shuts down on 1 Dec 2026 and 2.5 flash-lite is closed to new keys
  const gemModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const parseTimeout = opts.parseTimeoutMs ?? TIMEOUT.parse;
  // Sarvam calls per day (IST clock); 0 means no cap. Past the cap the voice routes answer 503 and the phone's own speech takes over.
  const dailyLimit = opts.dailyLimit ?? (Number(process.env.SARVAM_DAILY_LIMIT) || 0);
  let day = '';
  let used = 0;
  // Gemini speech calls count against the same daily number, separately from Sarvam's
  let gemSpoken = 0;
  // a key Sarvam refuses (no credit, revoked) stays off until the server restarts, so phones stop waiting on it
  let refused = false;
  let gemTtsRefused = false;
  const rollDay = () => {
    const d = new Date(now() + 19800000).toISOString().slice(0, 10);
    if (d !== day) { day = d; used = 0; gemSpoken = 0; }
  };
  const capped = () => {
    if (refused) return true;
    rollDay();
    return dailyLimit > 0 && used >= dailyLimit;
  };
  const parserNow = () => (key && !capped() ? 'sarvam' : gemKey ? 'gemini' : null);
  // a speech model whose daily quota is spent rests until Google resets it, and the next one is used
  const ttsRest = new Map();
  const ttsModels = () => GEMINI_TTS.filter((m) => !(ttsRest.get(m) > now()));
  const gemTtsOn = () => { rollDay(); return !!gemKey && !gemTtsRefused && ttsModels().length > 0 && !(dailyLimit > 0 && gemSpoken >= dailyLimit); };
  // read-backs: Sarvam Bulbul first, Gemini speech when Sarvam is off or fails, else the phone's own voice
  const ttsNow = () => (key && !capped() ? 'sarvam' : gemTtsOn() ? 'gemini' : null);
  // spoken lines kept by voice, language and text, in memory and (when a folder is given) on disk
  const cacheMax = opts.ttsCacheMax ?? 0;
  const cacheDir = opts.ttsCacheDir || null;
  const DISK_MAX = 2000;
  const spokenCache = new Map();
  let diskFiles = -1;
  const mine = (f) => f.filter((n) => n.startsWith(CACHE_VERSION + '-'));
  if (cacheDir && cacheMax) readdir(cacheDir).then((f) => { if (diskFiles < 0) diskFiles = mine(f).length; }, () => { /* no cache yet */ });
  const cacheFile = (k, ext) => join(cacheDir, cacheName(k) + '.' + ext);
  const cacheGet = async (k) => {
    if (!cacheMax) return null;
    const hit = spokenCache.get(k);
    if (hit) { spokenCache.delete(k); spokenCache.set(k, hit); return hit; }
    if (!cacheDir) return null;
    for (const [ext, type] of [['wav', 'audio/wav'], ['mp3', 'audio/mpeg']]) {
      try { const got = { type, audio: await readFile(cacheFile(k, ext)) }; cachePut(k, got, false); return got; } catch { /* not cached */ }
    }
    return null;
  };
  const cachePut = (k, got, disk = true) => {
    if (!cacheMax) return;
    spokenCache.set(k, got);
    if (spokenCache.size > cacheMax) spokenCache.delete(spokenCache.keys().next().value);
    if (!disk || !cacheDir) return;
    (async () => {
      if (diskFiles < 0) { await mkdir(cacheDir, { recursive: true }); diskFiles = mine(await readdir(cacheDir)).length; }
      if (diskFiles >= DISK_MAX) return;
      await writeFile(cacheFile(k, got.type === 'audio/wav' ? 'wav' : 'mp3'), got.audio);
      diskFiles++;
    })().catch(() => { /* a read-only disk only loses the cache */ });
  };
  // lines already spoken are served even when every live voice rests (only on a server that has a key)
  const cacheOffered = () => !!(key || gemKey) && cacheMax > 0 && (spokenCache.size > 0 || diskFiles > 0);
  // speech to text: Sarvam Saaras first, Gemini hears the audio when Sarvam is off or fails
  const sttNow = parserNow;
  const hits = new Map();
  // Wispr Flow (optional): the server turns its key into a short-lived client token; the key never leaves the server
  const wisprKey = 'wisprKey' in opts ? opts.wisprKey || '' : process.env.WISPR_API_KEY || '';
  const wisprUrl = opts.wisprUrl ?? 'https://platform-api.wisprflow.ai/api/v1/dash';
  let wisprRefused = false;
  const wisprOn = () => !!wisprKey && !wisprRefused;
  const tokenHits = new Map();
  const tokenLimited = (ip) => {
    const t = now();
    if (tokenHits.size > 5000) for (const [k, h] of tokenHits) if (h.reset < t) tokenHits.delete(k);
    let h = tokenHits.get(ip);
    if (!h || h.reset < t) { h = { n: 0, reset: t + 60000 }; tokenHits.set(ip, h); }
    return ++h.n > 6;
  };
  const wisprToken = async (req, res) => {
    let r;
    try {
      r = await doFetch(wisprUrl + '/generate_access_token', {
        method: 'POST', headers: { Authorization: 'Bearer ' + wisprKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: 'sangha-bol-' + randomUUID().slice(0, 8), duration_secs: 300 }),
        signal: AbortSignal.timeout(8000),
      });
    } catch { throw new HttpError(504, 'upstream unreachable'); }
    if (r.status === 401 || r.status === 403) { wisprRefused = true; throw new HttpError(503, 'voice service off'); }
    if (!r.ok) throw new HttpError(502, 'upstream error');
    let j;
    try { j = await r.json(); } catch { throw new HttpError(502, 'upstream error'); }
    if (typeof j?.access_token !== 'string' || !j.access_token) throw new HttpError(502, 'upstream error');
    send(res, 200, { token: j.access_token, expires_in: Number(j.expires_in) || 300 });
  };

  const limited = (ip) => {
    const t = now();
    if (hits.size > 5000) for (const [k, h] of hits) if (h.reset < t) hits.delete(k);
    let h = hits.get(ip);
    if (!h || h.reset < t) { h = { n: 0, reset: t + 60000 }; hits.set(ip, h); }
    return ++h.n > perMinute;
  };

  const upstream = async (path, init, signal) => {
    let r;
    capped();
    used++;
    try {
      r = await doFetch(SARVAM + path, { ...init, headers: { 'api-subscription-key': key, ...init.headers }, signal });
    } catch (e) {
      throw new HttpError(504, e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'upstream unreachable');
    }
    if (r.status === 401 || r.status === 402 || r.status === 403) { refused = true; throw new HttpError(503, 'voice service off'); }
    if (r.status === 429) {
      const why = await r.text().catch(() => '');
      if (/quota|credit|balance/i.test(why)) { refused = true; throw new HttpError(503, 'voice service off'); }
      throw new HttpError(429, 'busy');
    }
    if (!r.ok) throw new HttpError(502, 'upstream error');
    try { return await r.json(); } catch { throw new HttpError(502, 'upstream error'); }
  };

  const gemini = async (prompt, text, signal, maxOutputTokens = 300) => {
    let r;
    try {
      r = await doFetch(`${GEMINI}/${gemModel}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: { temperature: 0, maxOutputTokens, responseMimeType: 'application/json', thinkingConfig: thinkingFor(gemModel) },
        }),
        signal,
      });
    } catch (e) {
      throw new HttpError(504, e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'upstream unreachable');
    }
    if (r.status === 429) throw new HttpError(429, 'busy');
    if (!r.ok) throw new HttpError(502, 'upstream error');
    let j;
    try { j = await r.json(); } catch { throw new HttpError(502, 'upstream error'); }
    return (j?.candidates?.[0]?.content?.parts ?? []).map((x) => (typeof x?.text === 'string' ? x.text : '')).join('');
  };

  const intent = makeIntent({ key, geminiKey: gemKey, fetch: doFetch, chatModel, gemModel, thinking: thinkingFor(gemModel), spend: () => !capped() && ++used > 0 });
  const NAMES = { 'te-IN': 'Telugu', 'hi-IN': 'Hindi', 'en-IN': 'Indian English', 'bn-IN': 'Bengali', 'mr-IN': 'Marathi', 'ta-IN': 'Tamil', 'kn-IN': 'Kannada', 'od-IN': 'Odia', 'ml-IN': 'Malayalam', 'gu-IN': 'Gujarati' };
  // Gemini hears the recorded take: the meeting language, the members' names and digits for amounts
  const geminiHear = async (audio, mime, locale, terms, signal) => {
    const name = NAMES[locale];
    const prompt = `Transcribe this ${name} speech from a women's self-help group meeting exactly as spoken. `
      + (locale === 'en-IN' ? 'Write it in English letters. ' : `Write ${name} words in ${name} script and English words in English letters. `)
      + 'Write every amount or count as digits (200, 1500). Do not translate, explain or add anything. If there is no speech, reply with nothing.'
      + (terms.length ? ` Names that may be said: ${terms.join(', ')}.` : '');
    let r;
    try {
      r = await doFetch(`${GEMINI}/${gemModel}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: /^audio\/(webm|ogg|mp4|mpeg|wav|aac)$/.test(mime) ? mime : 'audio/webm', data: audio } }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 200, thinkingConfig: thinkingFor(gemModel) },
        }),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT.stt)]) : AbortSignal.timeout(TIMEOUT.stt),
      });
    } catch (e) {
      throw new HttpError(504, e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'upstream unreachable');
    }
    if (r.status === 429) throw new HttpError(429, 'busy');
    if (!r.ok) throw new HttpError(502, 'upstream error');
    let j;
    try { j = await r.json(); } catch { throw new HttpError(502, 'upstream error'); }
    const said = (j?.candidates?.[0]?.content?.parts ?? []).map((x) => (typeof x?.text === 'string' ? x.text : '')).join('').replace(/\s+/g, ' ').trim().slice(0, 400);
    // a model that found no speech may say so in words: that is no transcript
    return /^[(\[]?\s*(no speech|silence|inaudible|no audio)\b[^a-z]*[)\]]?$/i.test(said) ? '' : said;
  };
  // Gemini speech: only the text is sent, so there is nothing in the request that could be spoken; the language goes in speechConfig
  const geminiSpeakWith = async (model, text, locale, withLang = true) => {
    gemSpoken++;
    const speechConfig = { ...(withLang && GEMINI_LANGS.has(locale) ? { languageCode: locale } : {}), voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICE } } };
    try {
      return await doFetch(`${GEMINI}/${model}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: { responseModalities: ['AUDIO'], speechConfig },
        }),
        signal: AbortSignal.timeout(TIMEOUT.geminiTts),
      });
    } catch (e) {
      throw new HttpError(504, e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'upstream unreachable');
    }
  };
  // a spent daily quota moves on to the next model; a per-minute limit with a short retry delay is waited out once
  const geminiSpeak = async (text, locale) => {
    for (const model of ttsModels()) {
      for (let waited = false, withLang = true, longs = 0; ;) {
        const r = await geminiSpeakWith(model, text, locale, withLang);
        // a model that refuses languageCode still speaks the text on its own
        if (r.status === 400 && withLang && GEMINI_LANGS.has(locale)) { withLang = false; continue; }
        if (r.status === 401 || r.status === 403) { gemTtsRefused = true; throw new HttpError(503, 'voice service off'); }
        if (r.status === 404) { ttsRest.set(model, now() + untilPacificMidnight(now())); break; }
        if (r.status === 429) {
          const why = await r.text().catch(() => '');
          const delay = Number(/"retryDelay"\s*:\s*"([\d.]+)s"/.exec(why)?.[1]);
          if (/PerDay|per_day/i.test(why)) { ttsRest.set(model, now() + (delay > 0 ? delay * 1000 : untilPacificMidnight(now()))); break; }
          if (!waited && delay <= 3) { waited = true; await new Promise((ok) => setTimeout(ok, delay * 1000)); continue; }
          throw new HttpError(429, 'busy');
        }
        if (!r.ok) throw new HttpError(502, 'upstream error');
        let j;
        try { j = await r.json(); } catch { throw new HttpError(502, 'upstream error'); }
        const part = (j?.candidates?.[0]?.content?.parts ?? []).map((x) => x?.inlineData ?? x?.inline_data).find((d) => typeof d?.data === 'string' && d.data);
        if (!part) throw new HttpError(502, 'no audio');
        const raw = Buffer.from(part.data, 'base64');
        const mime = String(part.mimeType ?? part.mime_type ?? '');
        if (/mpeg|mp3/i.test(mime)) return { type: 'audio/mpeg', audio: raw };
        const wav = /wav/i.test(mime) || raw.subarray(0, 4).toString() === 'RIFF' ? raw : pcmToWav(raw, Number(/rate=(\d+)/.exec(mime)?.[1]) || 24000);
        // far longer than the text needs: the model said something else; asked once more, then the phone's own voice takes over
        if (speechTooLong(wavSeconds(wav), text, locale)) { if (longs++ < 1) continue; throw new HttpError(502, 'bad audio'); }
        return { type: 'audio/wav', audio: wav };
      }
    }
    throw new HttpError(503, 'voice service off');
  };
  // one Gemini speech call at a time; the same line asked for twice shares one call
  let ttsChain = Promise.resolve();
  const ttsGoing = new Map();
  const geminiShared = (k, text, locale) => {
    let p = ttsGoing.get(k);
    if (p) return p;
    p = ttsChain.then(async () => {
      const hit = await cacheGet(k);
      if (hit) return hit;
      const got = await geminiSpeak(text, locale);
      cachePut(k, got);
      return got;
    });
    ttsChain = p.catch(() => {});
    ttsGoing.set(k, p);
    p.then(() => ttsGoing.delete(k), () => ttsGoing.delete(k));
    return p;
  };
  const lang = (l) => { if (!LOCALE[l]) throw new HttpError(400, 'bad lang'); return LOCALE[l]; };

  const routes = {
    async tts(req, res) {
      const b = await readJson(req, LIMITS.tts);
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      if (!text || text.length > 600) throw new HttpError(400, 'bad text');
      const speaker = VOICES.includes(b.voice) ? b.voice : VOICES[0];
      const pace = typeof b.pace === 'number' && b.pace >= 0.6 && b.pace <= 1.4 ? b.pace : 0.95;
      const locale = lang(b.lang);
      const sarvamKey = `sarvam:${speaker}:${pace}|${locale}|${text}`;
      const gemCacheKey = geminiCacheKey(locale, text);
      let got = (await cacheGet(sarvamKey)) ?? (await cacheGet(gemCacheKey));
      // the page asks for cached lines only while the live voices rest; those never call out. A miss is an empty
      // 204, not an error status, so the browser console stays clean.
      if (!got && b.cached === true) { res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); return; }
      if (!got && key && !capped()) {
        try {
          const j = await upstream('/text-to-speech', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, language_code: locale, model: 'bulbul:v3', speaker, pace, output_audio_codec: 'mp3', speech_sample_rate: 24000 }),
          }, AbortSignal.timeout(gemTtsOn() ? TIMEOUT.ttsFirst : TIMEOUT.tts));
          const audios = Array.isArray(j?.audios) ? j.audios.filter((a) => typeof a === 'string') : [];
          if (!audios.length) throw new HttpError(502, 'no audio');
          got = { type: 'audio/mpeg', audio: Buffer.concat(audios.map((a) => Buffer.from(a, 'base64'))) };
          cachePut(sarvamKey, got);
        } catch (e) { if (!gemTtsOn()) throw e; }
      }
      if (!got) {
        if (!gemTtsOn()) throw new HttpError(503, 'voice service off');
        got = await geminiShared(gemCacheKey, text, locale);
      }
      res.writeHead(200, { 'Content-Type': got.type, 'Cache-Control': 'no-store', 'Content-Length': got.audio.length });
      res.end(got.audio);
    },
    async stt(req, res) {
      const b = await readJson(req, LIMITS.stt);
      const language = lang(b.lang);
      if (typeof b.audio !== 'string' || !b.audio) throw new HttpError(400, 'no audio');
      const mime = typeof b.mime === 'string' && /^audio\/[\w.+-]+(;\s*codecs=[\w.+-]+)?$/.test(b.mime) ? b.mime : 'audio/webm';
      const ext = /ogg/.test(mime) ? 'ogg' : /mp4|aac|m4a/.test(mime) ? 'm4a' : /mpeg|mp3/.test(mime) ? 'mp3' : /wav/.test(mime) ? 'wav' : 'webm';
      const form = new FormData();
      form.append('file', new Blob([Buffer.from(b.audio, 'base64')], { type: mime.split(';')[0] }), 'speech.' + ext);
      form.append('model', 'saaras:v4');
      // Keep English words in Latin script and Indic words in their native scripts.
      // The meeting language is the recognition hint, not a limit on the words the parser accepts.
      form.append('mode', 'codemix');
      form.append('language_code', language);
      const terms = Array.isArray(b.keyterms) ? b.keyterms.filter((t) => typeof t === 'string' && t.trim() && t.length <= 64).slice(0, 50) : [];
      if (terms.length) form.append('keyterms', JSON.stringify(terms));
      const sarvamHear = async (signal) => {
        const j = await upstream('/speech-to-text', { method: 'POST', body: form }, AbortSignal.any([signal, AbortSignal.timeout(gemKey ? TIMEOUT.stt : TIMEOUT.sttSolo)]));
        return typeof j?.transcript === 'string' ? j.transcript : '';
      };
      const gemHear = (signal) => geminiHear(b.audio, mime.split(';')[0], language, terms, signal);
      const sarvamOn = key && !capped();
      // Sarvam first; Gemini joins when Sarvam is slow or fails, and the first answer wins, so a slow call never adds up
      const transcript = sarvamOn ? (gemKey ? await hedge(sarvamHear, gemHear, TIMEOUT.sttHedge, (v) => typeof v === 'string') : await sarvamHear(new AbortController().signal)) : await gemHear();
      send(res, 200, { transcript });
    },
    // any other business: Gemini tidies the secretary's notes into short minute lines; money is never part of this
    async notes(req, res) {
      const b = await readJson(req, LIMITS.notes);
      const text = typeof b?.text === 'string' ? b.text.trim() : '';
      if (!text || text.length > 1200) throw new HttpError(400, 'bad text');
      const name = NAMES[lang(b.lang)];
      const members = Array.isArray(b.members) ? b.members.filter((m) => typeof m === 'string' && m.trim() && m.length <= 60).slice(0, 80) : [];
      const prompt = `You write the minutes of a women's self-help group meeting. The secretary spoke the "any other business" notes below, in ${name}. `
        + `Rewrite them as 1 to 5 short, plain minute lines in ${name}, in the same script as the notes. Keep every fact as said and add nothing: `
        + 'no amount, number, date or name that is not in the notes. Keep each number exactly as said: number words stay words, digits stay digits. Drop filler words and repeats. '
        + 'Reply only with JSON: {"lines": ["..."]}.' + (members.length ? ` Member names, spelled as in the book: ${members.join(', ')}.` : '');
      const got = await withinParseBudget(async (signal) => validateNotes(jsonFrom(await gemini(prompt, text, signal, 800)), text, members), parseTimeout + 3000);
      if (!got) throw new HttpError(422, 'unreadable');
      send(res, 200, { ...got, via: 'gemini' });
    },
    async parse(req, res) {
      const b = await readJson(req, LIMITS.parse);
      const text = typeof b?.text === 'string' ? b.text.trim() : '';
      if (!text || text.length > 400) throw new HttpError(400, 'bad text');
      const fields = Array.isArray(b.fields) ? FIELDS.filter((f) => b.fields.includes(f)) : FIELDS;
      const members = Array.isArray(b.members) ? b.members.filter((m) => typeof m === 'string' && m.trim() && m.length <= 60).slice(0, 80) : [];
      const c = readContext(b, members);
      const prompt = parsePrompt(fields, members, c);
      const checked = (reply) => validateParse(jsonFrom(reply), fields, members, c.mode);
      // Sarvam chat reads Telugu and Hindi best and fastest in our live eval (docs/EVAL.md); Gemini is the backup
      const sarvamChat = async (signal) => {
        const reply = await upstream('/v1/chat/completions', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
          body: JSON.stringify({
            model: chatModel, temperature: 0, max_tokens: 300, response_format: { type: 'json_object' },
            messages: [{ role: 'system', content: prompt }, { role: 'user', content: text }],
          }),
        }, signal);
        return checked(reply?.choices?.[0]?.message?.content);
      };
      // via says which model read the sentence, for the timing strip on the read-back
      let via = 'gemini';
      const got = await withinParseBudget(async (signal) => {
        const gem = async (s) => checked(await gemini(prompt, text, AbortSignal.any([signal, s])));
        if (key && !capped()) {
          // Sarvam first; Gemini joins when Sarvam has not answered in a moment or could not read it, and the first reading wins
          if (!gemKey) { via = 'sarvam'; return sarvamChat(signal); }
          const first = (s) => sarvamChat(AbortSignal.any([signal, s])).then((v) => v && { v, via: 'sarvam' });
          const second = (s) => gem(s).then((v) => v && { v, via: 'gemini' });
          const r = await hedge(first, second, TIMEOUT.parseHedge);
          if (r) via = r.via;
          return r?.v ?? null;
        }
        via = 'gemini';
        return checked(await gemini(prompt, text, signal));
      }, parseTimeout);
      if (!got) throw new HttpError(422, 'unreadable');
      send(res, 200, { ...got, via });
    },
  };

  return async function handle(req, res, path) {
    if (!path.startsWith('/api/')) return false;
    const name = path.slice(5);
    try {
      if (name === 'caps') {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method');
        send(res, 200, { sarvam: !!key && !capped(), voices: key && !capped() ? VOICES : [], parse: parserNow(), ...(sttNow() === 'gemini' ? { stt: 'gemini' } : {}), ...(ttsNow() === 'gemini' ? { tts: 'gemini' } : {}), ...(cacheOffered() ? { ttsCache: true } : {}), ...(wisprOn() ? { wispr: true } : {}), ...(phoneAdmin ? { phone: true } : {}) });
        return true;
      }
      if (name === 'wispr-token' && wisprKey) {
        if (req.method !== 'POST') throw new HttpError(405, 'method');
        if (tokenLimited(clientIp(req))) throw new HttpError(429, 'too many requests');
        if (!wisprOn()) throw new HttpError(503, 'voice service off');
        await wisprToken(req, res);
        return true;
      }
      if (name === 'intent') { if (req.method !== 'POST') throw new HttpError(405, 'method'); if (limited(clientIp(req))) throw new HttpError(429, 'too many requests'); await intent.handle(req, res); return true; }
      const route = Object.hasOwn(routes, name) ? routes[name] : null;
      if (!route) throw new HttpError(404, 'not found');
      if (req.method !== 'POST') throw new HttpError(405, 'method');
      if (limited(clientIp(req))) throw new HttpError(429, 'too many requests');
      if (name === 'parse' ? !parserNow() : name === 'stt' ? !sttNow() : name === 'tts' ? !ttsNow() && !cacheOffered() : name === 'notes' ? !gemKey : !key || capped()) throw new HttpError(503, 'voice service off');
      await route(req, res);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      const error = e instanceof HttpError ? e.message : 'server error';
      // the AI reading is only a second opinion: its failures go back as a normal reply so the page falls back quietly
      if (name === 'parse' && req.headers['x-soft-errors'] === '1' && !res.headersSent) {
        if (status >= 500) console.error(`parse: ${error}`);
        send(res, 200, { error });
        return true;
      }
      if (!res.headersSent) send(res, status, { error });
      else res.destroy();
    }
    return true;
  };
}
