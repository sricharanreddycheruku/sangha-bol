// Live check of the Sarvam voice path through our own server: each phrase is spoken by /api/tts
// and the audio is sent back to /api/stt. Needs a running server with SARVAM_API_KEY.
//   API=http://localhost:8080 node scripts/voice-roundtrip.mjs
//
// Noise mode scores field accuracy per language, clean and with street/crowd-like noise at 10 dB SNR:
//   API=http://localhost:8080 node scripts/voice-roundtrip.mjs --noise
// Bulbul speaks each phrase as 16 kHz WAV (Sarvam called directly with SARVAM_API_KEY from the env or .env),
// the script mixes in noise, the WAV goes through our /api/stt, and the app's own parser reads the transcript.
// A phrase counts only if every expected field and amount (or the command) comes out exactly right.
// Uses about 3 Sarvam calls per phrase (1 TTS, 2 STT) and stops early at SARVAM_DAILY_LIMIT if it is set.
import { fileURLToPath } from 'node:url';

const API = process.env.API || 'http://localhost:8080';
const post = (path, body) => fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

if (!process.argv.includes('--noise')) {
  const phrases = {
    te: ['అందరూ ఉన్నారు', 'అందరూ వచ్చారు రాణి తప్ప', 'పొదుపు వంద వాయిదా వెయ్యి వడ్డీ డెబ్బై', 'సరే', 'నా బ్యాలెన్స్ ఎంత', 'నాకు పది వేల అప్పు కావాలి',
      'ఐదు వేలు మేకల కోసం ఆరు నెలలు', 'రెండు వేలు చదువు కోసం', 'ఇవ్వండి', 'ఇవ్వొద్దు', 'అప్పులు అయిపోయాయి, తర్వాత', 'మళ్ళీ చెప్పండి'],
    hi: ['सब हाज़िर हैं', 'रानी को छोड़कर सब हाज़िर', 'बचत सौ किस्त हज़ार ब्याज सत्तर', 'ठीक है', 'मेरा बैलेंस कितना है', 'मुझे दस हज़ार का कर्ज़ चाहिए',
      'पाँच हज़ार बकरी के लिए छह महीने', 'दे दो', 'मत दो', 'कर्ज़ हो गए, अगला'],
  };
  let ok = 0, n = 0; const times = [];
  for (const [lang, list] of Object.entries(phrases)) for (const text of list) {
    n++;
    const r = await post('/api/tts', { text, lang });
    if (!r.ok) { console.log('FAIL tts', r.status, text); continue; }
    const audio = Buffer.from(await r.arrayBuffer()).toString('base64');
    const t = Date.now();
    const s = await post('/api/stt', { audio, mime: 'audio/mpeg', lang });
    const heard = s.ok ? (await s.json()).transcript : '';
    times.push(Date.now() - t);
    if (heard) ok++;
    console.log(heard ? 'ok  ' : 'FAIL', lang, text, '=>', heard || s.status);
  }
  times.sort((a, b) => a - b);
  console.log(`\n${ok}/${n} phrases came back as text; speech-to-text median ${times[times.length >> 1] ?? '-'} ms`);
  process.exit(ok === n ? 0 : 1);
}

const root = fileURLToPath(new URL('..', import.meta.url));
try { process.loadEnvFile(root + '.env'); } catch { /* key may come from the shell */ }
const key = process.env.SARVAM_API_KEY;
if (!key) { console.error('Noise mode needs SARVAM_API_KEY for the WAV voice.'); process.exit(1); }
const limit = Number(process.env.SARVAM_DAILY_LIMIT) || Infinity;
const SNR_DB = 10;
const LOCALE = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN', bn: 'bn-IN', ta: 'ta-IN' };

const { createServer } = await import('vite');
const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
const { hasCmd, parseLoanRequest, parseUtterance } = await vite.ssrLoadModule('/src/parser.ts');
const { PACKS } = await vite.ssrLoadModule('/src/lang/index.ts');
await vite.close();
const { readFileSync } = await import('node:fs');
const corpus = (f) => JSON.parse(readFileSync(`${root}tests/corpus/${f}.json`, 'utf8'));

// Phrases come from the parser tests: tests/corpus for te/hi/en (own script only, at least two words),
// the language pack hints (the phrases shown in the app) for bn/ta.
const SCRIPT = { te: /[ఀ-౿]/, hi: /[ऀ-ॿ]/, en: /^[\x20-\x7E]+$/ };
const own = (l, s) => SCRIPT[l].test(s) && s.trim().split(/\s+/).length >= 2;
const judge = (p, heard) => {
  if (p.fields) { const f = parseUtterance(heard).fields; return Object.keys(p.fields).length === Object.keys(f).length && Object.entries(p.fields).every(([k, v]) => f[k] === v); }
  if (p.loan) return parseLoanRequest(heard).amount === p.loan;
  return hasCmd(heard, p.cmd);
};

const set = {};
for (const l of ['te', 'hi', 'en']) {
  const turns = corpus('turns').filter((x) => x.l === l && own(l, x.say) && judge({ fields: x.fields }, x.say)).slice(0, 6).map((x) => ({ text: x.say, fields: x.fields }));
  const loans = corpus('loans').filter((x) => x.l === l && x.kind === 'loan' && own(l, x.say)).slice(0, 3).map((x) => ({ text: x.say, loan: x.amount }));
  const seen = new Set();
  const cmds = corpus('commands').filter((x) => x.l === l && SCRIPT[l].test(x.say) && !seen.has(x.cmd) && seen.add(x.cmd)).slice(0, 5).map((x) => ({ text: x.say, cmd: x.cmd }));
  set[l] = [...turns, ...loans, ...cmds];
}
for (const l of ['bn', 'ta']) {
  const h = PACKS[l].hints;
  const [present, absent] = h.roll.split(' / ');
  set[l] = [
    { text: h.turn, fields: { savings: 100, instalment: 1000, interest: 70 } },
    { text: h.loanAsk, loan: 10000 },
    ...[['start', h.start], ['yes', h.yes], ['next', h.next], ['close', h.close], ['given', h.give], ['present', present], ['absent', absent], ['balance', h.balance], ['sendfile', h.sendFile]]
      .map(([cmd, text]) => ({ text, cmd })),
  ];
}
// 16-bit PCM WAV in and out
const readWav = (buf) => {
  let i = 12, rate = 16000, ch = 1, bits = 16, data = null;
  while (i + 8 <= buf.length) {
    const id = buf.toString('ascii', i, i + 4), size = buf.readUInt32LE(i + 4);
    if (id === 'fmt ') { ch = buf.readUInt16LE(i + 10); rate = buf.readUInt32LE(i + 12); bits = buf.readUInt16LE(i + 22); }
    if (id === 'data') { data = buf.subarray(i + 8, Math.min(buf.length, i + 8 + size)); break; }
    i += 8 + size + (size & 1);
  }
  if (!data || bits !== 16) throw new Error('not 16-bit PCM WAV');
  const n = Math.floor(data.length / 2 / ch), x = new Float32Array(n);
  for (let k = 0; k < n; k++) x[k] = data.readInt16LE(k * 2 * ch) / 32768;
  return { rate, x };
};
const writeWav = ({ rate, x }) => {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let k = 0; k < x.length; k++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[k])) * 32767), 44 + k * 2);
  return b;
};
// pink noise (Paul Kellet's filter) plus brown noise, with a slow swell like a crowd, seeded so runs repeat
let seed = 7;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 31 - 1; };
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
const noisy = ({ rate, x }) => {
  const n = new Float32Array(x.length);
  let b0 = 0, b1 = 0, b2 = 0, br = 0;
  for (let k = 0; k < x.length; k++) {
    const w = rand();
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    br = 0.98 * br + w * 0.1;
    n[k] = (0.6 * (b0 + b1 + b2 + w * 0.1848) / 3 + 0.4 * br * 3) * (0.75 + 0.25 * Math.sin((2 * Math.PI * k) / (rate * 1.7)));
  }
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const speech = rms(x.filter((v) => Math.abs(v) > 0.02 * peak)); // level of the voiced part, not the pauses
  const gain = speech / (rms(n) * 10 ** (SNR_DB / 20));
  return { rate, x: x.map((v, k) => v + n[k] * gain) };
};

let calls = 0;
const tts = async (text, lang) => {
  const r = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST', headers: { 'api-subscription-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language_code: LOCALE[lang], model: 'bulbul:v3', speaker: 'priya', pace: 0.95, output_audio_codec: 'wav', speech_sample_rate: 16000 }),
  });
  calls++;
  if (!r.ok) throw new Error('tts HTTP ' + r.status);
  const j = await r.json();
  const parts = (j.audios ?? []).map((a) => readWav(Buffer.from(a, 'base64')));
  return { rate: parts[0].rate, x: Float32Array.from(parts.flatMap((p) => [...p.x])) };
};
const stt = async (wav, lang) => {
  calls++;
  const s = await post('/api/stt', { audio: writeWav(wav).toString('base64'), mime: 'audio/wav', lang });
  if (!s.ok) throw new Error('stt HTTP ' + s.status);
  return (await s.json()).transcript || '';
};

const score = {};
const rows = [];
outer: for (const [lang, list] of Object.entries(set)) {
  score[lang] = { n: 0, clean: 0, noisy: 0 };
  for (const p of list) {
    if (calls + 3 > limit) { console.log(`Stopped at SARVAM_DAILY_LIMIT (${limit}).`); break outer; }
    try {
      const clean = await tts(p.text, lang);
      const a = await stt(clean, lang), b = await stt(noisy(clean), lang);
      const okA = judge(p, a), okB = judge(p, b);
      score[lang].n++; score[lang].clean += okA; score[lang].noisy += okB;
      rows.push({ lang, text: p.text, clean: a, noisy: b, okA, okB });
      console.log(`${okA ? 'ok  ' : 'MISS'} ${okB ? 'ok  ' : 'MISS'} ${lang} ${p.text} => ${a} | ${b}`);
    } catch (e) { console.log(`ERR  ${lang} ${p.text}: ${e.message}`); }
  }
}
const pct = (a, n) => (n ? `${Math.round((100 * a) / n)}% (${a}/${n})` : '-');
console.log(`\n| language | phrases | clean | street/crowd noise, ${SNR_DB} dB SNR |\n|---|---|---|---|`);
const tot = { n: 0, clean: 0, noisy: 0 };
for (const [l, s] of Object.entries(score)) { console.log(`| ${l} | ${s.n} | ${pct(s.clean, s.n)} | ${pct(s.noisy, s.n)} |`); tot.n += s.n; tot.clean += s.clean; tot.noisy += s.noisy; }
console.log(`| all | ${tot.n} | ${pct(tot.clean, tot.n)} | ${pct(tot.noisy, tot.n)} |`);
console.log(`\nSarvam calls: ${calls}. Run on ${new Date().toISOString().slice(0, 10)}.`);
if (process.env.OUT) (await import('node:fs')).writeFileSync(process.env.OUT, JSON.stringify({ date: new Date().toISOString(), snrDb: SNR_DB, score, rows }, null, 1));
