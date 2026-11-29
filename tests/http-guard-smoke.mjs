import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { requestBudget, sameOriginRequest, clientAddress } from '../http-guard.mjs';
import { makeApi } from '../api.mjs';
test('forwarded IP is ignored by default and validated when trusted', () => {
  const req = { headers: { 'x-forwarded-for': '10.0.0.1, 192.0.2.1' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.equal(clientAddress(req), '127.0.0.1');
  assert.equal(clientAddress(req, true), '192.0.2.1');
  req.headers['x-forwarded-for'] = 'invalid';
  assert.equal(clientAddress(req, true), '127.0.0.1');
});
test('per-client, global, key-count and time-window limits are enforced', () => {
  let t = 0;
  const take = requestBudget({ perMinute: 2, globalPerMinute: 3, maxKeys: 2, now: () => t });
  assert.equal(take('a'), true);
  assert.equal(take('a'), true);
  assert.equal(take('a'), false);
  assert.equal(take('b'), true);
  assert.equal(take('c'), false);
  t = 60000; assert.equal(take('c'), true);
  const cap = requestBudget({ perMinute: 10, globalPerMinute: 10, maxKeys: 1 });
  assert.equal(cap('a'), true); assert.equal(cap('b'), false);
});
test('rejects cross-origin browser calls but permits same-origin and CLI clients', () => {
  const req = (headers) => ({ headers: { host: 'app.example', ...headers } });
  assert.equal(sameOriginRequest(req({})), true);
  assert.equal(sameOriginRequest(req({ origin: 'https://app.example', 'sec-fetch-site': 'same-origin' })), true);
  assert.equal(sameOriginRequest(req({ origin: 'https://other.example' })), false);
  assert.equal(sameOriginRequest(req({ 'sec-fetch-site': 'cross-site' })), false);
  assert.equal(sameOriginRequest(req({ origin: 'null' })), false);
});
test('AI HTTP proxy rejects invalid payloads and bounds concurrent upstream calls', async () => {
  let calls = 0, release, started;
  const began = new Promise((resolve) => { started = resolve; });
  const pending = new Promise((resolve) => { release = resolve; });
  const api = makeApi({ key: 'test-key', geminiKey: '', maxConcurrent: 1, fetch: async () => {
    calls++; started(); await pending; return new Response(JSON.stringify({ audios: ['AA=='] }));
  } });
  const server = createServer((req, res) => api(req, res, new URL(req.url, 'http://localhost').pathname));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/';
  const post = (name, body, headers = {}) => fetch(url + name, { method: 'POST', headers, body: JSON.stringify(body) });
  try {
    assert.equal((await post('tts', null)).status, 400);
    assert.equal((await post('tts', { text: 'hi', lang: 'constructor' })).status, 400);
    assert.equal((await post('stt', { lang: 'en', audio: '!!!' })).status, 400);
    assert.equal((await post('tts', { text: 'hi', lang: 'en' }, { origin: 'https://other.example' })).status, 403);
    assert.equal(calls, 0);
    const first = post('tts', { text: 'hi', lang: 'en' });
    await began;
    assert.equal((await post('tts', { text: 'hi', lang: 'en' })).status, 429);
    release();
    assert.equal((await first).status, 200);
    assert.equal((await post('tts', { text: 'hi', lang: 'en' })).status, 200);
    assert.equal(calls, 2);
  } finally { release(); await new Promise((resolve) => server.close(resolve)); }
});

test('Sarvam STT requests code-mixed text with the meeting language as hint', async () => {
  let calls = 0;
  const api = makeApi({ key: 'test-key', geminiKey: '', fetch: async (_url, options) => {
    calls++;
    assert.equal(options.body.get('model'), 'saaras:v4');
    assert.equal(options.body.get('mode'), 'codemix');
    assert.equal(options.body.get('language_code'), 'te-IN');
    return new Response(JSON.stringify({ transcript: 'పొదుపు 500 repayment 200' }));
  } });
  const server = createServer((req, res) => api(req, res, new URL(req.url, 'http://localhost').pathname));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/stt', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 'te', audio: 'AA==', mime: 'audio/webm' }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { transcript: 'పొదుపు 500 repayment 200' });
    assert.equal(calls, 1);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
