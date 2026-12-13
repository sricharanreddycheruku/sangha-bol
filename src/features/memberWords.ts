// Words for the members box and the loan check, in all ten languages, and what the box understands when spoken.
import type { Lang } from '../ledger';
import { LANGS } from '../lang';
import { matchName, parseLoanRequest } from '../parser';

const ORDER: Lang[] = ['te', 'hi', 'en', 'bn', 'mr', 'ta', 'kn', 'od', 'ml', 'gu'];
const W = {
  taken: ['తీసుకున్న అప్పు', 'लिया कर्ज़', 'Loans taken', 'নেওয়া ঋণ', 'घेतलेले कर्ज', 'வாங்கிய கடன்', 'ಪಡೆದ ಸಾಲ', 'ନେଇଥିବା ଋଣ', 'എടുത്ത വായ്പ', 'લીધેલી લોન'],
  repaid: ['తీర్చింది', 'चुकाया', 'Repaid', 'শোধ করেছেন', 'फेडले', 'திருப்பியது', 'ತೀರಿಸಿದ್ದು', 'ପରିଶୋଧ', 'തിരിച്ചടച്ചത്', 'ચૂકવ્યું'],
  interest: ['కట్టిన వడ్డీ', 'दिया ब्याज', 'Interest paid', 'দেওয়া সুদ', 'दिलेले व्याज', 'கட்டிய வட்டி', 'ಕಟ್ಟಿದ ಬಡ್ಡಿ', 'ଦେଇଥିବା ସୁଧ', 'അടച്ച പലിശ', 'ચૂકવેલું વ્યાજ'],
  came: ['హాజరు', 'हाज़िरी', 'Attendance', 'উপস্থিতি', 'हजेरी', 'வருகை', 'ಹಾಜರಾತಿ', 'ଉପସ୍ଥାନ', 'ഹാജർ', 'હાજરી'],
  ontime: ['సమయానికి కట్టినవి', 'समय पर किश्तें', 'Paid on time', 'সময়মতো কিস্তি', 'वेळेवर हप्ते', 'நேரத்தில் கட்டியவை', 'ಸಮಯಕ್ಕೆ ಕಟ್ಟಿದ್ದು', 'ସମୟରେ କିସ୍ତି', 'സമയത്ത് അടച്ചത്', 'સમયસર હપ્તા'],
  run: ['వరుసగా ఆలస్యం', 'लगातार देरी', 'Late in a row', 'পরপর দেরি', 'सलग उशीर', 'தொடர் தாமதம்', 'ಸತತ ತಡ', 'କ୍ରମାଗତ ବିଳମ୍ବ', 'തുടർച്ചയായി വൈകി', 'સતત મોડું'],
  fines: ['జరిమానాలు', 'जुर्माना', 'Fines paid', 'জরিমানা', 'दंड', 'அபராதம்', 'ದಂಡ', 'ଜୋରିମାନା', 'പിഴ', 'દંડ'],
  usual: ['నెలకు సగటున', 'औसत हर महीने', 'Usual per month', 'মাসে গড়ে', 'दरमहा सरासरी', 'மாத சராசரி', 'ತಿಂಗಳ ಸರಾಸರಿ', 'ମାସିକ ହାରାହାରି', 'മാസ ശരാശരി', 'મહિને સરેરાશ'],
  ask: ['కొత్త అప్పు ఇస్తే తీర్చగలరా?', 'नया कर्ज़ दें तो चुका पाएँगी?', 'Can she repay a new loan?', 'নতুন ঋণ দিলে শোধ করতে পারবেন?', 'नवीन कर्ज दिल्यास फेडू शकतील?', 'புதிய கடனைத் திருப்ப முடியுமா?', 'ಹೊಸ ಸಾಲ ತೀರಿಸಬಲ್ಲರೇ?', 'ନୂଆ ଋଣ ପରିଶୋଧ କରିପାରିବେ କି?', 'പുതിയ വായ്പ തിരിച്ചടയ്ക്കാനാകുമോ?', 'નવી લોન ચૂકવી શકશે?'],
  low: ['తీర్చగలరు', 'चुका पाएँगी', 'Likely to repay', 'সম্ভবত শোধ করবেন', 'फेडण्याची शक्यता चांगली', 'திருப்ப வாய்ப்பு அதிகம்', 'ತೀರಿಸುವ ಸಾಧ್ಯತೆ ಹೆಚ್ಚು', 'ପରିଶୋଧ ସମ୍ଭବ', 'തിരിച്ചടയ്ക്കാൻ സാധ്യത', 'ચૂકવી શકે તેમ છે'],
  some: ['కొంత రిస్క్', 'कुछ जोखिम', 'Some risk', 'কিছু ঝুঁকি', 'थोडी जोखीम', 'சிறிது ஆபத்து', 'ಸ್ವಲ್ಪ ಅಪಾಯ', 'କିଛି ବିପଦ', 'കുറച്ച് അപകടസാധ്യത', 'થોડું જોખમ'],
  high: ['ఎక్కువ రిస్క్', 'ज़्यादा जोखिम', 'High risk', 'বেশি ঝুঁকি', 'जास्त जोखीम', 'அதிக ஆபத்து', 'ಹೆಚ್ಚು ಅಪಾಯ', 'ଅଧିକ ବିପଦ', 'ഉയർന്ന അപകടസാധ്യത', 'વધુ જોખમ'],
  late: ['ఇటీవలి వాయిదాలు ఆలస్యం', 'हाल की किश्तें देर से', 'Latest instalments were late', 'সাম্প্রতিক কিস্তি দেরিতে', 'अलीकडचे हप्ते उशिरा', 'சமீபத்திய தவணைகள் தாமதம்', 'ಇತ್ತೀಚಿನ ಕಂತುಗಳು ತಡ', 'ସାମ୍ପ୍ରତିକ କିସ୍ତି ବିଳମ୍ବ', 'അടുത്ത തവണകൾ വൈകി', 'તાજેતરના હપ્તા મોડા'],
  onTimeWhy: ['వాయిదాలు సమయానికి కడతారు', 'किश्तें समय पर देती हैं', 'Pays instalments on time', 'সময়মতো কিস্তি দেন', 'हप्ते वेळेवर देतात', 'தவணைகளை நேரத்தில் கட்டுகிறார்', 'ಕಂತುಗಳನ್ನು ಸಮಯಕ್ಕೆ ಕಟ್ಟುತ್ತಾರೆ', 'ସମୟରେ କିସ୍ତି ଦିଅନ୍ତି', 'തവണ സമയത്ത് അടയ്ക്കുന്നു', 'હપ્તા સમયસર ભરે છે'],
  uneven: ['కొన్ని వాయిదాలు ఆలస్యం', 'कुछ किश्तें देर से', 'Some instalments were late', 'কিছু কিস্তি দেরিতে', 'काही हप्ते उशिरा', 'சில தவணைகள் தாமதம்', 'ಕೆಲವು ಕಂತುಗಳು ತಡ', 'କିଛି କିସ୍ତି ବିଳମ୍ବ', 'ചില തവണകൾ വൈകി', 'કેટલાક હપ્તા મોડા'],
  absent: ['సమావేశాలకు తరచూ రారు', 'बैठकों में कम आती हैं', 'Often misses meetings', 'প্রায়ই সভায় আসেন না', 'बैठकांना अनेकदा गैरहजर', 'கூட்டங்களுக்கு அடிக்கடி வருவதில்லை', 'ಸಭೆಗಳಿಗೆ ಹೆಚ್ಚಾಗಿ ಬರುವುದಿಲ್ಲ', 'ବୈଠକକୁ ପ୍ରାୟ ଆସନ୍ତି ନାହିଁ', 'യോഗങ്ങളിൽ പലപ്പോഴും വരാറില്ല', 'બેઠકોમાં ઓછી આવે છે'],
  regular: ['సమావేశాలకు క్రమంగా వస్తారు', 'बैठकों में नियमित आती हैं', 'Comes to meetings regularly', 'নিয়মিত সভায় আসেন', 'बैठकांना नियमित येतात', 'கூட்டங்களுக்கு தவறாமல் வருகிறார்', 'ಸಭೆಗಳಿಗೆ ನಿಯಮಿತವಾಗಿ ಬರುತ್ತಾರೆ', 'ବୈଠକକୁ ନିୟମିତ ଆସନ୍ତି', 'യോഗങ്ങളിൽ പതിവായി വരുന്നു', 'બેઠકોમાં નિયમિત આવે છે'],
  over: ['అప్పు పొదుపుకు 4 రెట్ల కంటే ఎక్కువ', 'कर्ज़ बचत के 4 गुने से ज़्यादा', 'Loan is over 4 times her savings', 'ঋণ সঞ্চয়ের ৪ গুণের বেশি', 'कर्ज बचतीच्या 4 पटीपेक्षा जास्त', 'கடன் சேமிப்பை விட 4 மடங்குக்கு மேல்', 'ಸಾಲ ಉಳಿತಾಯದ 4 ಪಟ್ಟಿಗಿಂತ ಹೆಚ್ಚು', 'ଋଣ ସଞ୍ଚୟର 4 ଗୁଣରୁ ଅଧିକ', 'വായ്പ സമ്പാദ്യത്തിന്റെ 4 ഇരട്ടിയിലധികം', 'લોન બચતના 4 ગણાથી વધુ'],
  within: ['పొదుపు సరిపోతుంది', 'बचत काफ़ी है', 'Her savings cover it well', 'সঞ্চয় যথেষ্ট', 'बचत पुरेशी आहे', 'சேமிப்பு போதுமானது', 'ಉಳಿತಾಯ ಸಾಕಷ್ಟಿದೆ', 'ସଞ୍ଚୟ ଯଥେଷ୍ଟ', 'സമ്പാദ്യം മതിയാകും', 'બચત પૂરતી છે'],
  open: ['పాత అప్పు ఇంకా ఉంది', 'पुराना कर्ज़ बाकी है', 'Still owes on a loan', 'পুরনো ঋণ বাকি', 'जुने कर्ज बाकी आहे', 'பழைய கடன் பாக்கி', 'ಹಳೆಯ ಸಾಲ ಬಾಕಿ ಇದೆ', 'ପୁରୁଣା ଋଣ ବାକି', 'പഴയ വായ്പ ബാക്കി', 'જૂની લોન બાકી છે'],
  big: ['నెలకు కట్టేది చాలా పెరుగుతుంది', 'हर महीने का भुगतान बहुत बढ़ेगा', 'Monthly payment would jump', 'মাসিক কিস্তি অনেক বাড়বে', 'दरमहा रक्कम खूप वाढेल', 'மாதத் தொகை மிகவும் உயரும்', 'ತಿಂಗಳ ಕಂತು ತುಂಬಾ ಹೆಚ್ಚುತ್ತದೆ', 'ମାସିକ ଦେୟ ବହୁତ ବଢ଼ିବ', 'മാസ അടവ് ഏറെ കൂടും', 'માસિક રકમ ઘણી વધશે'],
  few: ['ఇంకా తక్కువ సమావేశాల వివరాలే ఉన్నాయి', 'अभी कम बैठकों का रिकॉर्ड है', 'Only a few meetings on record', 'এখনও অল্প সভার রেকর্ড', 'अजून कमी बैठकांची नोंद', 'சில கூட்டங்களின் பதிவே உள்ளது', 'ಕೆಲವೇ ಸಭೆಗಳ ದಾಖಲೆ ಇದೆ', 'ଅଳ୍ପ ବୈଠକର ରେକର୍ଡ', 'കുറച്ച് യോഗങ്ങളുടെ രേഖ മാത്രം', 'થોડી જ બેઠકોનો રેકોર્ડ'],
  byAi: ['AI అంచనా. నిర్ణయం సంఘానిదే.', 'AI का अनुमान। फ़ैसला समूह का।', 'AI estimate. The group decides.', 'AI অনুমান। সিদ্ধান্ত দলের।', 'AI अंदाज. निर्णय गटाचा.', 'AI மதிப்பீடு. முடிவு குழுவுடையது.', 'AI ಅಂದಾಜು. ತೀರ್ಮಾನ ಗುಂಪಿನದು.', 'AI ଆକଳନ। ନିଷ୍ପତ୍ତି ଗୋଷ୍ଠୀର।', 'AI കണക്ക്. തീരുമാനം സംഘത്തിന്റേത്.', 'AI અંદાજ. નિર્ણય જૂથનો.'],
  byPhone: ['ఫోన్ అంచనా. నిర్ణయం సంఘానిదే.', 'फ़ोन का अनुमान। फ़ैसला समूह का।', 'Phone estimate. The group decides.', 'ফোনের অনুমান। সিদ্ধান্ত দলের।', 'फोनचा अंदाज. निर्णय गटाचा.', 'ஃபோன் மதிப்பீடு. முடிவு குழுவுடையது.', 'ಫೋನ್ ಅಂದಾಜು. ತೀರ್ಮಾನ ಗುಂಪಿನದು.', 'ଫୋନ୍ ଆକଳନ। ନିଷ୍ପତ୍ତି ଗୋଷ୍ଠୀର।', 'ഫോൺ കണക്ക്. തീരുമാനം സംഘത്തിന്റേത്.', 'ફોન અંદાજ. નિર્ણય જૂથનો.'],
  hint: ['పేరు చెప్పండి', 'नाम बोलें', 'Say a name', 'নাম বলুন', 'नाव सांगा', 'பெயரைச் சொல்லுங்கள்', 'ಹೆಸರು ಹೇಳಿ', 'ନାମ କୁହନ୍ତୁ', 'പേര് പറയൂ', 'નામ બોલો'],
  read: ['చదివి చెప్పు', 'पढ़कर सुनाओ', 'Read aloud', 'পড়ে শোনাও', 'वाचून दाखवा', 'படித்துச் சொல்', 'ಓದಿ ಹೇಳಿ', 'ପଢ଼ି ଶୁଣାଅ', 'വായിച്ചു കേൾപ്പിക്കൂ', 'વાંચી સંભળાવો'],
} satisfies Record<string, string[]>;
export type MemberWord = keyof typeof W;
export const mw = (k: MemberWord, lang: Lang) => W[k][ORDER.indexOf(lang)];

const plain = (s: string) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
// "read it out", in the words on the button or the usual short forms
const READ = /\b(read|aloud|chadiv|chaduvu|padh|padho|sunao)|చదివి|చదువు|వినిపించు|पढ़|सुनाओ|পড়ে|শোনাও|वाचून|படித்து|ಓದಿ|ପଢ଼ି|വായിച്ചു|વાંચી/u;
const CAN = /\b(repay|pay (it )?back|default|risk|predict|prediction|return the|teerch|tirch|kattagal|chuka|lauta)|తీర్చగల|కట్టగల|చెల్లించగల|రిస్క్|चुका|लौटा|जोखिम|শোধ|ঝুঁকি|फेड|जोखीम|திருப்ப|ஆபத்து|ತೀರಿಸ|ಅಪಾಯ|ପରିଶୋଧ|ବିପଦ|തിരിച്ചട|ચૂકવી|જોખમ/u;
const WANT = /\b(show|open|details?|analytics|analysis|record|account|about|chupinchu|vivaralu|dikhao|batao)\b|వివరాలు|చూపించు|చూపు|खाता|दिखाओ|बताओ|विवरण|দেখাও|दाखवा|காட்டு|ತೋರಿಸಿ|ଦେଖାଅ|കാണിക്കൂ|બતાવો/u;
const CLOSE = new Set(['close', 'close it', 'close this', 'members', 'show members', 'member list', 'members list', 'all members', 'show all members', 'list', 'mooseyi', 'museyi', 'sabhyulu', 'మూసెయ్', 'మూసేయి', 'మూసివేయి', 'సభ్యులు', 'సభ్యులు చూపించు', 'సభ్యుల జాబితా', 'సభ్యుల లిస్ట్', 'बंद करो', 'सदस्य', 'सदस्य दिखाओ', 'सभी सदस्य', 'সদস্য', 'सदस्य यादी', 'உறுப்பினர்கள்', 'ಸದಸ್ಯರು', 'ସଦସ୍ୟ', 'അംഗങ്ങൾ', 'સભ્યો']);

export type MemberAsk =
  | { do: 'list' } | { do: 'read' } | { do: 'amount'; amount: number | null }
  | { do: 'show'; name: string; amount: number | null } | { do: 'which'; names: string[]; amount: number | null };

/** What a phrase asks of the members box. `open`: her card is on screen, so "20000" or "read it" is about her. */
export function memberAsk(text: string, names: string[], open: boolean): MemberAsk | null {
  const said = plain(text);
  if (!said || said.length > 120) return null;
  if (CLOSE.has(said)) return { do: 'list' };
  if (open && (READ.test(said) || LANGS.some((l) => plain(mw('read', l)) === said))) return { do: 'read' };
  const n = parseLoanRequest(text).amount;
  const amount = typeof n === 'number' && n >= 500 && n <= 200000 ? Math.round(n) : null;
  const can = CAN.test(said);
  // in a longer sentence that asks nothing, a word may only sound like a name ("it may rain"): the online reader takes those
  if (said.split(' ').length > 3 && !amount && !can && !WANT.test(said)) return null;
  const r = matchName(text, names);
  if (r.ambiguous && r.close.length > 1) return { do: 'which', names: r.close, amount };
  if (r.best) return { do: 'show', name: r.best, amount };
  if (open && (amount || can)) return { do: 'amount', amount };
  return null;
}
/** A question about repaying, so it belongs to the loan check and not to the loan step of the meeting. */
export const asksRepay = (text: string) => CAN.test(plain(text));

const GROUP_WORD = /\b(group|sangham|sangam|sangha|samooh|samuh)\b|సంఘ|గ్రూప్|समूह|ग्रुप|गट|দল|குழு|ಗುಂಪು|ಸಂಘ|ଗୋଷ୍ଠୀ|സംഘ|જૂથ/u;
const COMMON = /^(sri|shri|podupu|mahila|group|sangham|sangam|sangha|the|shg)$/i;
/** "switch to Durga group": which saved group was named. The group word is needed, since groups and members share names. */
export function groupSaid<T extends { name: string }>(text: string, groups: T[]): T | null {
  if (!GROUP_WORD.test(plain(text))) return null;
  const own = new Map<string, T[]>();
  for (const g of groups) for (const w of g.name.split(/\s+/)) if (!COMMON.test(w)) own.set(w, [...(own.get(w) ?? []), g]);
  const r = matchName(text, [...own.keys()]);
  const hit = r.best ? own.get(r.best) ?? [] : [];
  return hit.length === 1 ? hit[0] : null;
}
