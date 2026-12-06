// Fills the server's spoken-line cache (data/tts-cache) with Gemini speech for every fixed line of the sample group:
// first the lines a meeting opens with (the consent line and each member's name call) in all three languages, so the
// first words of a meeting never wait for the model; then each member's present and absent lines and the fixed
// prompts, Telugu first, then Hindi, then English.
// Lines already on disk are skipped and it stops when every speech model's daily quota is spent, so it can be run
// once a day until everything is cached. Reads GEMINI_API_KEY from .env (NO_ENV_FILE=1 skips it).
//   node scripts/warm-voice.mjs            speak every missing line
//   node scripts/warm-voice.mjs --dry      only list the lines and count what is cached
//   node scripts/warm-voice.mjs --max 2    speak at most 2 lines
import { existsSync } from 'node:fs';
import { createServer as httpServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { LOCALE, cacheName, geminiCacheKey, makeApi } from '../api.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
if (!process.env.NO_ENV_FILE) { try { process.loadEnvFile(join(root, '.env')); } catch { /* no .env */ } }
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const max = args.includes('--max') ? Number(args[args.indexOf('--max') + 1]) : Infinity;
const dir = process.env.TTS_CACHE_DIR || join(root, 'data/tts-cache');

const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
const { say } = await vite.ssrLoadModule('/src/i18n.ts');
const { str } = await vite.ssrLoadModule('/src/screens/strings.ts');
const { spoken } = await vite.ssrLoadModule('/src/speechtest/numwords.ts');
const { sampleGroup } = await vite.ssrLoadModule('/src/sample.ts');
const { consentLine } = await vite.ssrLoadModule('/src/features/moreStrings.ts');
await vite.close();

// the same words the roll call and the prompts say (src/screens/RollCall.tsx), as the page sends them to /api/tts
const fixed = Object.values(say).filter((f) => typeof f === 'function' && f.length === 0).map((f) => f());
const lines = [];
const add = (lang, t) => {
  const text = spoken(t, lang).trim();
  if (text && !lines.some((x) => x.lang === lang && x.text === text)) lines.push({ lang, text });
};
const LANGS3 = ['te', 'hi', 'en'];
for (const lang of LANGS3) {
  add(lang, consentLine(lang));
  for (const m of sampleGroup().members) add(lang, say.rollName(m.name)[lang]);
}
for (const lang of LANGS3) {
  for (const m of sampleGroup().members) { add(lang, str('rollSaidPresent', lang, { names: m.name })); add(lang, str('rollSaidAbsent', lang, { names: m.name })); }
  for (const t of fixed) add(lang, t[lang]);
}
const onDisk = ({ lang, text }) => ['wav', 'mp3'].some((ext) => existsSync(join(dir, cacheName(geminiCacheKey(LOCALE[lang], text)) + '.' + ext)));
const count = () => lines.filter(onDisk).length;

if (dry) for (const x of lines) console.log(`${onDisk(x) ? 'cached ' : 'missing'} ${x.lang} ${x.text}`);
else if (!process.env.GEMINI_API_KEY) { console.error('Set GEMINI_API_KEY first (or use --dry).'); process.exitCode = 1; }
else await speakMissing();
console.log(`${count()} cached / ${lines.length} total`);

async function speakMissing() {
  // the server's own /api/tts does the work, so the model order, quota rests and file names are the same as live
  const api = makeApi({ key: '', ttsCacheMax: 5000, ttsCacheDir: dir, perMinute: 1e9 });
  const server = httpServer((req, res) => api(req, res, new URL(req.url, 'http://x').pathname));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  let spokeN = 0;
  for (const x of lines) {
    if (spokeN >= max) break;
    if (onDisk(x)) continue;
    const r = await fetch(base + '/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) });
    if (r.ok) {
      await r.arrayBuffer();
      // the file is written just after the reply
      for (let i = 0; i < 50 && !onDisk(x); i++) await new Promise((ok) => setTimeout(ok, 100));
      spokeN++;
      console.log(`spoke  ${x.lang} ${x.text}`);
      continue;
    }
    const caps = await (await fetch(base + '/api/caps')).json();
    if (!caps.tts) { console.log('Every Gemini speech model has used its quota for today; run again tomorrow.'); break; }
    console.log(`stopped: HTTP ${r.status} for ${x.lang} "${x.text}"`);
    break;
  }
  server.close();
}
