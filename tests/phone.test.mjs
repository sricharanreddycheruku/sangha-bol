import { afterEach, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { amountFrom, makePhone, memberFrom, twilioSignature } from '../phone.mjs';

let server;
afterEach(() => new Promise((r) => (server ? server.close(r) : r())));
const TO = '+15550001111';
const groups = (lang = 'te') => JSON.stringify({ [TO]: { name: 'Sangha', lang, members: ['Lakshmi Devi', 'Sita'] } });

async function start(env) {
  const dir = await mkdtemp(join(tmpdir(), 'phone-'));
  const phone = makePhone({ env, dir });
  server = createServer(async (req, res) => { if (!(await phone(req, res, new URL(req.url, 'http://x').pathname))) { res.writeHead(404); res.end('no'); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${server.address().port}`, dir };
}
// signed the way Twilio signs, against the URL it called
const hook = (base, path, form, headers = {}) => {
  const f = { To: TO, CallSid: 'CA1', ...form };
  const sig = twilioSignature('secret', base.replace('http://', 'https://') + path, f);
  return fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': sig, ...headers }, body: new URLSearchParams(f) });
};
const ENV = { TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'secret', PHONE_GROUPS: groups() };

async function spoken(base, name = 'Sita', a = 500, sid = 'CA9') {
  await hook(base, '/api/phone/confirm?m=1&a=' + a, { SpeechResult: 'yes', CallSid: sid });
}
const auth = { Authorization: 'Bearer adminkey' };

describe('pending lines for the secretary', () => {
  it('are off without an admin key and need the key otherwise', async () => {
    let { base } = await start(ENV);
    expect((await fetch(base + '/api/phone/pending')).status).toBe(404);
    ({ base } = await start({ ...ENV, PHONE_ADMIN_TOKEN: 'adminkey' }));
    expect((await fetch(base + '/api/phone/pending')).status).toBe(401);
    expect((await fetch(base + '/api/phone/pending', { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await fetch(base + '/api/phone/pending', { headers: auth })).status).toBe(200);
  });

  it('list what was said, and marking one done or rejected removes it and cannot repeat', async () => {
    const { base } = await start({ ...ENV, PHONE_ADMIN_TOKEN: 'adminkey', PHONE_GROUPS: groups('en') });
    await spoken(base, 'Sita', 500, 'CA1');
    await spoken(base, 'Sita', 200, 'CA2');
    const got = await (await fetch(base + '/api/phone/pending', { headers: auth })).json();
    expect(got.lines.map((l) => [l.member, l.savings, l.status])).toEqual([['Sita', 500, 'pending'], ['Sita', 200, 'pending']]);
    const [a, b] = got.lines;
    const mark = (id, status) => fetch(base + '/api/phone/pending/' + id, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
    expect((await mark(a.id, 'done')).status).toBe(200);
    expect((await mark(a.id, 'rejected')).status).toBe(409);
    expect((await mark(b.id, 'maybe')).status).toBe(400);
    expect((await mark('nope', 'done')).status).toBe(404);
    expect((await mark(b.id, 'rejected')).status).toBe(200);
    expect((await (await fetch(base + '/api/phone/pending', { headers: auth })).json()).lines).toEqual([]);
  });
});

describe('phone line', () => {
  it('is off without Twilio settings', async () => {
    const { base } = await start({});
    expect((await hook(base, '/api/phone/voice', {})).status).toBe(404);
    const b = await start({ PHONE_GROUPS: groups() });
    expect((await hook(b.base, '/api/phone/voice', {})).status).toBe(404);
    const c = await start({ TWILIO_ACCOUNT_SID: 'ACtest', PHONE_GROUPS: groups() });
    expect((await hook(c.base, '/api/phone/voice', {})).status).toBe(404);
  });

  it('answers with TwiML: text/xml, Gather speech in the group language', async () => {
    const { base } = await start(ENV);
    const r = await hook(base, '/api/phone/voice', {});
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('text/xml; charset=utf-8');
    const x = await r.text();
    expect(x).toContain('<Gather input="speech" language="te-IN"');
    expect(x).toContain('action="/api/phone/name"');
    expect(x).toContain('<Say language="te-IN"');
  });

  it('runs one turn: name, amount, read-back, yes, then a pending entry only', async () => {
    const { base, dir } = await start({ ...ENV, PHONE_GROUPS: groups('en') });
    let x = await (await hook(base, '/api/phone/name', { SpeechResult: 'I am Sita' })).text();
    expect(x).toContain('action="/api/phone/amount?m=1"');
    x = await (await hook(base, '/api/phone/amount?m=1', { SpeechResult: '500 rupees' })).text();
    expect(x).toContain('savings 500 rupees');
    expect(x).toContain('action="/api/phone/confirm?m=1&amp;a=500"');
    // nothing is stored before a yes
    await expect(readFile(join(dir, 'pending.jsonl'), 'utf8')).rejects.toThrow();
    x = await (await hook(base, '/api/phone/confirm?m=1&a=500', { SpeechResult: 'yes' })).text();
    expect(x).toContain('<Hangup/>');
    const line = JSON.parse((await readFile(join(dir, 'pending.jsonl'), 'utf8')).trim());
    expect(line).toMatchObject({ member: 'Sita', savings: 500, status: 'pending', callSid: 'CA1' });
    // a repeated webhook for the same call does not add a second entry
    await hook(base, '/api/phone/confirm?m=1&a=500', { SpeechResult: 'yes' });
    expect((await readFile(join(dir, 'pending.jsonl'), 'utf8')).trim().split('\n')).toHaveLength(1);
  });

  it('a no asks the amount again and saves nothing; unclear speech re-asks then hangs up', async () => {
    const { base, dir } = await start({ ...ENV, PHONE_GROUPS: groups('hi') });
    let x = await (await hook(base, '/api/phone/confirm?m=0&a=300', { SpeechResult: 'नहीं' })).text();
    expect(x).toContain('action="/api/phone/amount?m=0"');
    await expect(readFile(join(dir, 'pending.jsonl'), 'utf8')).rejects.toThrow();
    x = await (await hook(base, '/api/phone/name?t=2', { SpeechResult: 'zzz' })).text();
    expect(x).toContain('<Hangup/>');
  });

  it('rejects calls to a number with no group', async () => {
    const { base } = await start(ENV);
    const r = await hook(base, '/api/phone/voice', { To: '+19999999999' });
    expect(await r.text()).toContain('<Reject');
  });

  it('checks the Twilio signature on every call', async () => {
    const { base } = await start({ ...ENV, TWILIO_AUTH_TOKEN: 'secret', PHONE_PUBLIC_URL: 'https://example.test' });
    const form = { To: TO, CallSid: 'CA1', SpeechResult: 'Sita' };
    const body = new URLSearchParams(form);
    const url = '/api/phone/name';
    const send = (sig) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(sig ? { 'X-Twilio-Signature': sig } : {}) }, body });
    expect((await send('')).status).toBe(403);
    expect((await send('AAAA')).status).toBe(403);
    expect((await send(twilioSignature('secret', 'https://example.test' + url, form))).status).toBe(200);
  });

  it('reads amounts and names', () => {
    expect(amountFrom('1,200 rupees')).toBe(1200);
    expect(amountFrom('five hundred')).toBe(500);
    expect(amountFrom('twenty five')).toBe(25);
    expect(amountFrom('hello')).toBeNull();
    expect(amountFrom('9999999')).toBeNull();
    expect(memberFrom('this is lakshmi', ['Lakshmi Devi', 'Sita'])).toBe(0);
    expect(memberFrom('', ['Sita'])).toBe(-1);
  });
});
