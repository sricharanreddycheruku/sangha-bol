// Records the fixed spoken prompts with a Sarvam voice into public/voice/<lang>/*.mp3, plus a manifest
// the app uses when the server has no key. Run by hand:
//   SARVAM_API_KEY=... node scripts/voice-clips.mjs [voice]
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const key = process.env.SARVAM_API_KEY;
if (!key) { console.error('Set SARVAM_API_KEY first.'); process.exit(1); }
const voice = process.argv[2] || 'priya';
const root = fileURLToPath(new URL('..', import.meta.url));
const LOCALE = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };

const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
const { say } = await vite.ssrLoadModule('/src/i18n.ts');
const { spoken } = await vite.ssrLoadModule('/src/speechtest/numwords.ts');
await vite.close();

// prompts that take no name or amount are the same every time, so a recording fits them exactly
const fixed = Object.values(say).filter((f) => typeof f === 'function' && f.length === 0).map((f) => f());
const manifest = {};
let bytes = 0;
for (const lang of Object.keys(LOCALE)) {
  manifest[lang] = {};
  await mkdir(`${root}public/voice/${lang}`, { recursive: true });
  for (const t of fixed) {
    const text = spoken(t[lang], lang).trim();
    const file = createHash('sha1').update(text).digest('hex').slice(0, 12) + '.mp3';
    const r = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: { 'api-subscription-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language_code: LOCALE[lang], model: 'bulbul:v3', speaker: voice, pace: 0.95, output_audio_codec: 'mp3', speech_sample_rate: 24000 }),
    });
    if (!r.ok) { console.error(`${lang}: HTTP ${r.status} for "${text}"`); continue; }
    const j = await r.json();
    const audio = Buffer.concat((j.audios ?? []).map((a) => Buffer.from(a, 'base64')));
    await writeFile(`${root}public/voice/${lang}/${file}`, audio);
    manifest[lang][text] = file;
    bytes += audio.length;
  }
}
await writeFile(`${root}public/voice/manifest.json`, JSON.stringify(manifest, null, 1) + '\n');
console.log(`Wrote ${Object.values(manifest).reduce((n, m) => n + Object.keys(m).length, 0)} clips, ${(bytes / 1024).toFixed(0)} KB, voice ${voice}.`);
