import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCloudConsent, CLOUD_KEY } from '../src/cloud-consent.mjs';
function fixture() {
  const map = new Map();
  const callbacks = [];
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v) };
  const events = { addEventListener: (type, fn) => callbacks.push(fn) };
  return { map, storage, events, change: () => callbacks.forEach(fn => fn({ key: CLOUD_KEY })) };
}
test('cloud consent defaults off, is stored per device and aborts previous requests when revoked', () => {
  const f = fixture(), c = createCloudConsent(() => f.storage, f.events);
  assert.equal(c.allowed(), false);
  assert.throws(() => c.signal(), { name: 'AbortError' });
  assert.equal(c.set(true), true);
  const signal = c.signal();
  assert.equal(f.map.get(CLOUD_KEY), 'yes');
  assert.equal(createCloudConsent(() => f.storage).allowed(), true);
  c.set(false);
  assert.equal(signal.aborted, true);
  assert.throws(() => c.signal(), { name: 'AbortError' });
});
test('another tab can revoke access before an upload and storage failure fails closed', () => {
  const f = fixture(), c = createCloudConsent(() => f.storage, f.events);
  c.set(true);
  const signal = c.signal();
  f.map.set(CLOUD_KEY, 'no');
  assert.throws(() => c.signal(), { name: 'AbortError' });
  assert.equal(signal.aborted, true);
  f.map.set(CLOUD_KEY, 'yes'); f.change();
  assert.equal(c.allowed(), true);
  f.storage.setItem = () => { throw new Error('storage full'); };
  assert.equal(c.set(false), false);
  assert.throws(() => c.signal(), { name: 'AbortError' });
});
