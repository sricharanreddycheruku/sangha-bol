// Words for the engine tag on the read-back and the any-other-business notes before close, in all ten languages.
import type { Lang } from '../ledger';

type Row = Record<Lang, string>;

const V = {
  engineRules: { te: 'నియమాలు', hi: 'नियम', en: 'Rules', bn: 'নিয়ম', gu: 'નિયમો', kn: 'ನಿಯಮಗಳು', ml: 'നിയമങ്ങൾ', mr: 'नियम', od: 'ନିୟମ', ta: 'விதிகள்' },
  engineSarvam: { te: 'Sarvam', hi: 'Sarvam', en: 'Sarvam', bn: 'Sarvam', gu: 'Sarvam', kn: 'Sarvam', ml: 'Sarvam', mr: 'Sarvam', od: 'Sarvam', ta: 'Sarvam' },
  engineGemini: { te: 'Gemini', hi: 'Gemini', en: 'Gemini', bn: 'Gemini', gu: 'Gemini', kn: 'Gemini', ml: 'Gemini', mr: 'Gemini', od: 'Gemini', ta: 'Gemini' },
  engineBy: { te: 'అర్థం చేసుకున్నది', hi: 'किसने समझा', en: 'Understood by', bn: 'কে বুঝল', gu: 'કોણે સમજ્યું', kn: 'ಯಾರು ಅರ್ಥ ಮಾಡಿಕೊಂಡರು', ml: 'ആര് മനസ്സിലാക്കി', mr: 'कोणी समजले', od: 'କିଏ ବୁଝିଲା', ta: 'புரிந்தது' },
  aobTitle: { te: 'ఇతర విషయాలు (ఐచ్ఛికం)', hi: 'अन्य विषय (वैकल्पिक)', en: 'Any other business (optional)', bn: 'অন্যান্য বিষয় (ঐচ্ছিক)', gu: 'અન્ય બાબતો (વૈકલ્પિક)', kn: 'ಇತರ ವಿಷಯಗಳು (ಐಚ್ಛಿಕ)', ml: 'മറ്റു കാര്യങ്ങൾ (ഐച്ഛികം)', mr: 'इतर विषय (ऐच्छिक)', od: 'ଅନ୍ୟ ବିଷୟ (ଇଚ୍ଛାଧୀନ)', ta: 'மற்ற விஷயங்கள் (விருப்பம்)' },
  aobHint: { te: 'నిర్ణయాలు, తర్వాతి పనులు చిన్నగా చెప్పండి. ఇక్కడ డబ్బు మారదు.', hi: 'फ़ैसले या आगे के काम छोटे में बोलिए। यहाँ पैसा नहीं बदलता।', en: 'Say short notes: decisions, plans for next time. Money does not change here.', bn: 'সিদ্ধান্ত বা পরের কাজ ছোট করে বলুন। এখানে টাকা বদলায় না।', gu: 'નિર્ણયો કે આગળના કામ ટૂંકમાં બોલો. અહીં પૈસા બદલાતા નથી.', kn: 'ನಿರ್ಧಾರಗಳು ಅಥವಾ ಮುಂದಿನ ಕೆಲಸಗಳನ್ನು ಚಿಕ್ಕದಾಗಿ ಹೇಳಿ. ಇಲ್ಲಿ ಹಣ ಬದಲಾಗುವುದಿಲ್ಲ.', ml: 'തീരുമാനങ്ങളോ അടുത്ത പണികളോ ചുരുക്കി പറയൂ. ഇവിടെ പണം മാറില്ല.', mr: 'निर्णय किंवा पुढची कामे थोडक्यात सांगा. इथे पैसे बदलत नाहीत.', od: 'ନିଷ୍ପତ୍ତି ବା ପରବର୍ତ୍ତୀ କାମ ଛୋଟରେ କୁହନ୍ତୁ। ଏଠାରେ ଟଙ୍କା ବଦଳେ ନାହିଁ।', ta: 'முடிவுகள் அல்லது அடுத்த வேலைகளைச் சுருக்கமாகச் சொல்லுங்கள். இங்கே பணம் மாறாது.' },
  aobSpeak: { te: 'విషయాలు చెప్పండి', hi: 'विषय बोलें', en: 'Speak notes', bn: 'বিষয় বলুন', gu: 'બાબતો બોલો', kn: 'ವಿಷಯ ಹೇಳಿ', ml: 'കാര്യങ്ങൾ പറയൂ', mr: 'विषय सांगा', od: 'ବିଷୟ କୁହନ୍ତୁ', ta: 'விஷயங்களைச் சொல்லுங்கள்' },
  aobListen: { te: 'ఇతర విషయాలు ఇప్పుడు చెప్పండి.', hi: 'अब अन्य विषय बोलिए।', en: 'Say the other business now.', bn: 'এখন অন্যান্য বিষয় বলুন।', gu: 'હવે અન્ય બાબતો બોલો.', kn: 'ಈಗ ಇತರ ವಿಷಯಗಳನ್ನು ಹೇಳಿ.', ml: 'ഇപ്പോൾ മറ്റു കാര്യങ്ങൾ പറയൂ.', mr: 'आता इतर विषय सांगा.', od: 'ଏବେ ଅନ୍ୟ ବିଷୟ କୁହନ୍ତୁ।', ta: 'இப்போது மற்ற விஷயங்களைச் சொல்லுங்கள்.' },
  aobAsk: { te: '{lines}. ఇవి మినిట్స్‌లో రాయాలా? సరే లేదా కాదు అనండి.', hi: '{lines}. क्या ये मिनट्स में लिखें? हाँ या नहीं बोलिए।', en: '{lines}. Add these to the minutes? Say yes or no.', bn: '{lines}. এগুলো মিনিটসে লিখব? হ্যাঁ বা না বলুন।', gu: '{lines}. આ મિનિટ્સમાં લખું? હા કે ના બોલો.', kn: '{lines}. ಇವನ್ನು ಮಿನಿಟ್ಸ್‌ನಲ್ಲಿ ಬರೆಯಲೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎನ್ನಿ.', ml: '{lines}. ഇവ മിനിറ്റ്സിൽ എഴുതട്ടെ? അതെ അല്ലെങ്കിൽ ഇല്ല എന്ന് പറയൂ.', mr: '{lines}. हे मिनिट्समध्ये लिहू का? हो किंवा नाही म्हणा.', od: '{lines}. ଏଗୁଡ଼ିକ ମିନିଟ୍ସରେ ଲେଖିବି? ହଁ କିମ୍ବା ନା କୁହନ୍ତୁ।', ta: '{lines}. இவற்றை மினிட்ஸில் எழுதவா? ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.' },
  aobAdded: { te: 'చేర్చాం. లాక్ చేసినప్పుడు సేవ్ అవుతాయి.', hi: 'जोड़ दिया। लॉक करने पर सेव होगा।', en: 'Added. They are saved when you lock.', bn: 'যোগ হলো। লক করলে সেভ হবে।', gu: 'ઉમેર્યું. લૉક કરતાં સેવ થશે.', kn: 'ಸೇರಿಸಲಾಗಿದೆ. ಲಾಕ್ ಮಾಡಿದಾಗ ಉಳಿಸಲಾಗುತ್ತದೆ.', ml: 'ചേർത്തു. ലോക്ക് ചെയ്യുമ്പോൾ സേവ് ആകും.', mr: 'जोडले. लॉक केल्यावर सेव्ह होईल.', od: 'ଯୋଡ଼ାଗଲା। ଲକ୍ କଲେ ସେଭ୍ ହେବ।', ta: 'சேர்த்தோம். பூட்டும்போது சேமிக்கப்படும்.' },
  aobDropped: { te: 'చేర్చలేదు.', hi: 'नहीं जोड़ा।', en: 'Not added.', bn: 'যোগ হয়নি।', gu: 'ઉમેર્યું નથી.', kn: 'ಸೇರಿಸಲಿಲ್ಲ.', ml: 'ചേർത്തില്ല.', mr: 'जोडले नाही.', od: 'ଯୋଡ଼ାଗଲା ନାହିଁ।', ta: 'சேர்க்கவில்லை.' },
  aobRemove: { te: 'తీసేయి', hi: 'हटाएँ', en: 'Remove', bn: 'সরান', gu: 'કાઢો', kn: 'ತೆಗೆಯಿರಿ', ml: 'നീക്കൂ', mr: 'काढा', od: 'ହଟାନ୍ତୁ', ta: 'நீக்கு' },
  aobMin: { te: 'ఇతర విషయాలు', hi: 'अन्य विषय', en: 'Other business', bn: 'অন্যান্য বিষয়', gu: 'અન્ય બાબતો', kn: 'ಇತರ ವಿಷಯಗಳು', ml: 'മറ്റു കാര്യങ്ങൾ', mr: 'इतर विषय', od: 'ଅନ୍ୟ ବିଷୟ', ta: 'மற்ற விஷயங்கள்' },
} satisfies Record<string, Row>;

export type VoiceKey = keyof typeof V;
export const vs = (k: VoiceKey, l: Lang, v?: Record<string, string | number>) => {
  let x: string = V[k][l] ?? V[k].en;
  if (v) for (const [n, val] of Object.entries(v)) x = x.split('{' + n + '}').join(String(val));
  return x;
};
export const vsAll = (k: VoiceKey, v?: Record<string, string | number>): Row =>
  Object.fromEntries((Object.keys(V[k]) as Lang[]).map((l) => [l, vs(k, l, v)])) as Row;
export const ENGINE_KEY = { rules: 'engineRules', sarvam: 'engineSarvam', gemini: 'engineGemini' } as const;
