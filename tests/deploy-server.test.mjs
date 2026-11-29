import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { groupDigest, seal } from '../src/chain.ts';

let child, data, origin;

beforeAll(async () => {
  data = await mkdtemp(join(tmpdir(), 'sangha-server-'));
  child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '0', SYNC_DIR: data, RENDER: '', SARVAM_API_KEY: '', GEMINI_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  origin = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (status) => reject(new Error('Server exited with status ' + status)));
    child.stdout.once('data', (out) => {
      const port = /port (\d+)/.exec(out.toString())?.[1];
      if (port) resolve('http://127.0.0.1:' + port);
      else reject(new Error('Server did not report its port'));
    });
  });
});

afterAll(async () => {
  if (child && child.exitCode === null) await new Promise((resolve) => {
    child.once('exit', resolve);
    child.kill();
  });
  if (data) {
    for (const file of await readdir(data)) await unlink(join(data, file));
    await rmdir(data);
  }
});

it('sends security headers on health and keyless capabilities', async () => {
  const health = await fetch(origin + '/healthz');
  expect(await health.text()).toBe('ok');
  const caps = await fetch(origin + '/api/caps');
  expect(await caps.json()).toEqual({ sarvam: false, voices: [], parse: null });
  for (const response of [health, caps]) {
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toContain("connect-src 'self'");
  }
});

it('syncs through the running server and rejects an oversized API request', async () => {
  const url = origin + '/api/sync/sangha-test';
  const token = 'example-sync-token-012345';
  const code = '067123';
  const group = {
    name: 'Deployment test', lang: 'te', savingsAmount: 100, rate: 0.01, absenceFine: 10,
    members: [{ id: 'm1', name: 'Padma', code: '1', openingSavings: 0, openingLoan: 0, instalment: 0 }],
  };
  const entry = await seal([], {
    id: 'start', meetingId: 'meeting', time: '2026-11-28T06:00:00Z', type: 'start', member: null,
    values: { date: '2026-11-28', groupHash: await groupDigest(group) },
    alternatives: [], chosenText: '', mode: 'keypad', corrects: null,
  });
  const backup = { group, log: [entry] };
  const put = await fetch(url, { method: 'PUT', body: JSON.stringify({ token, code, backup }) });
  expect(put.status).toBe(200);
  const get = await fetch(url + '?token=' + token, { headers: { 'X-Group-Code': code } });
  expect(get.status).toBe(200);
  expect((await get.json()).backup).toEqual(backup);
  const tooBig = await fetch(url, { method: 'PUT', body: 'x'.repeat(4 * 1024 * 1024 + 1) });
  expect(tooBig.status).toBe(413);
});

it('limits API requests by the actual connection on localhost', async () => {
  const hit = (id) => fetch(origin + '/api/caps', { method: 'HEAD', headers: { 'x-forwarded-for': '127.0.0.' + id } });
  let status = 200;
  for (let i = 0; i < 460 && status === 200; i++) status = (await hit(i % 250 + 1)).status;
  expect(status).toBe(429);
});
