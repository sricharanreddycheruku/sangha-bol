// Phone line: Twilio voice webhooks that take one member's savings by phone, with a spoken read-back and yes.
// Off (404) unless TWILIO_ACCOUNT_SID and PHONE_GROUPS are set; the call webhooks also need TWILIO_AUTH_TOKEN, so every call is signed. Nothing here changes the books: a yes writes a
// pending entry the secretary confirms in the app, so money is never saved without that second look.
// The secretary's app reads the pending lines with GET /api/phone/pending and marks each one with POST /api/phone/pending/<id>;
// both need PHONE_ADMIN_TOKEN as a Bearer token and are off (404) without it.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VOICE = { te: 'Google.te-IN-Chirp3-HD-Aoede', hi: 'Google.hi-IN-Chirp3-HD-Aoede', en: 'Google.en-IN-Chirp3-HD-Aoede' };
const LOCALE = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };
const W = {
  hello: { te: 'నమస్తే. {g} మీటింగ్ లైన్. మీ పేరు చెప్పండి.', hi: 'नमस्ते। {g} बैठक लाइन। अपना नाम बताइए।', en: 'Hello. This is the {g} meeting line. Please say your name.' },
  noName: { te: 'పేరు అర్థం కాలేదు. మళ్ళీ చెప్పండి.', hi: 'नाम समझ नहीं आया। फिर से बोलिए।', en: 'I did not catch the name. Please say it again.' },
  amount: { te: '{n}, మీ పొదుపు ఎంత? రూపాయలు చెప్పండి.', hi: '{n}, आपकी बचत कितनी है? रुपये बताइए।', en: '{n}, how much savings? Say the rupees.' },
  noAmount: { te: 'మొత్తం అర్థం కాలేదు. మళ్ళీ చెప్పండి.', hi: 'रकम समझ नहीं आई। फिर से बोलिए।', en: 'I did not catch the amount. Please say it again.' },
  confirm: { te: '{n}, పొదుపు {a} రూపాయలు. సరైతే అవును అనండి, కాకపోతే కాదు అనండి.', hi: '{n}, बचत {a} रुपये। ठीक हो तो हाँ बोलिए, नहीं तो नहीं बोलिए।', en: '{n}, savings {a} rupees. Say yes to keep it, or no to say it again.' },
  askYes: { te: 'అవును లేదా కాదు అని చెప్పండి.', hi: 'हाँ या नहीं बोलिए।', en: 'Please say yes or no.' },
  done: { te: 'నమోదు చేశాను. కార్యదర్శి యాప్‌లో నిర్ధారిస్తారు. ధన్యవాదాలు.', hi: 'दर्ज कर लिया। सचिव ऐप में पक्का करेंगी। धन्यवाद।', en: 'Noted. The secretary will confirm it in the app. Thank you.' },
  bye: { te: 'క్షమించండి, మళ్ళీ కాల్ చేయండి.', hi: 'माफ़ कीजिए, फिर से कॉल कीजिए।', en: 'Sorry, please call again.' },
};
const YES = /\b(yes|yeah|yep|ok|okay|haan|han|avunu|avunandi)\b|అవును|हाँ|हां|जी हाँ|ठीक/i;
const NO = /\b(no|nahi|nahin|kaadu|kadu)\b|కాదు|కాద|नहीं|नही/i;
const WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** A whole rupee amount from what was heard: digits (commas allowed) or English number words. Null when unclear. */
export function amountFrom(text) {
  const t = String(text ?? '').toLowerCase().replace(/(\d),(?=\d)/g, '$1');
  const d = /\d+/.exec(t);
  let n = null;
  if (d) n = Number(d[0]);
  else {
    let cur = 0, any = false;
    for (const w of t.split(/[\s-]+/)) {
      if (w in WORDS) { cur += WORDS[w]; any = true; } else if (w === 'hundred' && any) cur = (cur || 1) * 100;
      else if (w === 'thousand' && any) cur = (cur || 1) * 1000;
    }
    if (any) n = cur;
  }
  return n !== null && Number.isSafeInteger(n) && n > 0 && n <= 100000 ? n : null;
}

/** The member whose name is in the speech: a whole-name match first, then the first-name word. */
export function memberFrom(text, members) {
  const s = norm(text);
  if (!s) return -1;
  const names = members.map(norm);
  let i = names.findIndex((n) => n && (s === n || s.includes(n)));
  if (i < 0) i = names.findIndex((n) => n && s.split(' ').includes(n.split(' ')[0]));
  return i;
}

/** The signature Twilio sends: base64 HMAC-SHA1 of the full URL plus every POST field name and value, sorted by name. */
export function twilioSignature(token, url, params) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return createHmac('sha1', token).update(data).digest('base64');
}

function parseGroups(raw) {
  try {
    const g = JSON.parse(raw);
    return g && typeof g === 'object' && !Array.isArray(g) ? g : null;
  } catch { return null; }
}

export function makePhone(opts = {}) {
  const env = opts.env ?? process.env;
  const groups = env.TWILIO_ACCOUNT_SID && env.PHONE_GROUPS ? parseGroups(env.PHONE_GROUPS) : null;
  if (!groups) return async () => false;
  const token = env.TWILIO_AUTH_TOKEN ?? '';
  const publicUrl = (env.PHONE_PUBLIC_URL ?? '').replace(/\/$/, '');
  const dir = resolve(opts.dir ?? env.PHONE_DIR ?? fileURLToPath(new URL('./data/phone', import.meta.url)));
  const model = env.PHONE_SPEECH_MODEL ?? '';
  const seen = new Set();

  const xml = (res, body) => {
    res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end('<?xml version="1.0" encoding="UTF-8"?><Response>' + body + '</Response>');
  };
  const readText = (req) => new Promise((done, fail) => {
    let size = 0; const parts = [];
    req.on('data', (c) => { size += c.length; if (size > 64 * 1024) { fail(new Error('large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => done(Buffer.concat(parts).toString('utf8')));
    req.on('error', fail);
  });
  const readForm = async (req) => Object.fromEntries(new URLSearchParams(await readText(req)));

  const adminToken = env.PHONE_ADMIN_TOKEN ?? '';
  const file = join(dir, 'pending.jsonl');
  const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
  const lines = async () => {
    let raw = '';
    try { raw = await readFile(file, 'utf8'); } catch { return []; }
    const byId = new Map();
    for (const l of raw.split('\n')) {
      let o; try { o = JSON.parse(l); } catch { continue; }
      if (o.mark && byId.has(o.mark)) byId.get(o.mark).status = o.status;
      else if (o.id) byId.set(o.id, o);
    }
    return [...byId.values()];
  };
  const admin = async (req, res, step) => {
    const got = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
    const want = Buffer.from(adminToken);
    if (!adminToken) { json(res, 404, { error: 'not found' }); return true; }
    if (got.length !== want.length || !timingSafeEqual(got, want)) { json(res, 401, { error: 'key needed' }); return true; }
    if (step === 'pending' && req.method === 'GET') { json(res, 200, { lines: (await lines()).filter((l) => l.status === 'pending') }); return true; }
    const id = step.slice('pending/'.length);
    if (req.method !== 'POST' || !id) { json(res, 404, { error: 'not found' }); return true; }
    let body;
    try { body = JSON.parse((await readText(req)) || '{}'); } catch { json(res, 400, { error: 'bad body' }); return true; }
    const line = (await lines()).find((l) => l.id === id);
    if (!line) { json(res, 404, { error: 'no such line' }); return true; }
    if (body.status !== 'done' && body.status !== 'rejected') { json(res, 400, { error: 'status must be done or rejected' }); return true; }
    if (line.status !== 'pending') { json(res, 409, { error: 'already ' + line.status }); return true; }
    await appendFile(file, JSON.stringify({ mark: id, status: body.status, time: new Date().toISOString() }) + '\n');
    json(res, 200, { id, status: body.status });
    return true;
  };

  return async function handle(req, res, path) {
    if (!path.startsWith('/api/phone/')) return false;
    const step = path.slice('/api/phone/'.length);
    if (step === 'pending' || step.startsWith('pending/')) return admin(req, res, step);
    if (!token || req.method !== 'POST' || !['voice', 'name', 'amount', 'confirm'].includes(step)) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"error":"not found"}'); return true; }
    let form;
    try { form = await readForm(req); } catch { res.writeHead(413); res.end(); return true; }
    const want = Buffer.from(twilioSignature(token, (publicUrl || `https://${req.headers.host}`) + req.url, form));
    const got = Buffer.from(String(req.headers['x-twilio-signature'] ?? ''));
    if (want.length !== got.length || !timingSafeEqual(want, got)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('bad signature'); return true; }
    const grp = groups[form.To];
    if (!grp || !Array.isArray(grp.members) || !grp.members.length) { xml(res, '<Reject reason="rejected"/>'); return true; }
    const lang = LOCALE[grp.lang] ? grp.lang : 'en';
    const say = (k, o = {}) => `<Say language="${LOCALE[lang]}" voice="${VOICE[lang]}">${esc(fill(W[k][lang], o))}</Say>`;
    const gather = (action, prompt) => `<Gather input="speech" language="${LOCALE[lang]}" ${model ? `speechModel="${esc(model)}" speechTimeout="3"` : 'speechTimeout="auto"'} action="${esc(action)}" method="POST" actionOnEmptyResult="true">${prompt}</Gather>`;
    const q = new URL(req.url, 'http://x').searchParams;
    const heard = form.SpeechResult ?? '';
    const tries = Number(q.get('t') ?? 0);
    const retry = (self, key) => (tries >= 2 ? say('bye') + '<Hangup/>' : gather(`/api/phone/${self}?${q.get('m') ? 'm=' + q.get('m') + '&' : ''}${q.get('a') ? 'a=' + q.get('a') + '&' : ''}t=${tries + 1}`, say(key)));

    if (step === 'voice') { xml(res, gather('/api/phone/name', say('hello', { g: grp.name ?? '' }))); return true; }
    if (step === 'name') {
      const i = memberFrom(heard, grp.members);
      xml(res, i < 0 ? retry('name', 'noName') : gather(`/api/phone/amount?m=${i}`, say('amount', { n: grp.members[i] })));
      return true;
    }
    const m = Number(q.get('m'));
    if (!Number.isInteger(m) || !grp.members[m]) { xml(res, say('bye') + '<Hangup/>'); return true; }
    if (step === 'amount') {
      const a = amountFrom(heard);
      xml(res, a === null ? retry('amount', 'noAmount') : gather(`/api/phone/confirm?m=${m}&a=${a}`, say('confirm', { n: grp.members[m], a })));
      return true;
    }
    const a = Number(q.get('a'));
    if (!Number.isInteger(a) || a <= 0 || a > 100000) { xml(res, say('bye') + '<Hangup/>'); return true; }
    if (YES.test(heard) && !NO.test(heard)) {
      const key = `${form.CallSid}:${m}`;
      if (!seen.has(key)) {
        seen.add(key);
        await mkdir(dir, { recursive: true });
        await appendFile(file, JSON.stringify({ id: randomUUID(), time: new Date().toISOString(), group: grp.name ?? '', member: grp.members[m], savings: a, callSid: form.CallSid ?? '', heard, status: 'pending' }) + '\n');
      }
      xml(res, say('done') + '<Hangup/>');
    } else if (NO.test(heard)) xml(res, gather(`/api/phone/amount?m=${m}`, say('amount', { n: grp.members[m] })));
    else xml(res, retry('confirm', 'askYes'));
    return true;
  };
}
