import { useState } from 'react';
import { verifyChain } from '../chain';
import { inr, t } from '../i18n';
import type { Entry, Expected, Lang } from '../ledger';
import { receiptCode } from '../reports/receipts';
import type { LiveHow } from './run';
import { HOW } from './proof';

type Key = 'heard' | 'read' | 'check' | 'seal' | 'due' | 'entry' | 'roll' | 'asks' | 'none' | 'try' | 'caught' | 'missed';
export const STEPS: Record<Lang, Record<Key, string>> = {
  te: { heard: 'విన్నది', read: 'చదివింది', check: 'సరిచూసింది', seal: 'సీల్', due: 'బాకీ ₹{n}', entry: 'నమోదు {n}', roll: 'సంఘం జాబితాతో సరిపోయింది', asks: 'మీ జవాబు కోసం ఆగింది', none: 'పుస్తకంలో ఏమీ రాయలేదు', try: 'నకలులో అంకె మార్చి పరీక్షించండి', caught: 'కాపీలో ₹{a} ను ₹{b} గా మార్చాం. నమోదు {n} దగ్గర పట్టుబడింది. అసలు పుస్తకం: {c} నమోదులు, అన్నీ సరిగ్గా ఉన్నాయి.', missed: 'అసలు పుస్తకంలో నమోదు {n} మారింది. దాన్ని నమ్మవద్దు.' },
  hi: { heard: 'सुना', read: 'पढ़ा', check: 'जाँचा', seal: 'सील', due: 'देना है ₹{n}', entry: 'एंट्री {n}', roll: 'समूह की सूची से मिलाया', asks: 'आपके जवाब का इंतज़ार', none: 'खाते में कुछ नहीं लिखा', try: 'छेड़छाड़ जाँच: कॉपी में एक अंक बदलें', caught: 'कॉपी में ₹{a} को ₹{b} किया। एंट्री {n} पर पकड़ा गया। असली खाता: {c} एंट्री, सब सही।', missed: 'असली खाते में एंट्री {n} बदली गई है। उस पर भरोसा न करें।' },
  en: { heard: 'Heard', read: 'Read', check: 'Checked', seal: 'Sealed', due: 'due ₹{n}', entry: 'entry {n}', roll: 'matched to the group list', asks: 'waiting for your answer', none: 'nothing written in the book', try: 'Tamper test: change a number in a copy', caught: 'In a copy, ₹{a} became ₹{b}. Caught at entry {n}. The real book: {c} entries, all intact.', missed: 'Entry {n} of the real book was changed. Do not trust it.' },
  bn: { heard: 'শুনেছে', read: 'পড়েছে', check: 'মিলিয়েছে', seal: 'সিল', due: 'দেওয়ার কথা ₹{n}', entry: 'এন্ট্রি {n}', roll: 'দলের তালিকার সঙ্গে মিলেছে', asks: 'আপনার উত্তরের অপেক্ষায়', none: 'খাতায় কিছু লেখা হয়নি', try: 'কারচুপি পরীক্ষা: কপিতে একটি অঙ্ক বদলান', caught: 'কপিতে ₹{a} বদলে ₹{b} করা হল। এন্ট্রি {n}-এ ধরা পড়ল। আসল খাতা: {c}টি এন্ট্রি, সব ঠিক।', missed: 'আসল খাতার এন্ট্রি {n} বদলানো হয়েছে। বিশ্বাস করবেন না।' },
  mr: { heard: 'ऐकले', read: 'वाचले', check: 'तपासले', seal: 'सील', due: 'देणे आहे ₹{n}', entry: 'नोंद {n}', roll: 'गटाच्या यादीशी जुळवले', asks: 'तुमच्या उत्तराची वाट पाहत आहे', none: 'वहीत काही लिहिले नाही', try: 'फेरफार चाचणी: प्रतीत एक आकडा बदला', caught: 'प्रतीत ₹{a} चे ₹{b} केले. नोंद {n} वर पकडले. खरी वही: {c} नोंदी, सर्व बरोबर.', missed: 'खऱ्या वहीतील नोंद {n} बदलली आहे. तिच्यावर विश्वास ठेवू नका.' },
  ta: { heard: 'கேட்டது', read: 'படித்தது', check: 'சரிபார்த்தது', seal: 'முத்திரை', due: 'கட்ட வேண்டியது ₹{n}', entry: 'பதிவு {n}', roll: 'குழுப் பட்டியலுடன் ஒப்பிட்டது', asks: 'உங்கள் பதிலுக்காகக் காத்திருக்கிறது', none: 'புத்தகத்தில் எதுவும் எழுதவில்லை', try: 'மோசடிச் சோதனை: நகலில் ஒரு எண்ணை மாற்று', caught: 'நகலில் ₹{a} ஐ ₹{b} ஆக மாற்றினோம். பதிவு {n} இல் பிடிபட்டது. உண்மைப் புத்தகம்: {c} பதிவுகள், எல்லாம் சரி.', missed: 'உண்மைப் புத்தகத்தில் பதிவு {n} மாற்றப்பட்டுள்ளது. நம்ப வேண்டாம்.' },
  kn: { heard: 'ಕೇಳಿದ್ದು', read: 'ಓದಿದ್ದು', check: 'ಪರಿಶೀಲಿಸಿದ್ದು', seal: 'ಸೀಲ್', due: 'ಕಟ್ಟಬೇಕಿದ್ದು ₹{n}', entry: 'ನಮೂದು {n}', roll: 'ಗುಂಪಿನ ಪಟ್ಟಿಯೊಂದಿಗೆ ಹೊಂದಿಸಿದೆ', asks: 'ನಿಮ್ಮ ಉತ್ತರಕ್ಕೆ ಕಾಯುತ್ತಿದೆ', none: 'ಪುಸ್ತಕದಲ್ಲಿ ಏನೂ ಬರೆದಿಲ್ಲ', try: 'ತಿದ್ದುಪಡಿ ಪರೀಕ್ಷೆ: ಪ್ರತಿಯಲ್ಲಿ ಒಂದು ಅಂಕಿ ಬದಲಿಸಿ', caught: 'ಪ್ರತಿಯಲ್ಲಿ ₹{a} ಅನ್ನು ₹{b} ಮಾಡಿದೆವು. ನಮೂದು {n} ರಲ್ಲಿ ಸಿಕ್ಕಿಬಿತ್ತು. ನಿಜವಾದ ಪುಸ್ತಕ: {c} ನಮೂದುಗಳು, ಎಲ್ಲವೂ ಸರಿ.', missed: 'ನಿಜವಾದ ಪುಸ್ತಕದ ನಮೂದು {n} ಬದಲಾಗಿದೆ. ನಂಬಬೇಡಿ.' },
  od: { heard: 'ଶୁଣିଲା', read: 'ପଢ଼ିଲା', check: 'ଯାଞ୍ଚ କଲା', seal: 'ସିଲ୍', due: 'ଦେବାର ଅଛି ₹{n}', entry: 'ଏଣ୍ଟ୍ରି {n}', roll: 'ଦଳ ତାଲିକା ସହ ମିଳାଇଲା', asks: 'ଆପଣଙ୍କ ଉତ୍ତରକୁ ଅପେକ୍ଷା', none: 'ଖାତାରେ କିଛି ଲେଖା ହୋଇନାହିଁ', try: 'ହେରଫେର ପରୀକ୍ଷା: ନକଲରେ ଗୋଟିଏ ସଂଖ୍ୟା ବଦଳାନ୍ତୁ', caught: 'ନକଲରେ ₹{a} କୁ ₹{b} କଲୁ। ଏଣ୍ଟ୍ରି {n} ରେ ଧରାପଡ଼ିଲା। ଆସଲ ଖାତା: {c} ଏଣ୍ଟ୍ରି, ସବୁ ଠିକ୍।', missed: 'ଆସଲ ଖାତାର ଏଣ୍ଟ୍ରି {n} ବଦଳାଯାଇଛି। ବିଶ୍ୱାସ କରନ୍ତୁ ନାହିଁ।' },
  ml: { heard: 'കേട്ടത്', read: 'വായിച്ചത്', check: 'പരിശോധിച്ചത്', seal: 'സീൽ', due: 'അടയ്ക്കേണ്ടത് ₹{n}', entry: 'എൻട്രി {n}', roll: 'സംഘത്തിന്റെ പട്ടികയുമായി ഒത്തുനോക്കി', asks: 'നിങ്ങളുടെ മറുപടിക്കായി കാത്തിരിക്കുന്നു', none: 'പുസ്തകത്തിൽ ഒന്നും എഴുതിയില്ല', try: 'തിരുത്തൽ പരീക്ഷ: പകർപ്പിൽ ഒരു അക്കം മാറ്റൂ', caught: 'പകർപ്പിൽ ₹{a} എന്നത് ₹{b} ആക്കി. എൻട്രി {n} ൽ പിടിച്ചു. യഥാർത്ഥ പുസ്തകം: {c} എൻട്രികൾ, എല്ലാം ശരി.', missed: 'യഥാർത്ഥ പുസ്തകത്തിലെ എൻട്രി {n} മാറ്റിയിട്ടുണ്ട്. വിശ്വസിക്കരുത്.' },
  gu: { heard: 'સાંભળ્યું', read: 'વાંચ્યું', check: 'તપાસ્યું', seal: 'સીલ', due: 'આપવાના છે ₹{n}', entry: 'એન્ટ્રી {n}', roll: 'જૂથની યાદી સાથે મેળવ્યું', asks: 'તમારા જવાબની રાહ જુએ છે', none: 'ચોપડામાં કંઈ લખ્યું નથી', try: 'છેડછાડ કસોટી: નકલમાં એક આંકડો બદલો', caught: 'નકલમાં ₹{a} ના ₹{b} કર્યા. એન્ટ્રી {n} પર પકડાયું. સાચો ચોપડો: {c} એન્ટ્રી, બધું બરાબર.', missed: 'સાચા ચોપડાની એન્ટ્રી {n} બદલાઈ છે. વિશ્વાસ ન કરો.' },
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w)\}/g, (_m, k: string) => String(v[k] ?? ''));

/** The entries the last sentence wrote: the ones at the end of the log that carry its words. */
export function writtenBy(log: Entry[], heard: string): Entry[] {
  const out: Entry[] = [];
  for (let i = log.length - 1; i >= 0 && log[i].chosenText === heard && log[i].type !== 'start'; i--) out.unshift(log[i]);
  return out;
}

export interface TamperResult { ok: boolean; entry: number; was: number; now: number; count: number }

/** Change the last payment in a copy of the log and run the same chain check as Records. The books are not touched. */
export async function tamperCopy(log: Entry[]): Promise<TamperResult | null> {
  const at = log.map((e) => e.type).lastIndexOf('turn');
  if (at < 0) return null;
  const real = await verifyChain(log);
  if (!real.ok) return { ok: false, entry: real.brokenAt + 1, was: 0, now: 0, count: log.length };
  const key = (['savings', 'principal', 'interest', 'fine'] as const).find((k) => Number(log[at].values[k]) > 0) ?? 'savings';
  const was = Number(log[at].values[key]) || 0;
  const now = was + 500;
  const copy = log.map((e, i) => (i === at ? { ...e, values: { ...e.values, [key]: now } } : e));
  const check = await verifyChain(copy);
  return { ok: !check.ok, entry: check.brokenAt + 1, was, now, count: log.length };
}

const FIELDS = [['savings', 'savings'], ['principal', 'instalment'], ['interest', 'interest'], ['fine', 'fine']] as const;

/** One payment against what was due: "savings ₹80 (due ₹100)". */
export function dueLine(e: Entry, lang: Lang): string {
  const due = e.values.expected as Expected | undefined;
  return FIELDS.map(([k, d]) => [t(d, lang), Number(e.values[k]) || 0, Number(due?.[d]) || 0] as const)
    .filter(([, paid, owed]) => paid || owed)
    .map(([name, paid, owed]) => `${name} ₹${inr(paid)} (${fill(STEPS[lang].due, { n: inr(owed) })})`).join(', ');
}

const intoView = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'nearest' });

export default function ProofPanel({ lang, log, heard, how, saved, asking, names, onClose }: {
  lang: Lang; log: Entry[]; heard: string; how: LiveHow; saved: boolean; asking: boolean; names: Record<string, string>; onClose: () => void;
}) {
  const [result, setResult] = useState<{ at: number; r: TamperResult } | null>(null);
  const s = STEPS[lang];
  const wrote = saved ? writtenBy(log, heard) : [];
  const last = wrote[wrote.length - 1];
  const turns = wrote.filter((e) => e.type === 'turn');
  const shown = result && result.at === log.length ? result.r : null;
  const line = !shown ? '' : shown.was === shown.now ? fill(s.missed, { n: shown.entry })
    : fill(s.caught, { a: inr(shown.was), b: inr(shown.now), n: shown.entry, c: shown.count });
  return <div className="live-proof">
    <button type="button" className="live-proof-close" aria-label={t('dismiss', lang)} onClick={onClose}>✕</button>
    <ol>
      <li><b>{s.heard}</b><span>{heard}</span></li>
      <li><b>{s.read}</b><span>{HOW[lang][how.read]}</span></li>
      <li><b>{s.check}</b><span>{turns.length ? turns.map((e) => <span key={e.id} className="live-proof-row">{names[e.member ?? '']}: {dueLine(e, lang)}</span>)
        : last ? s.roll : asking ? s.asks : s.none}</span></li>
      {last && <li><b>{s.seal}</b><span>{fill(s.entry, { n: last.seq + 1 })} <code>{last.prevHash.slice(0, 6)} → {last.hash.slice(0, 6)}</code> <strong>{receiptCode(last)}</strong></span></li>}
    </ol>
    {log.some((e) => e.type === 'turn') && <button type="button" data-tamper onClick={() => { void tamperCopy(log).then((r) => setResult(r && { at: log.length, r })); }}>{s.try}</button>}
    {line && <p ref={intoView} role="status" className={shown?.ok ? 'is-caught' : 'is-broken'}>{line}</p>}
  </div>;
}
