// Spoken-word lists for the seven added languages. Every word here is matched as written (exact), never by sound,
// so the Telugu, Hindi and English fuzzy matching is untouched. Word-list tested only, no native speaker has checked them.
import type { Syn } from '../parser';

type Words = string[];
const syn = (kind: Syn['kind'], key: string, words: Words): Syn => ({ kind, key, words, exact: true });
const split = (s: string): Words => s.split(/\s+/).filter(Boolean);

// 0 to 99 spelled out, one string per language, in order
const BN = split(`শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ
কুড়ি একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ
চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট
ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি
আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি অষ্টাশি ঊননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই`);
const MR = split(`शून्य एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस
वीस एकवीस बावीस तेवीस चोवीस पंचवीस सव्वीस सत्तावीस अठ्ठावीस एकोणतीस तीस एकतीस बत्तीस तेहेतीस चौतीस पस्तीस छत्तीस सदतीस अडतीस एकोणचाळीस
चाळीस एक्केचाळीस बेचाळीस त्रेचाळीस चव्वेचाळीस पंचेचाळीस सेहेचाळीस सत्तेचाळीस अठ्ठेचाळीस एकोणपन्नास पन्नास एक्कावन्न बावन्न त्रेपन्न चोपन्न पंचावन्न छप्पन्न सत्तावन्न अठ्ठावन्न एकोणसाठ
साठ एकसष्ठ बासष्ठ त्रेसष्ठ चौसष्ठ पासष्ठ सहासष्ठ सदुसष्ठ अडुसष्ठ एकोणसत्तर सत्तर एकाहत्तर बाहत्तर त्र्याहत्तर चौऱ्याहत्तर पंच्याहत्तर शहात्तर सत्याहत्तर अठ्ठ्याहत्तर एकोणऐंशी
ऐंशी एक्क्याऐंशी ब्याऐंशी त्र्याऐंशी चौऱ्याऐंशी पंच्याऐंशी शहाऐंशी सत्त्याऐंशी अठ्ठ्याऐंशी एकोणनव्वद नव्वद एक्क्याण्णव ब्याण्णव त्र्याण्णव चौऱ्याण्णव पंच्याण्णव शहाण्णव सत्त्याण्णव अठ्ठ्याण्णव नव्व्याण्णव`);
const GU = split(`શૂન્ય એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ અગિયાર બાર તેર ચૌદ પંદર સોળ સત્તર અઢાર ઓગણીસ
વીસ એકવીસ બાવીસ તેવીસ ચોવીસ પચ્ચીસ છવ્વીસ સત્તાવીસ અઠ્ઠાવીસ ઓગણત્રીસ ત્રીસ એકત્રીસ બત્રીસ તેત્રીસ ચોત્રીસ પાંત્રીસ છત્રીસ સાડત્રીસ અડત્રીસ ઓગણચાલીસ
ચાલીસ એકતાલીસ બેતાલીસ ત્રેતાલીસ ચુમ્માલીસ પિસ્તાલીસ છેતાલીસ સુડતાલીસ અડતાલીસ ઓગણપચાસ પચાસ એકાવન બાવન ત્રેપન ચોપન પંચાવન છપ્પન સત્તાવન અઠ્ઠાવન ઓગણસાઠ
સાઠ એકસઠ બાસઠ ત્રેસઠ ચોસઠ પાંસઠ છાસઠ સડસઠ અડસઠ ઓગણોતેર સિત્તેર એકોતેર બોતેર તોતેર ચુમોતેર પંચોતેર છોતેર સિત્યોતેર ઇઠ્યોતેર ઓગણએંસી
એંસી એક્યાસી બ્યાસી ત્યાસી ચોર્યાસી પંચાસી છ્યાસી સિત્યાસી અઠ્યાસી નેવ્યાસી નેવું એકાણું બાણું ત્રાણું ચોરાણું પંચાણું છન્નું સત્તાણું અઠ્ઠાણું નવ્વાણું`);
// Odia: every number to 49, then the tens; the units after a ten are added by the parser ("ପଚାଶ ପାଞ୍ଚ" is 55)
const OD = split(`ଶୂନ୍ୟ ଏକ ଦୁଇ ତିନି ଚାରି ପାଞ୍ଚ ଛଅ ସାତ ଆଠ ନଅ ଦଶ ଏଗାର ବାର ତେର ଚଉଦ ପନ୍ଦର ଷୋହଳ ସତର ଅଠର ଊଣେଇଶ
କୋଡ଼ିଏ ଏକୋଇଶ ବାଇଶ ତେଇଶ ଚବିଶ ପଚିଶ ଛବିଶ ସାତାଇଶ ଅଠାଇଶ ଊନତିରିଶ ତିରିଶ ଏକତିରିଶ ବତିଶ ତେତିଶ ଚଉତିଶ ପଞ୍ଚତିଶ ଛତିଶ ସଂଇତିଶ ଅଠତିଶ ଊନଚାଳିଶ
ଚାଳିଶ ଏକଚାଳିଶ ବୟାଳିଶ ତେୟାଳିଶ ଚଉରାଳିଶ ପଞ୍ଚଚାଳିଶ ଛୟାଳିଶ ସତଚାଳିଶ ଅଠଚାଳିଶ ଊନପଚାଶ`);
const OD_TENS: [number, Words][] = [[50, ['ପଚାଶ']], [60, ['ଷାଠିଏ']], [70, ['ସତୁରି', 'ସତୁରୀ']], [80, ['ଅଶୀ']], [90, ['ନବେ']]];

// Tamil, Kannada and Malayalam: units, teens and tens are listed, the compounds (21, 22 ...) are built from them
interface Dravidian { units: Words; teens: Words; tens: Words; stems: Words; join: (stem: string, unit: string) => Words }
const SIGN: Record<string, string> = { 'அ': '', 'ஆ': 'ா', 'இ': 'ி', 'ஈ': 'ீ', 'உ': 'ு', 'ஊ': 'ூ', 'எ': 'ெ', 'ஏ': 'ே', 'ஐ': 'ை', 'ஒ': 'ொ', 'ஓ': 'ோ',
  'ಅ': '', 'ಆ': 'ಾ', 'ಇ': 'ಿ', 'ಈ': 'ೀ', 'ಉ': 'ು', 'ಊ': 'ೂ', 'ಎ': 'ೆ', 'ಏ': 'ೇ', 'ಐ': 'ೈ', 'ಒ': 'ೊ', 'ಓ': 'ೋ',
  'ആ': 'ാ', 'ഇ': 'ി', 'ഈ': 'ീ', 'ഉ': 'ു', 'ഊ': 'ൂ', 'എ': 'െ', 'ഏ': 'േ', 'ഐ': 'ൈ', 'ഒ': 'ൊ', 'ഓ': 'ോ', 'അ': '' };
// stem ends in a consonant with its short vowel (இருபத்த, ಇಪ್ಪತ್ತ): with a vowel-first unit the vowel becomes a sign on that consonant
const elide = (stem: string, unit: string) => {
  const sign = SIGN[unit[0]];
  return sign === undefined ? null : stem.slice(0, -1) + stem.slice(-1) + sign + unit.slice(1);
};
const compounds = (d: Dravidian): [number, Words][] => {
  const out: [number, Words][] = [];
  d.stems.forEach((stem, t) => d.units.slice(1).forEach((u, i) => {
    out.push([(t + 2) * 10 + i + 1, d.join(stem, u)]);
  }));
  return out;
};
const TA: Dravidian = {
  units: split('பூஜ்யம் ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது'),
  teens: split('பத்து பதினொன்று பன்னிரண்டு பதிமூன்று பதினான்கு பதினைந்து பதினாறு பதினேழு பதினெட்டு பத்தொன்பது'),
  tens: split('இருபது முப்பது நாற்பது ஐம்பது அறுபது எழுபது எண்பது தொண்ணூறு'),
  stems: split('இருபத்த முப்பத்த நாற்பத்த ஐம்பத்த அறுபத்த எழுபத்த எண்பத்த தொண்ணூற்ற'),
  join: (s, u) => [s + 'ு' + u, elide(s, u)].filter((w): w is string => !!w),
};
const KN: Dravidian = {
  units: split('ಸೊನ್ನೆ ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು ಆರು ಏಳು ಎಂಟು ಒಂಬತ್ತು'),
  teens: split('ಹತ್ತು ಹನ್ನೊಂದು ಹನ್ನೆರಡು ಹದಿಮೂರು ಹದಿನಾಲ್ಕು ಹದಿನೈದು ಹದಿನಾರು ಹದಿನೇಳು ಹದಿನೆಂಟು ಹತ್ತೊಂಬತ್ತು'),
  tens: split('ಇಪ್ಪತ್ತು ಮೂವತ್ತು ನಲವತ್ತು ಐವತ್ತು ಅರವತ್ತು ಎಪ್ಪತ್ತು ಎಂಬತ್ತು ತೊಂಬತ್ತು'),
  stems: split('ಇಪ್ಪತ್ತ ಮೂವತ್ತ ನಲವತ್ತ ಐವತ್ತ ಅರವತ್ತ ಎಪ್ಪತ್ತ ಎಂಬತ್ತ ತೊಂಬತ್ತ'),
  join: (s, u) => [s + u, elide(s, u)].filter((w): w is string => !!w),
};
const ML: Dravidian = {
  units: split('പൂജ്യം ഒന്ന് രണ്ട് മൂന്ന് നാല് അഞ്ച് ആറ് ഏഴ് എട്ട് ഒമ്പത്'),
  teens: split('പത്ത് പതിനൊന്ന് പന്ത്രണ്ട് പതിമൂന്ന് പതിനാല് പതിനഞ്ച് പതിനാറ് പതിനേഴ് പതിനെട്ട് പത്തൊമ്പത്'),
  tens: split('ഇരുപത് മുപ്പത് നാല്പത് അമ്പത് അറുപത് എഴുപത് എൺപത് തൊണ്ണൂറ്'),
  stems: split('ഇരുപത്തി മുപ്പത്തി നാല്പത്തി അമ്പത്തി അറുപത്തി എഴുപത്തി എൺപത്തി തൊണ്ണൂറ്റി'),
  join: (s, u) => [s + u, SIGN[u[0]] === undefined ? s + u : s + 'യ' + SIGN[u[0]] + u.slice(1)],
};
const dravidian = (d: Dravidian): [number, Words][] => [
  ...d.units.map((w, i): [number, Words] => [i, [w]]),
  ...d.teens.map((w, i): [number, Words] => [10 + i, [w]]),
  ...d.tens.map((w, i): [number, Words] => [(i + 2) * 10, [w]]),
  ...compounds(d),
];
const indic = (list: Words): [number, Words][] => list.map((w, i) => [i, [w]]);

// Spelled-out numbers for every language: value -> words. Hundreds, thousands and lakh are the multipliers.
const NUMBERS: [number, Words][] = [
  ...indic(BN), ...indic(MR), ...indic(GU), ...indic(OD),
  ...OD_TENS.map(([n, w]): [number, Words] => [n, w]),
  ...dravidian(TA), ...dravidian(KN), ...dravidian(ML),
  // spoken short forms before a multiplier, and romanised forms
  [1, ['ஒரு', 'ஒண்ணு', 'ಒಂದ', 'ഒരു', 'ଗୋଟିଏ', 'ondu', 'ondru', 'onnu', 'oru', 'ekta', 'ekti']],
  [2, ['இரு', 'ரெண்டு', 'ಎರಡ', 'dui', 'randu', 'irandu', 'eradu', 'rendu', 'doi']],
  [3, ['tini', 'moonu', 'mooru', 'moondru', 'tran', 'teen']],
  [4, ['chari', 'nalu', 'naalu', 'naalku', 'nangu', 'nalku']],
  [5, ['pach', 'ainthu', 'aindu', 'anju']],
  [6, ['chhoy', 'chhay', 'saha', 'chhaw']],
  [7, ['elu', 'ezhu', 'yezhu']],
  [8, ['aath', 'ettu', 'entu']],
  [9, ['noy', 'nawa', 'onbathu', 'ombattu', 'ombathu']],
  [10, ['dosh', 'daha', 'dasa', 'pathu', 'hattu']],
  [20, ['kuri', 'vees', 'irubathu', 'irupathu', 'ippattu', 'irupath']],
  [30, ['trish', 'tees', 'mupathu', 'moovattu', 'muppathu']],
  [40, ['chollish', 'chalis', 'chaalis', 'nalupathu', 'naarpathu', 'nalavattu']],
  [50, ['ponchash', 'pannas', 'pachas', 'ainbathu', 'aivattu', 'ambathu']],
  [60, ['arubathu', 'aravattu', 'arupath']],
  [70, ['sottor', 'sattar', 'sittair', 'ezhubathu', 'eppattu', 'ezhupath']],
  [80, ['ashi', 'enbathu', 'embattu']],
  [90, ['nobboi', 'navvad', 'thonnuru', 'tombattu', 'thonnooru']],
];

// fused hundreds and thousands that the Dravidian languages say as one word
const FUSED: [number, Words][] = [
  [200, ['બસો', 'இருநூறு', 'ಇನ್ನೂರು', 'ഇരുനൂറ്']], [300, ['முன்னூறு', 'ಮುನ್ನೂರು', 'മുന്നൂറ്']], [400, ['நானூறு', 'ನಾನೂರು', 'നാനൂറ്']],
  [500, ['ஐந்நூறு', 'ஐநூறு', 'ಐನೂರು', 'അഞ്ഞൂറ്']], [600, ['அறுநூறு', 'ಆರುನೂರು', 'അറുനൂറ്']], [700, ['எழுநூறு', 'ಏಳುನೂರು', 'എഴുനൂറ്']],
  [800, ['எண்ணூறு', 'ಎಂಟುನೂರು', 'എണ്ണൂറ്']], [900, ['தொள்ளாயிரம்', 'ಒಂಬೈನೂರು', 'തൊള്ളായിരം']],
  [2000, ['இரண்டாயிரம்', 'ಎರಡು ಸಾವಿರ', 'രണ്ടായിരം']], [3000, ['மூவாயிரம்', 'മൂവായിരം']], [4000, ['நாலாயிரம்', 'നാലായിരം']],
  [5000, ['ஐயாயிரம்', 'അയ്യായിരം']], [6000, ['ஆறாயிரம்', 'ആറായിരം']], [7000, ['ஏழாயிரம்', 'ഏഴായിരം']], [8000, ['எட்டாயிரம்', 'എട്ടായിരം']],
  [9000, ['ஒன்பதாயிரம்', 'ഒമ്പതിനായിരം']], [10000, ['பத்தாயிரம்', 'ಹತ್ತು ಸಾವಿರ', 'പതിനായിരം']],
];
const MULT: [number, Words][] = [
  [100, ['শো', 'শত', 'शे', 'शेकडा', 'शंभर', 'સો', 'ଶହ', 'ଶହେ', 'நூறு', 'நூற்று', 'ನೂರು', 'നൂറ്', 'നൂറു', 'shambhar', 'sho', 'shahe', 'nooru', 'nuru']],
  [1000, ['হাজার', 'हजार', 'હજાર', 'ହଜାର', 'ஆயிரம்', 'ஆயிரத்து', 'ಸಾವಿರ', 'ആയിരം', 'hajar', 'hazar', 'ayiram', 'aayiram', 'saavira', 'savira']],
  [100000, ['লক্ষ', 'লাখ', 'लाख', 'લાખ', 'ଲକ୍ଷ', 'லட்சம்', 'லட்சத்து', 'ಲಕ್ಷ', 'ലക്ഷം', 'lokkho', 'laksham', 'latcham']],
];

// Field and command words, all seven languages together (the scripts do not overlap, apart from Marathi and Hindi)
const FIELDS: Record<string, Words> = {
  savings: ['সঞ্চয়', 'সঞ্চয়', 'sonchoy', 'sanchay', 'बचत', 'બચત', 'ସଞ୍ଚୟ', 'sanchaya', 'சேமிப்பு', 'semippu', 'ಉಳಿತಾಯ', 'ulitaya', 'ulithaya', 'സമ്പാദ്യം', 'sambadyam'],
  instalment: ['কিস্তি', 'kisti', 'हप्ता', 'हफ्ता', 'hapta', 'haphta', 'હપ્તો', 'હપ્તા', 'hapto', 'କିସ୍ତି', 'kisti', 'தவணை', 'thavanai', 'tavanai', 'ಕಂತು', 'kantu', 'kanthu', 'തവണ', 'thavana', 'tavana'],
  interest: ['সুদ', 'sud', 'sudh', 'व्याज', 'vyaj', 'vyaaj', 'વ્યાજ', 'vyaj', 'ସୁଧ', 'sudha', 'வட்டி', 'vatti', 'ಬಡ್ಡಿ', 'baddi', 'പലിശ', 'palisha', 'palisa'],
  loan: ['ঋণ', 'লোন', 'rin', 'कर्ज', 'karj', 'લોન', 'ଋଣ', 'ଲୋନ', 'runa', 'கடன்', 'kadan', 'ಸಾಲ', 'saala', 'sala', 'വായ്പ', 'vaypa', 'vayppa'],
  fine: ['জরিমানা', 'jorimana', 'दंड', 'dand', 'દંડ', 'dand', 'ଜରିମାନା', 'jarimana', 'அபராதம்', 'abaradham', 'ದಂಡ', 'danda', 'പിഴ', 'pizha'],
};
const CMDS: Record<string, Words> = {
  yes: ['হ্যাঁ', 'হাঁ', 'ঠিক আছে', 'ঠিক', 'thik ache', 'हो', 'होय', 'बरोबर', 'ठीक आहे', 'hoy', 'barobar', 'હા', 'બરાબર', 'ભલે', 'ha ji', 'barabar', 'ହଁ', 'ହଁ ଠିକ୍', 'ଠିକ୍ ଅଛି', 'han', 'thik achi', 'ஆம்', 'சரி', 'ஆமா', 'aam', 'sari', 'ಹೌದು', 'ಸರಿ', 'houdu', 'sari', 'അതെ', 'ശരി', 'athe', 'sheri', 'shari'],
  no: ['ঠিক নয়', 'ঠিক না', 'সঠিক নয়', 'না', 'ভুল', 'বেঠিক', 'bhul', 'नाही', 'चूक', 'चुकीचे', 'nahi', 'chuk', 'ના', 'નહીં', 'ખોટું', 'khotu', 'ନା', 'ନାହିଁ', 'ଭୁଲ', 'nahin', 'bhul', 'இல்லை', 'தவறு', 'illai', 'thavaru', 'ಇಲ್ಲ', 'ತಪ್ಪು', 'illa', 'tappu', 'അല്ല', 'തെറ്റ്', 'alla', 'thettu'],
  present: ['আছি', 'এসেছি', 'এসেছে', 'উপস্থিত', 'achi', 'esechi', 'upasthit', 'हजर', 'आहे', 'आले', 'आलो', 'आली', 'उपस्थित', 'aale', 'aalo', 'છું', 'છે', 'આવ્યા', 'આવી', 'આવ્યો', 'હાજર', 'chhu', 'aavya', 'ଅଛି', 'ଆସିଛି', 'ଉପସ୍ଥିତ', 'asichi', 'achhi', 'வந்தேன்', 'வந்தாள்', 'வந்தார்', 'இருக்கிறேன்', 'இருக்கேன்', 'உள்ளேன்', 'vandhen', 'vanthen', 'irukken', 'ಇದ್ದೇನೆ', 'ಬಂದಿದ್ದೇನೆ', 'ಬಂದರು', 'ಬಂದಿದ್ದಾರೆ', 'ಹಾಜರು', 'iddene', 'bandiddene', 'ഉണ്ട്', 'വന്നു', 'ഹാജർ', 'വന്നിട്ടുണ്ട്', 'undu', 'vannu'],
  absent: ['আসেনি', 'আসিনি', 'নেই', 'অনুপস্থিত', 'aseni', 'asini', 'आले नाही', 'आली नाही', 'आलो नाही', 'आलेले नाही', 'अनुपस्थित', 'गैरहजर', 'ale nahi', 'aali nahi', 'આવ્યા નથી', 'આવી નથી', 'આવ્યો નથી', 'ગેરહાજર', 'નથી', 'aavya nathi', 'ଆସିନାହିଁ', 'ଆସିନାହାଁନ୍ତି', 'ଅନୁପସ୍ଥିତ', 'ଆସି ନାହିଁ', 'asinahin', 'வரவில்லை', 'வரல', 'வரலை', 'வரமாட்டேன்', 'வரவில்லை', 'varavillai', 'varala', 'ಬಂದಿಲ್ಲ', 'ಬರಲಿಲ್ಲ', 'ಗೈರು', 'ಗೈರುಹಾಜರು', 'bandilla', 'baralilla', 'വന്നിട്ടില്ല', 'വന്നില്ല', 'ഹാജരില്ല', 'vannilla', 'vannittilla'],
  next: ['পরের', 'পরবর্তী', 'পরে', 'porer', 'porobarti', 'पुढचे', 'पुढचा', 'पुढची', 'पुढे', 'pudhche', 'pudhcha', 'આગળ', 'પછીનું', 'બીજું', 'aagal', 'ପରବର୍ତ୍ତୀ', 'ପରେ', 'ଆଗକୁ', 'parabartti', 'அடுத்து', 'அடுத்தது', 'அடுத்த', 'aduthu', 'adutthu', 'ಮುಂದಿನದು', 'ಮುಂದೆ', 'ಮುಂದಿನ', 'mundinadu', 'munde', 'അടുത്തത്', 'അടുത്ത', 'adutha', 'aduthath'],
  pause: ['থামো', 'দাঁড়াও', 'থামুন', 'thamo', 'थांबा', 'थांब', 'thamba', 'ઊભા રહો', 'થોભો', 'રોકો', 'thobho', 'ଅଟକ', 'ରୁଅ', 'atak', 'நில்லுங்கள்', 'நிறுத்து', 'நில்', 'nillunga', 'niruthu', 'ನಿಲ್ಲಿಸಿ', 'ನಿಲ್ಲು', 'ನಿಲ್ಲಿಸು', 'nillisi', 'നിൽക്കൂ', 'നിർത്തൂ', 'നിർത്ത്', 'nirthu'],
  balance: ['ব্যালেন্স', 'ব্যালান্স', 'বাকি কত', 'আমার ব্যালেন্স কত', 'byalens', 'शिल्लक', 'बॅलन्स', 'बॅलेन्स', 'माझी शिल्लक किती', 'shillak', 'બેલેન્સ', 'બાકી કેટલી', 'મારી બાકી કેટલી', 'baki ketli', 'ବାକି କେତେ', 'ମୋ ବାକି କେତେ', 'ବାଲାନ୍ସ', 'baki kete', 'இருப்பு', 'பேலன்ஸ்', 'என் இருப்பு எவ்வளவு', 'iruppu', 'ಬಾಕಿ', 'ಬ್ಯಾಲೆನ್ಸ್', 'ನನ್ನ ಬಾಕಿ ಎಷ್ಟು', 'baaki', 'ബാക്കി', 'ബാലൻസ്', 'എന്റെ ബാക്കി എത്ര', 'ബാക്കി എത്ര', 'bakki'],
  passbook: ['পাসবই', 'পাসবুক', 'pasbuk', 'पासबुक', 'पास बुक', 'પાસબુક', 'પાસ બુક', 'ପାସବୁକ୍', 'ପାସ୍ ବୁକ୍', 'பாஸ்புக்', 'பாஸ் புக்', 'ಪಾಸ್‌ಬುಕ್', 'ಪಾಸ್ ಬುಕ್', 'ಪಾಸ್ಬುಕ್', 'പാസ്ബുക്ക്', 'പാസ് ബുക്ക്'],
  months: ['মাস', 'মাসের', 'mash', 'masher', 'महिने', 'महिन्यांचे', 'महिना', 'mahine', 'mahinyanche', 'મહિના', 'મહિનાની', 'mahina', 'ମାସ', 'ମାସର', 'masa', 'மாதம்', 'மாதங்கள்', 'மாதத்தில்', 'maatham', 'matham', 'ತಿಂಗಳು', 'ತಿಂಗಳ', 'tingalu', 'thingalu', 'മാസം', 'മാസത്തേക്ക്', 'masam'],
  want: ['চাই', 'দরকার', 'লাগবে', 'dorkar', 'lagbe', 'हवे', 'हवी', 'पाहिजे', 'pahije', 'જોઈએ', 'joie', 'joiye', 'ଦରକାର', 'ଦରକାରୀ', 'darkar', 'வேண்டும்', 'வேணும்', 'venum', 'vendum', 'ಬೇಕು', 'beku', 'വേണം', 'venam', 'venam'],
  for: ['জন্য', 'জন্যে', 'jonno', 'jonne', 'साठी', 'sathi', 'માટે', 'ପାଇଁ', 'paain', 'காக', 'ஆக', 'kaaga', 'ಗಾಗಿ', 'ಕ್ಕೆ', 'gagi', 'വേണ്ടി', 'venti', 'vendi'],
  rupee: ['টাকা', 'taka', 'रुपये', 'रुपया', 'रुपयांचे', 'rupaye', 'રૂપિયા', 'રૂપિયો', 'રૂપિયાની', 'rupiya', 'rupiyo', 'ଟଙ୍କା', 'tanka', 'ரூபாய்', 'ரூபா', 'rubai', 'rupai', 'ರೂಪಾಯಿ', 'ರೂ', 'rupayi', 'രൂപ', 'രൂപയുടെ', 'roopa', 'rupa'],
  percent: ['শতাংশ', 'শতকরা', 'shotangsho', 'शेकडा', 'टक्के', 'टक्का', 'takke', 'ટકા', 'ଶତକଡ଼ା', 'ପ୍ରତିଶତ', 'shatakada', 'சதவீதம்', 'சதம்', 'shathaveedham', 'ಶೇಕಡಾ', 'ಶೇಕಡ', 'ಪ್ರತಿಶತ', 'shekada', 'ശതമാനം', 'ശതമാനം', 'shathamanam'],
  year: ['বছর', 'বছরের', 'bochor', 'বৎসর', 'वर्ष', 'वर्षे', 'वर्षाचे', 'varsh', 'varshe', 'વર્ષ', 'વર્ષની', 'varsh', 'ବର୍ଷ', 'ବର୍ଷର', 'barsha', 'வருடம்', 'ஆண்டு', 'வருடங்கள்', 'varudam', 'aandu', 'ವರ್ಷ', 'ವರ್ಷಗಳು', 'varsha', 'വർഷം', 'വർഷങ്ങൾ', 'varsham', 'varshangal'],
  nextmonth: ['পরের মাসে', 'আগামী মাসে', 'porer mashe', 'पुढच्या महिन्यात', 'पुढील महिन्यात', 'pudhchya mahinyat', 'આવતા મહિને', 'આગલા મહિને', 'aavta mahine', 'ଆସନ୍ତା ମାସରେ', 'ପରବର୍ତ୍ତୀ ମାସରେ', 'asanta masare', 'அடுத்த மாதம்', 'வரும் மாதம்', 'aduttha maatham', 'ಮುಂದಿನ ತಿಂಗಳು', 'ಮುಂದಿನ ತಿಂಗಳಿಗೆ', 'mundina tingalu', 'അടുത്ത മാസം', 'അടുത്ത മാസത്തിൽ', 'adutha masam'],
  refuse: ['দেবেন না', 'দিও না', 'বাতিল', 'দেব না', 'debena na', 'batil', 'देऊ नका', 'नको', 'रद्द', 'deu naka', 'nako', 'ના આપો', 'નહીં આપો', 'રદ', 'na apo', 'ଦିଅନାହିଁ', 'ଦିଅ ନାହିଁ', 'ବାତିଲ', 'dianahin', 'கொடுக்காதே', 'கொடுக்க வேண்டாம்', 'வேண்டாம்', 'ரத்து', 'kodukkadhe', 'vendam', 'ಕೊಡಬೇಡಿ', 'ಬೇಡ', 'ರದ್ದು', 'kodabedi', 'beda', 'കൊടുക്കണ്ട', 'വേണ്ട', 'റദ്ദ്', 'kodukkenda', 'venda'],
  given: ['দিন', 'দিয়ে দিন', 'দাও', 'দেওয়া হোক', 'diye din', 'द्या', 'देऊन टाका', 'मंजूर', 'dya', 'manjur', 'આપો', 'આપી દો', 'મંજૂર', 'apo', 'ଦିଅ', 'ଦିଅନ୍ତୁ', 'ଦେଇଦିଅ', 'ମଞ୍ଜୁର', 'dianta', 'கொடு', 'கொடுங்கள்', 'கொடுத்துவிடு', 'அனுமதி', 'kodu', 'kodungal', 'ಕೊಡಿ', 'ಕೊಡು', 'ಕೊಟ್ಟುಬಿಡಿ', 'ಮಂಜೂರು', 'kodi', 'kodu', 'കൊടുക്കൂ', 'കൊടുക്കുക', 'കൊടുത്തോളൂ', 'അനുവദിക്കൂ', 'kodukku'],
  sendfile: ['ফাইল পাঠাও', 'ফাইল পাঠান', 'file pathao', 'फाइल पाठवा', 'फाईल पाठवा', 'file pathva', 'ફાઇલ મોકલો', 'ફાઈલ મોકલો', 'file moklo', 'ଫାଇଲ୍ ପଠାଅ', 'ଫାଇଲ ପଠାଅ', 'file pathao', 'கோப்பை அனுப்பு', 'கோப்பு அனுப்பு', 'file anuppu', 'ಫೈಲ್ ಕಳುಹಿಸಿ', 'ಫೈಲ್ ಕಳಿಸಿ', 'file kaluhisi', 'ഫയൽ അയക്കൂ', 'ഫയൽ അയയ്ക്കൂ', 'file ayakku'],
  repeat: ['আবার বলো', 'আবার বলুন', 'abar bolo', 'पुन्हा सांगा', 'परत सांगा', 'punha sanga', 'ફરી કહો', 'ફરીથી કહો', 'fari kaho', 'ପୁଣି କୁହ', 'ପୁଣି କୁହନ୍ତୁ', 'puni kuha', 'மறுபடி சொல்லுங்கள்', 'திரும்பச் சொல்', 'marupadi sollunga', 'ಮತ್ತೆ ಹೇಳಿ', 'ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ', 'matte heli', 'വീണ്ടും പറയൂ', 'ഒന്നുകൂടി പറയൂ', 'veendum parayu'],
  all: ['সব বাকি দিন', 'সব ঠিক আছে', 'सगळे ठरल्याप्रमाणे', 'બધું નિયમ મુજબ', 'ସବୁ ଠିକ୍ ଅଛି', 'எல்லாம் வழக்கம்போல்', 'ಎಲ್ಲವೂ ಯಥಾವತ್ತು', 'എല്ലാം പതിവുപോലെ'],
};

// "meeting start" and "meeting end": a meeting word with a verb, in each language
const MEETING: Words = ['মিটিং', 'সভা', 'বৈঠক', 'बैठक', 'मीटिंग', 'सभा', 'બેઠક', 'મીટિંગ', 'સભા', 'ବୈଠକ', 'ମିଟିଂ', 'ସଭା', 'கூட்டம்', 'கூட்டத்தை', 'கூட்டத்தைத்', 'மீட்டிங்', 'ಸಭೆ', 'ಮೀಟಿಂಗ್', 'യോഗം', 'യോഗം', 'മീറ്റിംഗ്'];
const START: Words = ['শুরু করো', 'শুরু করুন', 'শুরু', 'सुरू करा', 'सुरू', 'सुरुवात करा', 'શરૂ કરો', 'શરૂ', 'ଆରମ୍ଭ କର', 'ଆରମ୍ଭ କରନ୍ତୁ', 'ଆରମ୍ଭ', 'தொடங்கு', 'தொடங்குங்கள்', 'ஆரம்பி', 'ஆரம்பிக்கலாம்', 'ಶುರು ಮಾಡಿ', 'ಶುರು', 'ಆರಂಭ', 'തുടങ്ങൂ', 'തുടങ്ങുക', 'ആരംഭിക്കൂ'];
const END: Words = ['শেষ', 'শেষ করো', 'শেষ হলো', 'সমাপ্ত', 'संपली', 'संपवा', 'समाप्त', 'પૂરી', 'પૂરું', 'સમાપ્ત', 'ଶେଷ', 'ଶେଷ କର', 'ସମାପ୍ତ', 'முடிந்தது', 'முடி', 'முடிவு', 'ಮುಗಿಯಿತು', 'ಮುಗಿಸಿ', 'ಮುಕ್ತಾಯ', 'അവസാനിപ്പിക്കൂ', 'കഴിഞ്ഞു', 'അവസാനം'];
const pairs = (verbs: Words) => MEETING.flatMap((m) => verbs.map((v) => `${m} ${v}`));
const ROMAN_MEETING: Words[] = [
  ['meeting shuru koro', 'meeting shuru korun', 'meeting suru kara', 'meeting shesh', 'meeting shesh koro'],
  ['baithak suru kara', 'baithak sampli', 'meeting suru kara', 'meeting sampli'],
  ['betak sharu karo', 'meeting sharu karo', 'meeting puri'],
  ['baithak arambha kara', 'baithak sesha', 'meeting sesha'],
  ['koottam thodangu', 'meeting thodangu', 'koottam mudinthathu', 'meeting mudinthathu'],
  ['sabhe shuru madi', 'sabhe mugiyitu', 'meeting shuru madi', 'meeting mugiyitu'],
  ['yogam thudangu', 'yogam avasanippikku', 'meeting thudangu', 'meeting avasanippikku'],
];

const merged = (list: [number, Words][]): Syn[] => {
  const by = new Map<number, Set<string>>();
  for (const [n, ws] of list) { if (!by.has(n)) by.set(n, new Set()); ws.forEach((w) => by.get(n)!.add(w)); }
  return [...by].map(([n, ws]) => syn('num', String(n), [...ws]));
};

const START_ROMAN = ROMAN_MEETING.map((l) => l.filter((w) => !/(shesh|sampli|puri|sesha|mudin|mugiyitu|avasan)/.test(w))).flat();
const END_ROMAN = ROMAN_MEETING.map((l) => l.filter((w) => /(shesh|sampli|puri|sesha|mudin|mugiyitu|avasan)/.test(w))).flat();

export const EXTRA_SYNONYMS: Syn[] = [
  ...merged([...NUMBERS, ...FUSED]),
  ...MULT.map(([n, w]) => syn('mult', String(n), w)),
  ...Object.entries(FIELDS).map(([k, w]) => syn('field', k, w)),
  ...Object.entries(CMDS).map(([k, w]) => syn('cmd', k, w)),
  syn('cmd', 'start', [...pairs(START), ...START.filter((w) => !w.includes(' ')), ...START_ROMAN, 'கூட்டத்தைத் தொடங்கு']),
  syn('cmd', 'close', [...pairs(END), ...END_ROMAN]),
];

// loan purposes: goats, buffalo, cow, education, medical, wedding, business, farming
export const EXTRA_PURPOSES: Record<string, string> = Object.fromEntries(([
  ['goats', ['ছাগল', 'ছাগলের', 'শেळी', 'शेळ्या', 'शेळ्यांसाठी', 'બકરી', 'બકરીઓ', 'ଛେଳି', 'ஆடு', 'ஆடுகள்', 'ஆடுகளுக்காக', 'ಮೇಕೆ', 'ಮೇಕೆಗಳಿಗೆ', 'ആട്', 'ആടിനു', 'ആടുകൾ', 'chagol', 'sheli', 'bakri', 'chheli', 'aadu', 'meke', 'aatu']],
  ['buffalo', ['মহিষ', 'म्हैस', 'म्हशी', 'ભેંસ', 'ભેંસો', 'ମଇଁଷି', 'எருமை', 'ಎಮ್ಮೆ', 'എരുമ', 'mohish', 'mhais', 'bhens', 'erumai', 'emme', 'eruma']],
  ['cow', ['গরু', 'গাই', 'गाय', 'गायी', 'ગાય', 'ଗାଈ', 'பசு', 'மாடு', 'ಹಸು', 'പശു', 'goru', 'gaay', 'pasu', 'hasu']],
  ['education', ['পড়াশোনা', 'শিক্ষা', 'শিক্ষার', 'शिक्षण', 'शिक्षा', 'शाळा', 'ભણતર', 'શિક્ષણ', 'શાળા', 'ଶିକ୍ଷା', 'ପାଠପଢ଼ା', 'கல்வி', 'படிப்பு', 'ಶಿಕ್ಷಣ', 'ಓದು', 'വിദ്യാഭ്യാസം', 'പഠനം', 'porashona', 'shikshan', 'shikshana', 'kalvi', 'padippu', 'vidyabhyasam']],
  ['medical', ['চিকিৎসা', 'ওষুধ', 'হাসপাতাল', 'उपचार', 'दवाखाना', 'औषध', 'સારવાર', 'દવા', 'દવાખાનું', 'ଚିକିତ୍ସା', 'ଔଷଧ', 'மருத்துவம்', 'சிகிச்சை', 'மருந்து', 'ಚಿಕಿತ್ಸೆ', 'ಆಸ್ಪತ್ರೆ', 'ಔಷಧ', 'ചികിത്സ', 'ആശുപത്രി', 'മരുന്ന്', 'chikitsa', 'upchar', 'sarvar', 'maruthuvam', 'chikitse']],
  ['wedding', ['বিয়ে', 'বিবাহ', 'लग्न', 'लग्नासाठी', 'લગ્ન', 'ବିବାହ', 'ବିହା', 'திருமணம்', 'கல்யாணம்', 'ಮದುವೆ', 'വിവാഹം', 'കല്യാണം', 'biye', 'lagna', 'lagn', 'thirumanam', 'maduve', 'vivaham']],
  ['business', ['ব্যবসা', 'व्यवसाय', 'दुकान', 'વેપાર', 'ધંધો', 'ଧନ୍ଦା', 'ବ୍ୟବସାୟ', 'வியாபாரம்', 'தொழில்', 'ವ್ಯಾಪಾರ', 'ಅಂಗಡಿ', 'വ്യാപാരം', 'കട', 'bebsha', 'vyavsay', 'vepar', 'viyabaram', 'vyapara']],
  ['farming', ['চাষ', 'কৃষি', 'শেতী', 'शेती', 'ખેતી', 'ଚାଷ', 'விவசாயம்', 'ಕೃಷಿ', 'ವ್ಯವಸಾಯ', 'കൃഷി', 'chash', 'sheti', 'kheti', 'vivasayam', 'krishi']],
] as [string, Words][]).flatMap(([p, ws]) => ws.map((w) => [w, p])));
