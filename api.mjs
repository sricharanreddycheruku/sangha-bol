// Sarvam AI proxy: the browser calls /api/*, this file calls Sarvam with the server's key.
// The key is read from SARVAM_API_KEY only. It never goes to the browser and is never logged.

const SARVAM = 'https://api.sarvam.ai';
const LOCALE = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };
/** Bulbul v3 female voices offered in Settings; the first is the default. */
export const VOICES = ['priya', 'ishita', 'kavya', 'neha', 'ritu', 'kavitha'];
export const FIELDS = ['savings', 'instalment', 'interest', 'fine'];
const MAX_AMOUNT = 200000;
const LIMITS = { tts: 4096, stt: 3 * 1024 * 1024, parse: 16384 };
const TIMEOUT = { tts: 10000, stt: 20000, parse: 12000 };

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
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

/**
 * Checks what the chat model sent back. Returns { member, values } or null when anything is off:
 * an unknown key with a value, an amount that is not a whole number from 0 to 200000, or a name not on the list.
 */
export function validateParse(obj, fields, members) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const values = {};
  let member = null;
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '') continue;
    if (k === 'member') {
      if (typeof v !== 'string') return null;
      const hit = members.find((m) => m.trim().toLowerCase() === v.trim().toLowerCase());
      if (!hit) return null;
      member = hit;
      continue;
    }
    if (!fields.includes(k)) return null;
    const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > MAX_AMOUNT) return null;
    values[k] = n;
  }
  return { member, values };
}

function parsePrompt(fields, members) {
  return 'You read one sentence said at a monthly meeting of a women\'s self-help group in India. '
    + 'It may be Telugu, Hindi or English, often mixed, and speech recognition may have misheard words. '
    + `Reply with only one JSON object with the keys: member, ${fields.join(', ')}. `
    + `member is one name copied exactly from this list, or null: ${JSON.stringify(members)}. `
    + 'Each other key is the whole number of rupees the speaker said for that item, or null when she did not say it. '
    + 'Never guess an amount or a name that was not said. '
    + 'savings is podupu, bachat. instalment is the loan repayment: vayida, kisthi, kisht. interest is vaddi, byaaj. fine is jarimana, jurmana, penalty.';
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
  const hits = new Map();

  const limited = (ip) => {
    const t = now();
    if (hits.size > 5000) for (const [k, h] of hits) if (h.reset < t) hits.delete(k);
    let h = hits.get(ip);
    if (!h || h.reset < t) { h = { n: 0, reset: t + 60000 }; hits.set(ip, h); }
    return ++h.n > perMinute;
  };

  const upstream = async (path, init, ms) => {
    let r;
    try {
      r = await doFetch(SARVAM + path, { ...init, headers: { 'api-subscription-key': key, ...init.headers }, signal: AbortSignal.timeout(ms) });
    } catch (e) {
      throw new HttpError(504, e?.name === 'TimeoutError' ? 'timeout' : 'upstream unreachable');
    }
    if (r.status === 429) throw new HttpError(429, 'busy');
    if (!r.ok) throw new HttpError(502, 'upstream error');
    try { return await r.json(); } catch { throw new HttpError(502, 'upstream error'); }
  };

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
      }, TIMEOUT.tts);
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
      form.append('mode', 'transcribe');
      form.append('language_code', language);
      const terms = Array.isArray(b.keyterms) ? b.keyterms.filter((t) => typeof t === 'string' && t.trim() && t.length <= 64).slice(0, 50) : [];
      if (terms.length) form.append('keyterms', JSON.stringify(terms));
      const j = await upstream('/speech-to-text', { method: 'POST', body: form }, TIMEOUT.stt);
      send(res, 200, { transcript: typeof j?.transcript === 'string' ? j.transcript : '' });
    },
    async parse(req, res) {
      const b = await readJson(req, LIMITS.parse);
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      if (!text || text.length > 400) throw new HttpError(400, 'bad text');
      const fields = Array.isArray(b.fields) ? FIELDS.filter((f) => b.fields.includes(f)) : FIELDS;
      const members = Array.isArray(b.members) ? b.members.filter((m) => typeof m === 'string' && m.trim() && m.length <= 60).slice(0, 80) : [];
      const j = await upstream('/v1/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({
          model: chatModel, temperature: 0, max_tokens: 300, response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: parsePrompt(fields, members) }, { role: 'user', content: text }],
        }),
      }, TIMEOUT.parse);
      const got = validateParse(jsonFrom(j?.choices?.[0]?.message?.content), fields, members);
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
        send(res, 200, { sarvam: !!key, voices: key ? VOICES : [] });
        return true;
      }
      const route = Object.hasOwn(routes, name) ? routes[name] : null;
      if (!route) throw new HttpError(404, 'not found');
      if (req.method !== 'POST') throw new HttpError(405, 'method');
      if (limited(clientIp(req))) throw new HttpError(429, 'too many requests');
      if (!key) throw new HttpError(503, 'voice service off');
      await route(req, res);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (!res.headersSent) send(res, status, { error: e instanceof HttpError ? e.message : 'server error' });
      else res.destroy();
    }
    return true;
  };
}
