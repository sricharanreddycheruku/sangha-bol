import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { makeApi, validateParse, readContext, VOICES, LOCALE } from '../api.mjs';

const KEY = 'sk_test_secret_1234';
let server;

// one in-process server per test, with Sarvam replaced by a fake; no Gemini unless a test gives a key
async function start(opts) {
  const api = makeApi({ geminiKey: '', ...opts });
  server = createServer(async (req, res) => {
    if (!(await api(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${server.address().port}`;
}
afterEach(() => new Promise((r) => (server ? server.close(r) : r())));

const post = (base, path, body, headers = {}) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
});
const fakeJson = (obj, status = 200) => vi.fn(async () => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } }));

describe('/api/caps', () => {
  it('says phone only when the phone review list is served, and never shows its token', async () => {
    let base = await start({ key: '', phoneAdmin: '' });
    expect((await (await fetch(base + '/api/caps')).json()).phone).toBeUndefined();
    await new Promise((r) => server.close(r));
    base = await start({ key: '', phoneAdmin: 'admin_secret_9876' });
    const txt = await (await fetch(base + '/api/caps')).text();
    expect(JSON.parse(txt).phone).toBe(true);
    expect(txt).not.toContain('admin_secret_9876');
  });
  it('says off without a key and on with one, and never shows the key', async () => {
    let base = await start({ key: '' });
    expect(await (await fetch(base + '/api/caps')).json()).toEqual({ sarvam: false, voices: [], parse: null });
    await new Promise((r) => server.close(r));
    base = await start({ key: KEY });
    const txt = await (await fetch(base + '/api/caps')).text();
    expect(JSON.parse(txt).sarvam).toBe(true);
    expect(txt).not.toContain(KEY);
  });
  it('answers 503 on the voice routes when there is no key', async () => {
    const base = await start({ key: '' });
    const r = await post(base, '/api/tts', { text: 'hi', lang: 'te' });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toBeTruthy();
  });
});

describe('/api/tts', () => {
  it('sends the key only to Sarvam and returns mp3 bytes', async () => {
    const f = fakeJson({ audios: [Buffer.from('ID3fake').toString('base64')] });
    const base = await start({ key: KEY, fetch: f });
    const r = await post(base, '/api/tts', { text: 'మళ్ళీ చెప్పండి', lang: 'te', voice: 'ishita' });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('audio/mpeg');
    expect(Buffer.from(await r.arrayBuffer()).toString()).toBe('ID3fake');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://api.sarvam.ai/text-to-speech');
    expect(init.headers['api-subscription-key']).toBe(KEY);
    const sent = JSON.parse(init.body);
    expect(sent).toMatchObject({ language_code: 'te-IN', speaker: 'ishita', model: 'bulbul:v3', output_audio_codec: 'mp3' });
  });
  it('maps each app language to its locale and keeps unknown voices to the default', async () => {
    const f = fakeJson({ audios: ['AA=='] });
    const base = await start({ key: KEY, fetch: f });
    for (const [lang, code] of [['te', 'te-IN'], ['hi', 'hi-IN'], ['en', 'en-IN']]) {
      await post(base, '/api/tts', { text: 'x', lang, voice: 'nobody' });
      const sent = JSON.parse(f.mock.calls.at(-1)[1].body);
      expect(sent.language_code).toBe(code);
      expect(sent.speaker).toBe(VOICES[0]);
    }
    expect((await post(base, '/api/tts', { text: 'x', lang: 'fr' })).status).toBe(400);
  });
  it('turns an upstream error into a plain JSON error without its body or the key', async () => {
    const f = fakeJson({ error: { message: 'bad key ' + KEY } }, 500);
    const base = await start({ key: KEY, fetch: f });
    const r = await post(base, '/api/tts', { text: 'x', lang: 'en' });
    expect(r.status).toBe(502);
    const txt = await r.text();
    expect(txt).not.toContain(KEY);
    expect(JSON.parse(txt)).toEqual({ error: 'upstream error' });
  });
  it('reports a timeout or unreachable Sarvam as 504', async () => {
    const f = vi.fn(async () => { throw Object.assign(new Error('t'), { name: 'TimeoutError' }); });
    const base = await start({ key: KEY, fetch: f });
    const r = await post(base, '/api/tts', { text: 'x', lang: 'en' });
    expect(r.status).toBe(504);
    expect((await r.json()).error).toBe('timeout');
  });
});

describe('limits', () => {
  it('refuses a body over the size limit with 413', async () => {
    const f = fakeJson({ transcript: 'x' });
    const base = await start({ key: KEY, fetch: f });
    const r = await post(base, '/api/parse', { text: 'x'.repeat(20000), lang: 'te' });
    expect(r.status).toBe(413);
    expect(f).not.toHaveBeenCalled();
  });
  it('limits requests per address with 429', async () => {
    const f = fakeJson({ audios: ['AA=='] });
    const base = await start({ key: KEY, fetch: f, perMinute: 3 });
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await post(base, '/api/tts', { text: 'x', lang: 'en' })).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
  });
  it('refuses GET on post routes, bad JSON and unknown routes', async () => {
    const base = await start({ key: KEY, fetch: fakeJson({}) });
    expect((await fetch(base + '/api/tts')).status).toBe(405);
    expect((await post(base, '/api/tts', '{nope')).status).toBe(400);
    expect((await post(base, '/api/nothing', {})).status).toBe(404);
    expect((await post(base, '/api/__proto__', {})).status).toBe(404);
  });
});

describe('/api/stt', () => {
  it('forwards the audio with the app language and returns the transcript', async () => {
    const f = fakeJson({ transcript: 'లక్ష్మి పొదుపు వంద', language_code: 'te-IN' });
    const base = await start({ key: KEY, fetch: f });
    const r = await post(base, '/api/stt', { lang: 'te', mime: 'audio/webm;codecs=opus', audio: Buffer.from('webmdata').toString('base64'), keyterms: ['Lakshmi', 'Padma'] });
    expect(await r.json()).toEqual({ transcript: 'లక్ష్మి పొదుపు వంద' });
    const form = f.mock.calls[0][1].body;
    expect(form.get('language_code')).toBe('te-IN');
    expect(form.get('model')).toBe('saaras:v4');
    expect(form.get('mode')).toBe('codemix');
    expect(JSON.parse(form.get('keyterms'))).toEqual(['Lakshmi', 'Padma']);
    expect(Buffer.from(await form.get('file').arrayBuffer()).toString()).toBe('webmdata');
  });
});

describe('/api/parse validation', () => {
  const members = ['Lakshmi', 'Padma Rani'];
  const F = ['savings', 'instalment', 'interest', 'fine'];
  it('keeps known fields, whole amounts and listed names', () => {
    expect(validateParse({ member: 'padma rani', savings: 200, instalment: '500', fine: null }, F, members))
      .toEqual({ member: 'Padma Rani', values: { savings: 200, instalment: 500 } });
  });
  it('rejects unknown fields', () => expect(validateParse({ savings: 100, loan: 5000 }, F, members)).toBeNull());
  it('rejects bad numbers', () => {
    for (const v of [-5, 10.5, 9999999, 'two hundred', true, NaN]) expect(validateParse({ savings: v }, F, members)).toBeNull();
  });
  it('rejects unknown members', () => expect(validateParse({ member: 'Saraswathi', savings: 100 }, F, members)).toBeNull());
  it('rejects arrays and non-objects', () => {
    expect(validateParse([1], F, members)).toBeNull();
    expect(validateParse('x', F, members)).toBeNull();
  });
  it('route: reads fenced JSON from the model and refuses an unknown member with 422', async () => {
    const reply = (content) => fakeJson({ choices: [{ message: { content } }] });
    let f = reply('```json\n{"member":"Lakshmi","savings":200,"instalment":null}\n```');
    let base = await start({ key: KEY, fetch: f });
    const ok = await post(base, '/api/parse', { text: 'lakshmi rendu vandalu', lang: 'te', fields: F, members });
    expect(await ok.json()).toEqual({ member: 'Lakshmi', values: { savings: 200 }, via: 'sarvam' });
    const init = f.mock.calls[0][1];
    expect(init.headers.Authorization).toBe('Bearer ' + KEY);
    expect(JSON.parse(init.body).messages[0].content).toContain('Padma Rani');
    await new Promise((r) => server.close(r));
    f = reply('{"member":"Saraswathi","savings":200}');
    base = await start({ key: KEY, fetch: f });
    expect((await post(base, '/api/parse', { text: 'x', lang: 'te', members })).status).toBe(422);
  });
});

describe('/api/parse with what is on screen', () => {
  const members = ['Lakshmi', 'Padma'];
  const F = ['savings', 'instalment', 'interest', 'fine'];
  it('keeps an intent from the list only', () => {
    expect(validateParse({ intent: 'no', instalment: 400 }, F, members)).toEqual({ member: null, values: { instalment: 400 }, intent: 'no' });
    expect(validateParse({ intent: 'save' }, F, members)).toBeNull();
  });
  it('roll call: names from the list only, never in both lists, no amounts', () => {
    expect(validateParse({ present: ['padma'], absent: [] }, F, members, 'rollcall')).toEqual({ member: null, values: {}, present: ['Padma'] });
    expect(validateParse({ present: ['Rani'] }, F, members, 'rollcall')).toBeNull();
    expect(validateParse({ present: ['Padma'], absent: ['Padma'] }, F, members, 'rollcall')).toBeNull();
    expect(validateParse({ savings: 100 }, F, members, 'rollcall')).toBeNull();
  });
  it('loan: amount and months as whole numbers, purpose from the list or left out', () => {
    expect(validateParse({ member: 'Lakshmi', amount: 10000, months: '10', purpose: 'Buffalo' }, F, members, 'loan'))
      .toEqual({ member: 'Lakshmi', values: {}, amount: 10000, months: 10, purpose: 'buffalo' });
    expect(validateParse({ amount: 10000, purpose: 'house' }, F, members, 'loan')).toEqual({ member: null, values: {}, amount: 10000 });
    expect(validateParse({ amount: 0 }, F, members, 'loan')).toBeNull();
    expect(validateParse({ months: 500 }, F, members, 'loan')).toBeNull();
    expect(validateParse({ instalment: 400 }, F, members, 'loan')).toBeNull();
  });
  it('context keeps known keys, whole amounts and listed names only', () => {
    expect(readContext({ mode: 'turn', shown: { instalment: 500, loan: 9, fine: -1 }, due: { savings: '100' }, member: 'padma', stage: 'confirm' }, members))
      .toEqual({ mode: 'turn', shown: { instalment: 500 }, due: { savings: 100 }, member: 'Padma', confirm: true });
    expect(readContext({ mode: 'x', member: 'Rani' }, members)).toEqual({ mode: 'turn', shown: {}, due: {}, member: null, confirm: false });
  });
  it('route: the read-back goes into the prompt and the answer is checked for the mode', async () => {
    const f = fakeJson({ choices: [{ message: { content: '{"member":"Padma","instalment":400,"savings":null,"intent":null}' } }] });
    const base = await start({ key: KEY, fetch: f });
    const r = await post(base, '/api/parse', { text: 'padma vaayida 500 kaadu 400', lang: 'te', fields: F, members, mode: 'turn', shown: { instalment: 500, savings: 100 }, member: 'Padma', stage: 'confirm' });
    expect(await r.json()).toEqual({ member: 'Padma', values: { instalment: 400 }, via: 'sarvam' });
    const sys = JSON.parse(f.mock.calls[0][1].body).messages[0].content;
    expect(sys).toContain('{"savings":100,"instalment":500}');
    expect(sys).toContain('FINAL');
    expect(sys).toContain('Never use a denied figure as paid');
    const r2 = await post(base, '/api/parse', { text: 'padma vachindi', lang: 'te', members, mode: 'rollcall' });
    expect(r2.status).toBe(422);
  });
});

describe('/api/parse with Gemini', () => {
  const GKEY = 'gm_test_secret_5678';
  const body = { text: 'vaayida 500 kaadu 400', lang: 'te', members: ['Lakshmi'], mode: 'turn', stage: 'confirm', shown: { instalment: 500 } };
  const gem = (text) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const chat = (content) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  it('asks Sarvam chat first when both keys are set, and says so in caps', async () => {
    const fetchMock = vi.fn(async () => chat('{"instalment":400}'));
    const base = await start({ key: KEY, geminiKey: GKEY, fetch: fetchMock });
    const caps = await (await fetch(base + '/api/caps')).text();
    expect(JSON.parse(caps).parse).toBe('sarvam');
    expect(caps).not.toContain(GKEY);
    expect(await (await post(base, '/api/parse', body)).json()).toEqual({ member: null, values: { instalment: 400 }, via: 'sarvam' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('api.sarvam.ai');
  });
  it('falls back to Gemini, with its key only in its header, when Sarvam fails or answers badly', async () => {
    for (const first of [new Response('x', { status: 500 }), chat('{"loan":7}'), chat('{}')]) {
      const fetchMock = vi.fn(async (url) => (String(url).includes('googleapis') ? gem('{"instalment":400}') : first));
      const base = await start({ key: KEY, geminiKey: GKEY, fetch: fetchMock });
      expect(await (await post(base, '/api/parse', body)).json()).toEqual({ member: null, values: { instalment: 400 }, via: 'gemini' });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const [url, init] = fetchMock.mock.calls[1];
      expect(url).toContain('generativelanguage.googleapis.com');
      expect(url).not.toContain(GKEY);
      expect(init.headers['x-goog-api-key']).toBe(GKEY);
      const sent = JSON.parse(init.body);
      expect(sent.generationConfig.responseMimeType).toBe('application/json');
      expect(sent.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'minimal' });
      expect(sent.systemInstruction.parts[0].text).toContain('{"instalment":500}');
      await new Promise((r) => server.close(r));
      server = null;
    }
  });
  it('with only the Gemini key, parse, listening and the voice all go to Gemini', async () => {
    const base = await start({ key: '', geminiKey: GKEY, fetch: vi.fn(async () => gem('{"instalment":400}')) });
    expect(await (await fetch(base + '/api/caps')).json()).toEqual({ sarvam: false, voices: [], parse: 'gemini', stt: 'gemini', tts: 'gemini' });
    expect((await post(base, '/api/parse', body)).status).toBe(200);
    // this fake answers text, not audio, so the voice route reports an upstream problem rather than "off"
    expect((await post(base, '/api/tts', { text: 'a', lang: 'te' })).status).toBe(502);
  });

  it.each(['{"instalment":', '', '{}'])('rejects an unusable Gemini reply (%j)', async (reply) => {
    const base = await start({ key: '', geminiKey: GKEY, fetch: async () => gem(reply) });
    const r = await post(base, '/api/parse', body);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: 'unreadable' });
  });

  it('shares a deadline across a stalled Sarvam body and slow Gemini fallback', async () => {
    const signals = [];
    const never = new Promise(() => {});
    const upstream = vi.fn(async (url, { signal }) => {
      signals.push(signal);
      return url.includes('googleapis') ? { ok: true, json: () => never } : never;
    });
    const base = await start({ key: KEY, geminiKey: GKEY, fetch: upstream });
    const started = performance.now();
    const r = await post(base, '/api/parse', body);
    expect(r.status).toBe(504);
    expect(await r.json()).toEqual({ error: 'timeout' });
    expect(performance.now() - started).toBeLessThan(5600);
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  }, 9000);
  it('returns 504 on /api/parse timeout without holding the screen over the budget', async () => {
    const slow = vi.fn((_url, init) => new Promise((_res, rej) => {
      init?.signal?.addEventListener('abort', () => rej(Object.assign(new Error('timeout'), { name: 'TimeoutError' })));
    }));
    const base = await start({ key: '', geminiKey: GKEY, parseTimeoutMs: 80, fetch: slow });
    const t0 = Date.now();
    const r = await post(base, '/api/parse', body);
    expect(r.status).toBe(504);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect((await r.json()).error).toBe('timeout');
  });
  it('returns 422 on bad JSON or empty reply from Gemini without fallback key', async () => {
    for (const bad of [
      new Response('not json at all', { status: 200 }),
      gem('not json'),
      gem(''),
      new Response(JSON.stringify({ candidates: [] }), { status: 200 }),
    ]) {
      const base = await start({ key: '', geminiKey: GKEY, fetch: vi.fn(async () => bad) });
      const r = await post(base, '/api/parse', body);
      expect([422, 502]).toContain(r.status);
      await new Promise((r2) => server.close(r2));
      server = null;
    }
  });
  it('handles mid-sentence member name switches in Gemini prompt and validation', async () => {
    const fetchMock = vi.fn(async () => gem('{"member":"Lakshmi","savings":200}'));
    const base = await start({ key: '', geminiKey: GKEY, fetch: fetchMock });
    const r = await post(base, '/api/parse', {
      text: 'Padma kaadu Lakshmi podupu 200', lang: 'te', members: ['Padma', 'Lakshmi'], mode: 'turn', member: 'Padma',
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ member: 'Lakshmi', values: { savings: 200 }, via: 'gemini' });
    const sys = JSON.parse(fetchMock.mock.calls[0][1].body).systemInstruction.parts[0].text;
    expect(sys).toContain('switches names mid-sentence');
  });
});

describe('language codes', () => {
  const CODES = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN', bn: 'bn-IN', mr: 'mr-IN', ta: 'ta-IN', kn: 'kn-IN', od: 'od-IN', ml: 'ml-IN', gu: 'gu-IN' };
  it('maps all ten app languages to Sarvam locales', () => expect(LOCALE).toEqual(CODES));
  for (const [lang, code] of Object.entries(CODES)) {
    it(`stt and tts send ${code} for ${lang}`, async () => {
      const f = fakeJson({ transcript: 'x', audios: ['AA=='] });
      const base = await start({ key: KEY, fetch: f });
      await post(base, '/api/stt', { lang, mime: 'audio/webm', audio: Buffer.from('a').toString('base64') });
      expect(f.mock.calls[0][1].body.get('language_code')).toBe(code);
      expect(f.mock.calls[0][1].body.get('mode')).toBe('codemix');
      await post(base, '/api/tts', { lang, text: 'hello' });
      expect(JSON.parse(f.mock.calls[1][1].body).language_code).toBe(code);
    });
  }
});
