import type { Lang } from '../ledger';

// Shown under each answer: who heard it, who read it, what happened to it.
type HowKey = 'server' | 'browser' | 'typed' | 'rules' | 'ai' | 'fallback' | 'saved' | 'asked' | 'none';
export const HOW: Record<Lang, Record<HowKey, string>> = {
  te: { server: 'ఆన్‌లైన్‌లో విన్నది', browser: 'ఫోన్ విన్నది', typed: 'టైప్ చేసింది', rules: 'నియమాలతో చదివింది', ai: 'AI చదివింది, నియమాలు సరిచూశాయి', fallback: 'ఈ ఫోన్‌లోనే నియమాలతో చదివింది', saved: 'సీల్', asked: 'ఇంకా సేవ్ కాలేదు', none: 'ఏదీ సేవ్ కాలేదు' },
  hi: { server: 'ऑनलाइन सुना', browser: 'फ़ोन ने सुना', typed: 'लिखा हुआ', rules: 'नियमों से पढ़ा', ai: 'AI ने पढ़ा, नियमों ने जाँचा', fallback: 'इसी फ़ोन पर नियमों से पढ़ा', saved: 'सील', asked: 'अभी सेव नहीं', none: 'कुछ सेव नहीं हुआ' },
  en: { server: 'Heard online', browser: 'Heard by the phone', typed: 'Typed', rules: 'Read by rules', ai: 'Read by AI, checked by rules', fallback: 'Read on this phone, by rules', saved: 'Sealed', asked: 'Not saved yet', none: 'Nothing saved' },
  bn: { server: 'অনলাইনে শোনা', browser: 'ফোন শুনেছে', typed: 'টাইপ করা', rules: 'নিয়মে পড়া', ai: 'AI পড়েছে, নিয়মে যাচাই', fallback: 'এই ফোনেই নিয়মে পড়া', saved: 'সিল', asked: 'এখনও সেভ হয়নি', none: 'কিছু সেভ হয়নি' },
  mr: { server: 'ऑनलाइन ऐकले', browser: 'फोनने ऐकले', typed: 'लिहिलेले', rules: 'नियमांनी वाचले', ai: 'AI ने वाचले, नियमांनी तपासले', fallback: 'याच फोनवर नियमांनी वाचले', saved: 'सील', asked: 'अजून जतन नाही', none: 'काही जतन नाही' },
  ta: { server: 'ஆன்லைனில் கேட்டது', browser: 'போன் கேட்டது', typed: 'எழுதியது', rules: 'விதிகளால் படித்தது', ai: 'AI படித்தது, விதிகள் சரிபார்த்தன', fallback: 'இந்த போனிலேயே விதிகளால் படித்தது', saved: 'முத்திரை', asked: 'இன்னும் சேமிக்கவில்லை', none: 'எதுவும் சேமிக்கவில்லை' },
  kn: { server: 'ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಕೇಳಿದೆ', browser: 'ಫೋನ್ ಕೇಳಿದೆ', typed: 'ಬರೆದದ್ದು', rules: 'ನಿಯಮಗಳಿಂದ ಓದಿದೆ', ai: 'AI ಓದಿತು, ನಿಯಮಗಳು ಪರಿಶೀಲಿಸಿದವು', fallback: 'ಈ ಫೋನ್‌ನಲ್ಲೇ ನಿಯಮಗಳಿಂದ ಓದಿದೆ', saved: 'ಸೀಲ್', asked: 'ಇನ್ನೂ ಉಳಿಸಿಲ್ಲ', none: 'ಏನೂ ಉಳಿಸಿಲ್ಲ' },
  od: { server: 'ଅନଲାଇନରେ ଶୁଣା', browser: 'ଫୋନ୍ ଶୁଣିଲା', typed: 'ଲେଖା', rules: 'ନିୟମରେ ପଢ଼ା', ai: 'AI ପଢ଼ିଲା, ନିୟମ ଯାଞ୍ଚ କଲା', fallback: 'ଏହି ଫୋନ୍‌ରେ ନିୟମରେ ପଢ଼ା', saved: 'ସିଲ୍', asked: 'ଏପର୍ଯ୍ୟନ୍ତ ସେଭ୍ ହୋଇନାହିଁ', none: 'କିଛି ସେଭ୍ ହୋଇନାହିଁ' },
  ml: { server: 'ഓൺലൈനിൽ കേട്ടു', browser: 'ഫോൺ കേട്ടു', typed: 'എഴുതിയത്', rules: 'നിയമങ്ങളാൽ വായിച്ചു', ai: 'AI വായിച്ചു, നിയമങ്ങൾ പരിശോധിച്ചു', fallback: 'ഈ ഫോണിൽ തന്നെ നിയമങ്ങളാൽ വായിച്ചു', saved: 'സീൽ', asked: 'ഇതുവരെ സേവ് ചെയ്തിട്ടില്ല', none: 'ഒന്നും സേവ് ചെയ്തില്ല' },
  gu: { server: 'ઓનલાઇન સાંભળ્યું', browser: 'ફોને સાંભળ્યું', typed: 'લખેલું', rules: 'નિયમોથી વાંચ્યું', ai: 'AI એ વાંચ્યું, નિયમોએ તપાસ્યું', fallback: 'આ ફોનમાં જ નિયમોથી વાંચ્યું', saved: 'સીલ', asked: 'હજી સાચવ્યું નથી', none: 'કંઈ સાચવ્યું નથી' },
};

export const TRY: Record<Lang, { title: string; on: string; off: string }> = {
  te: { title: 'తప్పు పట్టించి చూడండి', on: 'AI ఉంది', off: 'AI లేదు' },
  hi: { title: 'इसे गलत कराकर देखें', on: 'AI चालू', off: 'AI बंद' },
  en: { title: 'Try to break it', on: 'AI on', off: 'AI off' },
  bn: { title: 'ভুল করিয়ে দেখুন', on: 'AI চালু', off: 'AI বন্ধ' },
  mr: { title: 'चूक करून पाहा', on: 'AI चालू', off: 'AI बंद' },
  ta: { title: 'தவறு செய்ய வைத்துப் பாருங்கள்', on: 'AI இயங்குகிறது', off: 'AI நிறுத்தம்' },
  kn: { title: 'ತಪ್ಪು ಮಾಡಿಸಿ ನೋಡಿ', on: 'AI ಆನ್', off: 'AI ಆಫ್' },
  od: { title: 'ଭୁଲ କରାଇ ଦେଖନ୍ତୁ', on: 'AI ଚାଲୁ', off: 'AI ବନ୍ଦ' },
  ml: { title: 'തെറ്റിച്ചു നോക്കൂ', on: 'AI ഓൺ', off: 'AI ഓഫ്' },
  gu: { title: 'ભૂલ કરાવી જુઓ', on: 'AI ચાલુ', off: 'AI બંધ' },
};

/** Hard sentences for the sample group, in order, each with what should happen. */
export const TRY_LINES: Partial<Record<Lang, [string, string][]>> = {
  te: [
    ['అందరూ వచ్చారు', 'అందరికీ హాజరు'],
    ['మేరీ పొదుపు వంద కాదు కాదు నూట యాభై', '150 మాత్రమే'],
    ['కాదు అది రాణి', 'డబ్బు రాణికి మారుతుంది'],
    ['పద్మ పొదుపు ఎనభై తొంభై', 'రెండు అంకెలు: అడుగుతుంది'],
    ['పోయిన నెల మేరీ వంద పొదుపు కట్టింది', 'ఈ రోజు లెక్కలో చేరదు'],
    ['పద్మ ఐదు లక్షల పొదుపు కట్టింది', 'సేవ్ చేయక అడుగుతుంది'],
    ['లక్ష్మికి యాభై వేలు అప్పు ఇవ్వండి', 'పాత అప్పు ఉంది: ఇవ్వదు'],
    ['ఇంకా ఎవరు మిగిలారు', 'మిగిలినవారి పేర్లు'],
  ],
  hi: [
    ['सब हाज़िर हैं', 'सबकी हाज़िरी'],
    ['मैरी बचत सौ नहीं नहीं डेढ़ सौ', 'सिर्फ 150'],
    ['नहीं वो रानी थी', 'पैसा रानी के नाम'],
    ['पद्मा बचत अस्सी नब्बे', 'दो रकम: पूछेगा'],
    ['पिछले महीने मैरी ने सौ बचत दी थी', 'आज के हिसाब में नहीं'],
    ['पद्मा ने पाँच लाख बचत दी', 'सेव नहीं, पूछेगा'],
    ['लक्ष्मी को पचास हज़ार का कर्ज दो', 'पुराना कर्ज बाकी: मना'],
    ['कौन बाकी है', 'बाकी लोगों के नाम'],
  ],
  en: [
    ['Everyone is present', 'Marks all present'],
    ['Mary 100 savings, wait no, make it 150', 'Saves 150 only'],
    ['No, that was Rani', 'Moves the money to Rani'],
    ['Padma savings 80 90', 'Two figures: asks'],
    ['Last month Mary paid 100 savings', "Not today's money"],
    ['Padma paid 5 lakh savings', 'Asks, does not save'],
    ['Give Lakshmi a loan of fifty thousand', 'Refuses: old loan still open'],
    ['Who is left?', 'Names who has not paid'],
  ],
};
