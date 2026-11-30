// Live check of the Sarvam voice path through our own server: each phrase is spoken by /api/tts
// and the audio is sent back to /api/stt. Needs a running server with SARVAM_API_KEY.
//   API=http://localhost:8080 node scripts/voice-roundtrip.mjs
const API = process.env.API || 'http://localhost:8080';
const phrases = {
  te: ['అందరూ ఉన్నారు', 'అందరూ వచ్చారు రాణి తప్ప', 'పొదుపు వంద వాయిదా వెయ్యి వడ్డీ డెబ్బై', 'సరే', 'నా బ్యాలెన్స్ ఎంత', 'నాకు పది వేల అప్పు కావాలి',
    'ఐదు వేలు మేకల కోసం ఆరు నెలలు', 'రెండు వేలు చదువు కోసం', 'ఇవ్వండి', 'ఇవ్వొద్దు', 'అప్పులు అయిపోయాయి, తర్వాత', 'మళ్ళీ చెప్పండి'],
  hi: ['सब हाज़िर हैं', 'रानी को छोड़कर सब हाज़िर', 'बचत सौ किस्त हज़ार ब्याज सत्तर', 'ठीक है', 'मेरा बैलेंस कितना है', 'मुझे दस हज़ार का कर्ज़ चाहिए',
    'पाँच हज़ार बकरी के लिए छह महीने', 'दे दो', 'मत दो', 'कर्ज़ हो गए, अगला'],
};
const post = (path, body) => fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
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
