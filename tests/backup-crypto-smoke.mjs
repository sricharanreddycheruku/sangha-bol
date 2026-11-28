import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptBackup, decryptBackup, encryptedEnvelope, validPassphrase, MAX_PLAIN_BACKUP } from '../src/reports/backup-crypto.mjs';
const pass = 'a distinct long passphrase';
const data = JSON.stringify({ group: { name: 'సంఘం ₹100 हिंदी' }, log: [] });
test('encrypted backup round-trips Unicode, uses fresh randomness and conceals plaintext', async () => {
  const one = await encryptBackup(data, pass), two = await encryptBackup(data, pass);
  const a = encryptedEnvelope(one), b = encryptedEnvelope(two);
  assert.notEqual(a.salt, b.salt); assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ciphertext, b.ciphertext);
  assert.equal(one.includes('సంఘం'), false);
  assert.equal(one.includes(pass), false);
  assert.equal(await decryptBackup(a, pass), data);
  assert.equal(encryptedEnvelope(data), null);
});
test('rejects a wrong password, authenticated ciphertext tampering and unsupported parameters', async () => {
  const envelope = encryptedEnvelope(await encryptBackup(data, pass));
  await assert.rejects(decryptBackup(envelope, 'different password'));
  const buf = Buffer.from(envelope.ciphertext, 'base64'); buf[0] ^= 1;
  await assert.rejects(decryptBackup({ ...envelope, ciphertext: buf.toString('base64') }, pass));
  for (const patch of [{ iterations: 1 }, { iterations: 1e9 }, { version: 2 }, { iv: 'AA==' }, { salt: '***' }, { ciphertext: '' }]) {
    assert.throws(() => encryptedEnvelope(JSON.stringify({ ...envelope, ...patch })));
  }
});
test('bounded passphrase and file input reject excessive or empty values before cryptography', async () => {
  assert.equal(validPassphrase('123'), false);
  assert.equal(validPassphrase(' '.repeat(12)), false);
  assert.equal(validPassphrase('a'.repeat(1025)), false);
  await assert.rejects(encryptBackup(data, 'short'));
  await assert.rejects(encryptBackup('a'.repeat(MAX_PLAIN_BACKUP + 1), pass));
});
