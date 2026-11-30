// Sarvam AI proxy: the browser calls /api/*, this file calls Sarvam with the server's key.
// The keys are read from SARVAM_API_KEY and GEMINI_API_KEY only (Gemini is used for /api/parse).
// They never go to the browser and are never logged.

import { makeIntent } from './intent.mjs';

const SARVAM = 'https://api.sarvam.ai';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';
export const LOCALE = {
  te: 'te-IN', hi: 'hi-IN', en: 'en-IN', bn: 'bn-IN', mr: 'mr-IN', ta: 'ta-IN', kn: 'kn-IN', od: 'od-IN', ml: 'ml-IN', gu: 'gu-IN',
};
/** Bulbul v3 female voices offered in Settings; the first is the default. */
export const VOICES = ['priya', 'ishita', 'kavya', 'neha', 'ritu', 'kavitha'];
export const FIELDS = ['savings', 'instalment', 'interest', 'fine'];
const MAX_AMOUNT = 200000;
const LIMITS = { tts: 4096, stt: 3 * 1024 * 1024, parse: 16384 };
const TIMEOUT = { tts: 10000, stt: 20000, parse: 3600, firstWithFallback: 1500 };

/** Least thinking each model accepts: 2.5 takes a token budget, 3.x a level (3.8 and 4 have no "minimal"). */
export function thinkingFor(model) {
  if (/^gemini-2\.5/.test(model)) return { thinkingBudget: 0 };
  if (/^gemini-(3\.8|4)/.test(model)) return { thinkingLevel: 'low' };
  return { thinkingLevel: 'minimal' };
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
  const capped = () => {
    const d = new Date(now() + 19800000).toISOString().slice(0, 10);
    if (d !== day) { day = d; used = 0; }
    return dailyLimit > 0 && used >= dailyLimit;
  };
  const parserNow = () => (key && !capped() ? 'sarvam' : gemKey ? 'gemini' : null);
  const hits = new Map();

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
    if (r.status === 429) throw new HttpError(429, 'busy');
    if (!r.ok) throw new HttpError(502, 'upstream error');
    try { return await r.json(); } catch { throw new HttpError(502, 'upstream error'); }
  };

  const gemini = async (prompt, text, signal) => {
    let r;
    try {
      r = await doFetch(`${GEMINI}/${gemModel}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 300, responseMimeType: 'application/json', thinkingConfig: thinkingFor(gemModel) },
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
  const lang = (l) => { if (!LOCALE[l]) throw new HttpError(400, 'bad lang'); return LOCALE[l]; };

  const routes = {
    async tts(req, res) {
      const b = await readJson(req, LIMITS.tts);
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      if (!text || text.length > 600) throw new HttpError(400, 'bad text');
      const speaker = VOICES.includes(b.voice) ? b.voice : VOICES[0];
      const pace = typeof b.pace === 'number' && b.pace >= 0.6 && b.pace <= 1.4 ? b.pace : 0.95;
      const j = await upstream('/text-to-speech', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language_code: lang(b.lang), model: 'bulbul:v3', speaker, pace, output_audio_codec: 'mp3', speech_sample_rate: 24000 }),
      }, AbortSignal.timeout(TIMEOUT.tts));
      const audios = Array.isArray(j?.audios) ? j.audios.filter((a) => typeof a === 'string') : [];
      if (!audios.length) throw new HttpError(502, 'no audio');
      const audio = Buffer.concat(audios.map((a) => Buffer.from(a, 'base64')));
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'Content-Length': audio.length });
      res.end(audio);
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
      const j = await upstream('/speech-to-text', { method: 'POST', body: form }, AbortSignal.timeout(TIMEOUT.stt));
      send(res, 200, { transcript: typeof j?.transcript === 'string' ? j.transcript : '' });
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
      const got = await withinParseBudget(async (signal) => {
        if (key && !capped()) {
          try {
            const result = gemKey
              ? await withinParseBudget((short) => sarvamChat(AbortSignal.any([signal, short])), TIMEOUT.firstWithFallback)
              : await sarvamChat(signal);
            if (result || !gemKey) return result;
          } catch (e) {
            if (!gemKey || signal.aborted) throw e;
          }
        }
        return checked(await gemini(prompt, text, signal));
      }, parseTimeout);
      if (!got) throw new HttpError(422, 'unreadable');
      send(res, 200, got);
    },
  };

  return async function handle(req, res, path) {
    if (!path.startsWith('/api/')) return false;
    const name = path.slice(5);
    try {
      if (name === 'caps') {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method');
        send(res, 200, { sarvam: !!key && !capped(), voices: key && !capped() ? VOICES : [], parse: parserNow() });
        return true;
      }
      if (name === 'intent') { if (req.method !== 'POST') throw new HttpError(405, 'method'); if (limited(clientIp(req))) throw new HttpError(429, 'too many requests'); await intent.handle(req, res); return true; }
      const route = Object.hasOwn(routes, name) ? routes[name] : null;
      if (!route) throw new HttpError(404, 'not found');
      if (req.method !== 'POST') throw new HttpError(405, 'method');
      if (limited(clientIp(req))) throw new HttpError(429, 'too many requests');
      if (name === 'parse' ? !parserNow() : !key || capped()) throw new HttpError(503, 'voice service off');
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
