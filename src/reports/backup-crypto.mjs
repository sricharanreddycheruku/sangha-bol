// Offline, versioned encrypted backup. No password or derived key is stored.
// PBKDF2-HMAC-SHA256 work factor: OWASP Password Storage Cheat Sheet.
// AES-GCM uses a fresh 16-byte salt, 12-byte IV and 128-bit authentication tag.
const FORMAT = 'sangha-bol-encrypted';
const VERSION = 1;
const ITERATIONS = 600000;
export const MAX_PLAIN_BACKUP = 8 * 1024 * 1024;
export const MAX_ENCRYPTED_BACKUP = Math.ceil((MAX_PLAIN_BACKUP + 16) / 3) * 4 + 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const bytes = text => encoder.encode(text);
const aad = bytes(FORMAT + ':' + VERSION + ':PBKDF2-SHA256:' + ITERATIONS + ':AES-256-GCM');

export const validPassphrase = value => typeof value === 'string' && [...value].length >= 12 && bytes(value).length <= 1024 && value.trim().length > 0;
function base64(data) {
  let out = '';
  for (let i = 0; i < data.length; i += 0x8000) out += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(out);
}
function unbase64(text, min, max) {
  if (typeof text !== 'string' || text.length > Math.ceil(max / 3) * 4 || text.length % 4 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new Error('Invalid encrypted backup');
  const data = Uint8Array.from(atob(text), c => c.charCodeAt(0));
  if (data.length < min || data.length > max || base64(data) !== text) throw new Error('Invalid encrypted backup');
  return data;
}
async function derive(passphrase, salt, usage) {
  if (!validPassphrase(passphrase)) throw new Error('Invalid passphrase');
  const material = await crypto.subtle.importKey('raw', bytes(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
    material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}
export async function encryptBackup(text, passphrase) {
  const plain = bytes(text);
  if (plain.length > MAX_PLAIN_BACKUP) throw new Error('Backup too large');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  try {
    const key = await derive(passphrase, salt, 'encrypt');
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, plain));
    return JSON.stringify({ format: FORMAT, version: VERSION, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS,
      cipher: 'AES-256-GCM', salt: base64(salt), iv: base64(iv), ciphertext: base64(cipher) });
  } finally { plain.fill(0); }
}
/** Return null for legacy JSON, reject malformed or unsupported encrypted files. */
export function encryptedEnvelope(text) {
  if (typeof text !== 'string' || text.length > MAX_ENCRYPTED_BACKUP) throw new Error('Backup too large');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Invalid backup'); }
  if (data?.format !== FORMAT) return null;
  if (!data || Object.keys(data).length !== 8 || data.version !== VERSION || data.kdf !== 'PBKDF2-SHA256' ||
      data.iterations !== ITERATIONS || data.cipher !== 'AES-256-GCM') throw new Error('Unsupported encrypted backup');
  // Check all sizes before spending any time on password derivation.
  unbase64(data.salt, 16, 16);
  unbase64(data.iv, 12, 12);
  unbase64(data.ciphertext, 16, MAX_PLAIN_BACKUP + 16);
  return data;
}
export async function decryptBackup(envelope, passphrase) {
  // Revalidate caller-provided objects; never allow unbounded KDF parameters.
  const data = encryptedEnvelope(JSON.stringify(envelope));
  if (!data) throw new Error('Invalid encrypted backup');
  const salt = unbase64(data.salt, 16, 16), iv = unbase64(data.iv, 12, 12);
  const cipher = unbase64(data.ciphertext, 16, MAX_PLAIN_BACKUP + 16);
  let plain;
  try {
    const key = await derive(passphrase, salt, 'decrypt');
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, key, cipher));
    return decoder.decode(plain);
  } finally { plain?.fill(0); }
}
