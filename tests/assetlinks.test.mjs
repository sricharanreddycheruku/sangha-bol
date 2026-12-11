import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { makeHandler } from '../server.mjs';

let srv, base;

beforeAll(async () => {
  srv = createServer(makeHandler({ root: 'public', apiOpts: { key: '', geminiKey: '' } }));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
afterAll(() => new Promise((r) => srv.close(r)));

it('serves the Android app link file as JSON', async () => {
  const res = await fetch(base + '/.well-known/assetlinks.json');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/json');
  const [entry] = await res.json();
  expect(entry.target.namespace).toBe('android_app');
  expect(entry.target.package_name).toBe('app.sanghabol.twa');
  expect(entry.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

it('keeps the app package id in step with the Android project', () => {
  const gradle = readFileSync('android/app/build.gradle', 'utf8');
  expect(gradle).toContain("applicationId 'app.sanghabol.twa'");
});
