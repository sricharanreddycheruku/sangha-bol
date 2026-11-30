// Words said and shown by the feature modules, in all ten languages.
import { inr } from '../i18n';
import type { Texts } from '../lang';
import type { Lang } from '../ledger';

export type L3 = 'te' | 'hi' | 'en';
export type { Texts };

/** The text for a language; a language without its own words gets English. */
export const say = (t: Partial<Record<string, string>>, lang: string): string => t[lang] ?? t.en ?? '';

const n = (v: number) => '₹' + inr(v);
type Cash = 'match' | 'off' | 'uncounted';
type Fact = 'amount' | 'months' | 'instalment';

const CASH: Record<Lang, Record<Cash, string>> = {
  te: { match: 'పెట్టెలో డబ్బు పుస్తకంతో సరిపోయింది.', off: 'పెట్టెలో డబ్బు పుస్తకంతో సరిపోలేదు.', uncounted: 'పెట్టె డబ్బు ఇంకా లెక్కపెట్టలేదు.' },
  hi: { match: 'डिब्बे का पैसा बही से मिल गया।', off: 'डिब्बे का पैसा बही से नहीं मिला।', uncounted: 'डिब्बे का पैसा अभी गिना नहीं गया।' },
  en: { match: 'Cash matches the book.', off: 'Cash does not match the book.', uncounted: 'Cash not counted yet.' },
  bn: { match: 'বাক্সের টাকা খাতার সঙ্গে মিলেছে।', off: 'বাক্সের টাকা খাতার সঙ্গে মেলেনি।', uncounted: 'বাক্সের টাকা এখনও গোনা হয়নি।' },
  mr: { match: 'पेटीतील पैसे वहीशी जुळले.', off: 'पेटीतील पैसे वहीशी जुळले नाहीत.', uncounted: 'पेटीतील पैसे अजून मोजले नाहीत.' },
  ta: { match: 'பெட்டிப் பணம் புத்தகத்துடன் சரியாக உள்ளது.', off: 'பெட்டிப் பணம் புத்தகத்துடன் பொருந்தவில்லை.', uncounted: 'பெட்டிப் பணம் இன்னும் எண்ணப்படவில்லை.' },
  kn: { match: 'ಪೆಟ್ಟಿಗೆಯ ಹಣ ಪುಸ್ತಕಕ್ಕೆ ಹೊಂದಿದೆ.', off: 'ಪೆಟ್ಟಿಗೆಯ ಹಣ ಪುಸ್ತಕಕ್ಕೆ ಹೊಂದುತ್ತಿಲ್ಲ.', uncounted: 'ಪೆಟ್ಟಿಗೆಯ ಹಣ ಇನ್ನೂ ಎಣಿಸಿಲ್ಲ.' },
  od: { match: 'ବାକ୍ସର ଟଙ୍କା ଖାତା ସହ ମେଳ ଖାଇଲା।', off: 'ବାକ୍ସର ଟଙ୍କା ଖାତା ସହ ମେଳ ଖାଇଲା ନାହିଁ।', uncounted: 'ବାକ୍ସର ଟଙ୍କା ଏଯାଏଁ ଗଣାଯାଇନି।' },
  ml: { match: 'പെട്ടിയിലെ പണം പുസ്തകവുമായി ഒത്തുവന്നു.', off: 'പെട്ടിയിലെ പണം പുസ്തകവുമായി ഒത്തില്ല.', uncounted: 'പെട്ടിയിലെ പണം ഇതുവരെ എണ്ണിയിട്ടില്ല.' },
  gu: { match: 'પેટીના પૈસા ચોપડા સાથે મળી ગયા.', off: 'પેટીના પૈસા ચોપડા સાથે મળ્યા નથી.', uncounted: 'પેટીના પૈસા હજી ગણ્યા નથી.' },
};

export const fs = {
  // E5 month summary and E8 next due
  month: (o: { present: number; members: number; saved: number; loans: number; cash: Cash }): Texts => ({
    te: `${o.members} మందిలో ${o.present} మంది వచ్చారు, ${n(o.saved)} పొదుపు, ${o.loans} అప్పులు. ` + CASH.te[o.cash],
    hi: `${o.members} में से ${o.present} आए, ${n(o.saved)} बचत, ${o.loans} कर्ज़। ` + CASH.hi[o.cash],
    en: `${o.present} of ${o.members} present, ${n(o.saved)} saved, ${o.loans} ${o.loans === 1 ? 'loan' : 'loans'}. ` + CASH.en[o.cash],
    bn: `${o.members} জনের মধ্যে ${o.present} জন এসেছেন, ${n(o.saved)} সঞ্চয়, ${o.loans}টি ঋণ। ` + CASH.bn[o.cash],
    mr: `${o.members} पैकी ${o.present} हजर, ${n(o.saved)} बचत, ${o.loans} कर्जे. ` + CASH.mr[o.cash],
    ta: `${o.members} பேரில் ${o.present} பேர் வந்தனர், ${n(o.saved)} சேமிப்பு, ${o.loans} கடன்கள். ` + CASH.ta[o.cash],
    kn: `${o.members} ಜನರಲ್ಲಿ ${o.present} ಜನ ಬಂದಿದ್ದಾರೆ, ${n(o.saved)} ಉಳಿತಾಯ, ${o.loans} ಸಾಲಗಳು. ` + CASH.kn[o.cash],
    od: `${o.members} ଜଣଙ୍କ ମଧ୍ୟରୁ ${o.present} ଜଣ ଆସିଲେ, ${n(o.saved)} ସଞ୍ଚୟ, ${o.loans}ଟି ଋଣ। ` + CASH.od[o.cash],
    ml: `${o.members} പേരിൽ ${o.present} പേർ വന്നു, ${n(o.saved)} സമ്പാദ്യം, ${o.loans} വായ്പകൾ. ` + CASH.ml[o.cash],
    gu: `${o.members} માંથી ${o.present} હાજર, ${n(o.saved)} બચત, ${o.loans} લોન. ` + CASH.gu[o.cash],
  }),
  nextDue: (name: string, total: number, p: { savings: number; instalment: number; interest: number }): Texts => ({
    te: `${name}: వచ్చే నెల ${n(total)} (పొదుపు ${n(p.savings)}, వాయిదా ${n(p.instalment)}, వడ్డీ ${n(p.interest)})`,
    hi: `${name}: अगले महीने ${n(total)} (बचत ${n(p.savings)}, किस्त ${n(p.instalment)}, ब्याज ${n(p.interest)})`,
    en: `${name}: next month ${n(total)} (savings ${n(p.savings)}, instalment ${n(p.instalment)}, interest ${n(p.interest)})`,
    bn: `${name}: পরের মাসে ${n(total)} (সঞ্চয় ${n(p.savings)}, কিস্তি ${n(p.instalment)}, সুদ ${n(p.interest)})`,
    mr: `${name}: पुढच्या महिन्यात ${n(total)} (बचत ${n(p.savings)}, हप्ता ${n(p.instalment)}, व्याज ${n(p.interest)})`,
    ta: `${name}: அடுத்த மாதம் ${n(total)} (சேமிப்பு ${n(p.savings)}, தவணை ${n(p.instalment)}, வட்டி ${n(p.interest)})`,
    kn: `${name}: ಮುಂದಿನ ತಿಂಗಳು ${n(total)} (ಉಳಿತಾಯ ${n(p.savings)}, ಕಂತು ${n(p.instalment)}, ಬಡ್ಡಿ ${n(p.interest)})`,
    od: `${name}: ଆସନ୍ତା ମାସରେ ${n(total)} (ସଞ୍ଚୟ ${n(p.savings)}, କିସ୍ତି ${n(p.instalment)}, ସୁଧ ${n(p.interest)})`,
    ml: `${name}: അടുത്ത മാസം ${n(total)} (സമ്പാദ്യം ${n(p.savings)}, തവണ ${n(p.instalment)}, പലിശ ${n(p.interest)})`,
    gu: `${name}: આવતા મહિને ${n(total)} (બચત ${n(p.savings)}, હપ્તો ${n(p.instalment)}, વ્યાજ ${n(p.interest)})`,
  }),
  // E18 my balance
  myBalance: (name: string, savings: number, loan: number, due: number): Texts => ({
    te: `${name}, మీ పొదుపు ${n(savings)}. ` + (loan > 0 ? `అప్పు ఇంకా ${n(loan)}. ` : 'అప్పు లేదు. ') + `వచ్చే నెల ${n(due)}.`,
    hi: `${name}, आपकी बचत ${n(savings)}। ` + (loan > 0 ? `कर्ज़ अभी ${n(loan)} बाकी। ` : 'कोई कर्ज़ नहीं। ') + `अगले महीने ${n(due)}।`,
    en: `${name}, your savings are ${n(savings)}. ` + (loan > 0 ? `You still owe ${n(loan)}. ` : 'You have no loan. ') + `Next month you pay ${n(due)}.`,
    bn: `${name}, আপনার সঞ্চয় ${n(savings)}। ` + (loan > 0 ? `ঋণ এখনও ${n(loan)} বাকি। ` : 'কোনো ঋণ নেই। ') + `পরের মাসে ${n(due)}।`,
    mr: `${name}, तुमची बचत ${n(savings)}. ` + (loan > 0 ? `कर्ज अजून ${n(loan)} बाकी. ` : 'कर्ज नाही. ') + `पुढच्या महिन्यात ${n(due)}.`,
    ta: `${name}, உங்கள் சேமிப்பு ${n(savings)}. ` + (loan > 0 ? `கடன் இன்னும் ${n(loan)} மீதம். ` : 'கடன் இல்லை. ') + `அடுத்த மாதம் ${n(due)}.`,
    kn: `${name}, ನಿಮ್ಮ ಉಳಿತಾಯ ${n(savings)}. ` + (loan > 0 ? `ಸಾಲ ಇನ್ನೂ ${n(loan)} ಬಾಕಿ. ` : 'ಸಾಲ ಇಲ್ಲ. ') + `ಮುಂದಿನ ತಿಂಗಳು ${n(due)}.`,
    od: `${name}, ଆପଣଙ୍କ ସଞ୍ଚୟ ${n(savings)}। ` + (loan > 0 ? `ଋଣ ଏବେ ବି ${n(loan)} ବାକି। ` : 'କୌଣସି ଋଣ ନାହିଁ। ') + `ଆସନ୍ତା ମାସରେ ${n(due)}।`,
    ml: `${name}, നിങ്ങളുടെ സമ്പാദ്യം ${n(savings)}. ` + (loan > 0 ? `വായ്പ ഇനിയും ${n(loan)} ബാക്കി. ` : 'വായ്പ ഇല്ല. ') + `അടുത്ത മാസം ${n(due)}.`,
    gu: `${name}, તમારી બચત ${n(savings)}. ` + (loan > 0 ? `લોન હજી ${n(loan)} બાકી. ` : 'કોઈ લોન નથી. ') + `આવતા મહિને ${n(due)}.`,
  }),
  noMember: { te: 'ఈ పేరు కనిపించలేదు', hi: 'यह नाम नहीं मिला', en: 'That name was not found', bn: 'এই নাম পাওয়া যায়নি', mr: 'हे नाव सापडले नाही', ta: 'இந்தப் பெயர் இல்லை', kn: 'ಈ ಹೆಸರು ಸಿಗಲಿಲ್ಲ', od: 'ଏହି ନାମ ମିଳିଲା ନାହିଁ', ml: 'ഈ പേര് കണ്ടില്ല', gu: 'આ નામ મળ્યું નથી' } as Texts,
  whichOne: (names: string[]): Texts => {
    const l = names.join(', ');
    return { te: `ఎవరు? ${l}`, hi: `कौन? ${l}`, en: `Which one? ${l}`, bn: `কে? ${l}`, mr: `कोण? ${l}`, ta: `யார்? ${l}`, kn: `ಯಾರು? ${l}`, od: `କିଏ? ${l}`, ml: `ആര്? ${l}`, gu: `કોણ? ${l}` };
  },
  // E19 overdue at start
  overdueNone: { te: 'ఎవరి వాయిదా బాకీ లేదు', hi: 'किसी की किस्त बाकी नहीं', en: 'No instalment is overdue', bn: 'কারও কিস্তি বকেয়া নেই', mr: 'कोणाचाही हप्ता थकलेला नाही', ta: 'யாருக்கும் தவணை நிலுவை இல்லை', kn: 'ಯಾರ ಕಂತೂ ಬಾಕಿ ಇಲ್ಲ', od: 'କାହାରି କିସ୍ତି ବକେୟା ନାହିଁ', ml: 'ആരുടെയും തവണ കുടിശ്ശികയില്ല', gu: 'કોઈનો હપ્તો બાકી નથી' } as Texts,
  overdue: (rows: { name: string; missed: number; late: number }[]): Texts => {
    const list = (one: string, many: string) => rows.map((r) => `${r.name} ${n(r.late)}, ${r.missed} ${r.missed === 1 ? one : many}`).join('; ');
    return {
      te: 'వాయిదా బాకీ: ' + list('నెల', 'నెలలు'),
      hi: 'किस्त बाकी: ' + list('महीना', 'महीने'),
      en: 'Instalments overdue: ' + list('month', 'months'),
      bn: 'বকেয়া কিস্তি: ' + list('মাস', 'মাস'),
      mr: 'थकीत हप्ते: ' + list('महिना', 'महिने'),
      ta: 'நிலுவைத் தவணை: ' + list('மாதம்', 'மாதங்கள்'),
      kn: 'ಬಾಕಿ ಕಂತು: ' + list('ತಿಂಗಳು', 'ತಿಂಗಳು'),
      od: 'ବକେୟା କିସ୍ତି: ' + list('ମାସ', 'ମାସ'),
      ml: 'കുടിശ്ശിക തവണ: ' + list('മാസം', 'മാസം'),
      gu: 'બાકી હપ્તા: ' + list('મહિનો', 'મહિના'),
    };
  },
  // E21 other loans
  otherAsk: (name: string): Texts => ({
    te: `${name}, బ్యాంకు, మైక్రో ఫైనాన్స్ లేదా వడ్డీ వ్యాపారి దగ్గర ఇంకా అప్పు ఉందా? ఉంటే నెలకు ఎంత కడుతున్నారు?`,
    hi: `${name}, बैंक, माइक्रोफ़ाइनेंस या साहूकार से और कर्ज़ है? हो तो महीने में कितना भरती हैं?`,
    en: `${name}, any other loan from a bank, microfinance or moneylender? If yes, how much a month?`,
    bn: `${name}, ব্যাংক, মাইক্রোফিনান্স বা মহাজনের কাছে আর কোনো ঋণ আছে? থাকলে মাসে কত দেন?`,
    mr: `${name}, बँक, मायक्रोफायनान्स किंवा सावकाराकडून दुसरे कर्ज आहे का? असल्यास महिन्याला किती भरता?`,
    ta: `${name}, வங்கி, நுண்கடன் நிறுவனம் அல்லது கந்துவட்டிக்காரரிடம் வேறு கடன் உள்ளதா? இருந்தால் மாதம் எவ்வளவு கட்டுகிறீர்கள்?`,
    kn: `${name}, ಬ್ಯಾಂಕ್, ಮೈಕ್ರೋಫೈನಾನ್ಸ್ ಅಥವಾ ಲೇವಾದೇವಿಗಾರರಿಂದ ಬೇರೆ ಸಾಲ ಇದೆಯೇ? ಇದ್ದರೆ ತಿಂಗಳಿಗೆ ಎಷ್ಟು ಕಟ್ಟುತ್ತೀರಿ?`,
    od: `${name}, ବ୍ୟାଙ୍କ, ମାଇକ୍ରୋଫାଇନାନ୍ସ କିମ୍ବା ମହାଜନଙ୍କ ଠାରୁ ଆଉ କିଛି ଋଣ ଅଛି କି? ଥିଲେ ମାସକୁ କେତେ ଦିଅନ୍ତି?`,
    ml: `${name}, ബാങ്ക്, മൈക്രോഫിനാൻസ് അല്ലെങ്കിൽ പലിശക്കാരനിൽ നിന്ന് വേറെ വായ്പയുണ്ടോ? ഉണ്ടെങ്കിൽ മാസം എത്ര അടയ്ക്കുന്നു?`,
    gu: `${name}, બેંક, માઇક્રોફાઇનાન્સ કે શાહુકાર પાસેથી બીજી લોન છે? હોય તો મહિને કેટલું ભરો છો?`,
  }),
  heavy: (o: { monthly: number; savings: number }): Texts => ({
    te: `నెలకు మొత్తం కట్టాల్సింది ${n(o.monthly)}, ఆమె పొదుపు ${n(o.savings)}. భారం ఎక్కువ కావచ్చు, గ్రూప్ ఆలోచించండి.`,
    hi: `हर महीने कुल भरना ${n(o.monthly)}, उनकी बचत ${n(o.savings)}। बोझ ज़्यादा हो सकता है, समूह सोचे।`,
    en: `Total monthly repayment ${n(o.monthly)} against savings of ${n(o.savings)}. This may be a heavy load; the group should think about it.`,
    bn: `মাসে মোট শোধ ${n(o.monthly)}, তাঁর সঞ্চয় ${n(o.savings)}। বোঝা বেশি হতে পারে, দল ভেবে দেখুক।`,
    mr: `महिन्याला एकूण परतफेड ${n(o.monthly)}, तिची बचत ${n(o.savings)}. भार जास्त होऊ शकतो, गटाने विचार करावा.`,
    ta: `மாதம் மொத்தம் கட்ட வேண்டியது ${n(o.monthly)}, அவரது சேமிப்பு ${n(o.savings)}. சுமை அதிகமாகலாம், குழு யோசிக்கட்டும்.`,
    kn: `ತಿಂಗಳಿಗೆ ಒಟ್ಟು ಕಟ್ಟಬೇಕಾದದ್ದು ${n(o.monthly)}, ಅವರ ಉಳಿತಾಯ ${n(o.savings)}. ಹೊರೆ ಹೆಚ್ಚಾಗಬಹುದು, ಗುಂಪು ಯೋಚಿಸಲಿ.`,
    od: `ମାସକୁ ମୋଟ ଶୁଝିବା ${n(o.monthly)}, ତାଙ୍କ ସଞ୍ଚୟ ${n(o.savings)}। ଭାର ଅଧିକ ହୋଇପାରେ, ଗୋଷ୍ଠୀ ଭାବନ୍ତୁ।`,
    ml: `മാസം ആകെ തിരിച്ചടവ് ${n(o.monthly)}, അവരുടെ സമ്പാദ്യം ${n(o.savings)}. ഭാരം കൂടാം, സംഘം ആലോചിക്കട്ടെ.`,
    gu: `દર મહિને કુલ ચુકવણી ${n(o.monthly)}, તેમની બચત ${n(o.savings)}. ભાર વધુ થઈ શકે, જૂથ વિચારે.`,
  }),
  bankDue: (o: { amount: number; date: string; days: number }): Texts => ({
    te: `బ్యాంకు వాయిదా ${n(o.amount)} ${o.date} లోపు కట్టాలి (${o.days} రోజులు). సమయానికి కడితే వడ్డీ సాయం విషయంలో బ్యాంకు నిబంధనలు చూడండి.`,
    hi: `बैंक की किस्त ${n(o.amount)} ${o.date} तक भरनी है (${o.days} दिन)। समय पर भरने पर ब्याज सहायता के लिए बैंक के नियम देखें।`,
    en: `Bank instalment ${n(o.amount)} is due by ${o.date} (${o.days} days). Pay on time and check the bank's terms for interest support.`,
    bn: `ব্যাংকের কিস্তি ${n(o.amount)} ${o.date}-এর মধ্যে দিতে হবে (${o.days} দিন)। সময়ে দিন, সুদ সহায়তার জন্য ব্যাংকের নিয়ম দেখুন।`,
    mr: `बँकेचा हप्ता ${n(o.amount)} ${o.date} पर्यंत भरायचा आहे (${o.days} दिवस). वेळेवर भरा आणि व्याज सवलतीसाठी बँकेचे नियम पाहा.`,
    ta: `வங்கித் தவணை ${n(o.amount)} ${o.date} க்குள் கட்ட வேண்டும் (${o.days} நாட்கள்). நேரத்தில் கட்டுங்கள், வட்டி உதவிக்கு வங்கி விதிகளைப் பாருங்கள்.`,
    kn: `ಬ್ಯಾಂಕ್ ಕಂತು ${n(o.amount)} ${o.date} ಒಳಗೆ ಕಟ್ಟಬೇಕು (${o.days} ದಿನ). ಸಮಯಕ್ಕೆ ಕಟ್ಟಿ, ಬಡ್ಡಿ ನೆರವಿಗೆ ಬ್ಯಾಂಕ್ ನಿಯಮ ನೋಡಿ.`,
    od: `ବ୍ୟାଙ୍କ କିସ୍ତି ${n(o.amount)} ${o.date} ସୁଦ୍ଧା ଦେବାକୁ ହେବ (${o.days} ଦିନ)। ସମୟରେ ଦିଅନ୍ତୁ, ସୁଧ ସହାୟତା ପାଇଁ ବ୍ୟାଙ୍କ ନିୟମ ଦେଖନ୍ତୁ।`,
    ml: `ബാങ്ക് തവണ ${n(o.amount)} ${o.date} നകം അടയ്ക്കണം (${o.days} ദിവസം). സമയത്ത് അടയ്ക്കൂ, പലിശ സഹായത്തിന് ബാങ്ക് നിബന്ധനകൾ നോക്കൂ.`,
    gu: `બેંકનો હપ્તો ${n(o.amount)} ${o.date} સુધીમાં ભરવાનો છે (${o.days} દિવસ). સમયસર ભરો અને વ્યાજ સહાય માટે બેંકના નિયમ જુઓ.`,
  }),
  bankOver: (o: { amount: number; date: string }): Texts => ({
    te: `బ్యాంకు వాయిదా ${n(o.amount)} ${o.date} నాటికి కట్టాలి, ఆ తేదీ దాటింది.`,
    hi: `बैंक की किस्त ${n(o.amount)} ${o.date} तक थी, तारीख निकल गई।`,
    en: `The bank instalment of ${n(o.amount)} was due on ${o.date}; the date has passed.`,
    bn: `ব্যাংকের কিস্তি ${n(o.amount)} ${o.date}-এ দেওয়ার কথা ছিল, তারিখ পেরিয়ে গেছে।`,
    mr: `बँकेचा हप्ता ${n(o.amount)} ${o.date} ला भरायचा होता, तारीख उलटून गेली.`,
    ta: `வங்கித் தவணை ${n(o.amount)} ${o.date} அன்று கட்ட வேண்டியது, தேதி கடந்துவிட்டது.`,
    kn: `ಬ್ಯಾಂಕ್ ಕಂತು ${n(o.amount)} ${o.date} ರಂದು ಕಟ್ಟಬೇಕಿತ್ತು, ದಿನಾಂಕ ಮೀರಿದೆ.`,
    od: `ବ୍ୟାଙ୍କ କିସ୍ତି ${n(o.amount)} ${o.date} ରେ ଦେବାର ଥିଲା, ତାରିଖ ପାର ହୋଇଗଲା।`,
    ml: `ബാങ്ക് തവണ ${n(o.amount)} ${o.date} ന് അടയ്ക്കേണ്ടതായിരുന്നു, തീയതി കഴിഞ്ഞു.`,
    gu: `બેંકનો હપ્તો ${n(o.amount)} ${o.date} ના રોજ ભરવાનો હતો, તારીખ વીતી ગઈ.`,
  }),
  // E4 reminders
  remindAbsent: (g: string, name: string, date: string, due: number): Texts => ({
    te: `${name}, ${g} మీటింగ్ ${date} కి మీరు రాలేదు. పొదుపు, వాయిదా కలిపి ${n(due)} ఇవ్వాలి. దయచేసి ఇవ్వండి.`,
    hi: `${name}, ${g} की ${date} की मीटिंग में आप नहीं आईं। बचत और किस्त मिलाकर ${n(due)} देना है। कृपया दे दें।`,
    en: `${name}, you missed the ${g} meeting on ${date}. Savings and instalment due: ${n(due)}. Please pay.`,
    bn: `${name}, ${date}-এর ${g} মিটিংয়ে আপনি আসেননি। সঞ্চয় ও কিস্তি মিলিয়ে ${n(due)} দিতে হবে। দয়া করে দিন।`,
    mr: `${name}, ${g} च्या ${date} च्या बैठकीला तुम्ही आला नाहीत. बचत आणि हप्ता मिळून ${n(due)} भरायचे आहेत. कृपया भरा.`,
    ta: `${name}, ${g} ${date} கூட்டத்திற்கு நீங்கள் வரவில்லை. சேமிப்பும் தவணையும் சேர்த்து ${n(due)} தர வேண்டும். தயவுசெய்து கட்டுங்கள்.`,
    kn: `${name}, ${g} ${date} ಸಭೆಗೆ ನೀವು ಬಂದಿರಲಿಲ್ಲ. ಉಳಿತಾಯ ಮತ್ತು ಕಂತು ಸೇರಿ ${n(due)} ಕೊಡಬೇಕು. ದಯವಿಟ್ಟು ಕಟ್ಟಿ.`,
    od: `${name}, ${g} ର ${date} ବୈଠକକୁ ଆପଣ ଆସିନଥିଲେ। ସଞ୍ଚୟ ଓ କିସ୍ତି ମିଶି ${n(due)} ଦେବାକୁ ଅଛି। ଦୟାକରି ଦିଅନ୍ତୁ।`,
    ml: `${name}, ${g} ${date} യോഗത്തിൽ നിങ്ങൾ വന്നില്ല. സമ്പാദ്യവും തവണയും ചേർത്ത് ${n(due)} നൽകണം. ദയവായി അടയ്ക്കൂ.`,
    gu: `${name}, ${g} ની ${date} ની મીટિંગમાં તમે આવ્યા નહોતા. બચત અને હપ્તો મળીને ${n(due)} ભરવાના છે. કૃપા કરીને ભરો.`,
  }),
  remindShort: (g: string, name: string, date: string, short: number): Texts => ({
    te: `${name}, ${g} మీటింగ్ ${date} కి ${n(short)} తక్కువ ఇచ్చారు. మిగతాది ఇవ్వండి.`,
    hi: `${name}, ${g} की ${date} की मीटिंग में ${n(short)} कम दिया। बाकी दे दें।`,
    en: `${name}, you paid ${n(short)} less at the ${g} meeting on ${date}. Please pay the rest.`,
    bn: `${name}, ${date}-এর ${g} মিটিংয়ে ${n(short)} কম দিয়েছেন। বাকিটা দিন।`,
    mr: `${name}, ${g} च्या ${date} च्या बैठकीत ${n(short)} कमी भरले. उरलेले भरा.`,
    ta: `${name}, ${g} ${date} கூட்டத்தில் ${n(short)} குறைவாகக் கட்டினீர்கள். மீதியைக் கட்டுங்கள்.`,
    kn: `${name}, ${g} ${date} ಸಭೆಯಲ್ಲಿ ${n(short)} ಕಡಿಮೆ ಕಟ್ಟಿದ್ದೀರಿ. ಉಳಿದದ್ದು ಕಟ್ಟಿ.`,
    od: `${name}, ${g} ର ${date} ବୈଠକରେ ${n(short)} କମ୍ ଦେଇଥିଲେ। ବାକି ଦିଅନ୍ତୁ।`,
    ml: `${name}, ${g} ${date} യോഗത്തിൽ ${n(short)} കുറച്ചാണ് അടച്ചത്. ബാക്കി അടയ്ക്കൂ.`,
    gu: `${name}, ${g} ની ${date} ની મીટિંગમાં ${n(short)} ઓછા ભર્યા. બાકીના ભરો.`,
  }),
  // E3 voice receipt
  receipt: (name: string, date: string, p: { savings: number; principal: number; interest: number; fine: number; loan: number; code: string }): Texts => ({
    te: `${name}, ${date} రసీదు. పొదుపు ${n(p.savings)}, వాయిదా ${n(p.principal)}, వడ్డీ ${n(p.interest)}, జరిమానా ${n(p.fine)}. అప్పు ఇంకా ${n(p.loan)}. కోడ్ ${p.code}.`,
    hi: `${name}, ${date} की रसीद। बचत ${n(p.savings)}, किस्त ${n(p.principal)}, ब्याज ${n(p.interest)}, जुर्माना ${n(p.fine)}। कर्ज़ बाकी ${n(p.loan)}। कोड ${p.code}।`,
    en: `${name}, receipt for ${date}. Savings ${n(p.savings)}, instalment ${n(p.principal)}, interest ${n(p.interest)}, fine ${n(p.fine)}. Loan left ${n(p.loan)}. Code ${p.code}.`,
    bn: `${name}, ${date}-এর রসিদ। সঞ্চয় ${n(p.savings)}, কিস্তি ${n(p.principal)}, সুদ ${n(p.interest)}, জরিমানা ${n(p.fine)}। ঋণ বাকি ${n(p.loan)}। কোড ${p.code}।`,
    mr: `${name}, ${date} ची पावती. बचत ${n(p.savings)}, हप्ता ${n(p.principal)}, व्याज ${n(p.interest)}, दंड ${n(p.fine)}. कर्ज बाकी ${n(p.loan)}. कोड ${p.code}.`,
    ta: `${name}, ${date} ரசீது. சேமிப்பு ${n(p.savings)}, தவணை ${n(p.principal)}, வட்டி ${n(p.interest)}, அபராதம் ${n(p.fine)}. கடன் மீதம் ${n(p.loan)}. குறியீடு ${p.code}.`,
    kn: `${name}, ${date} ರಸೀದಿ. ಉಳಿತಾಯ ${n(p.savings)}, ಕಂತು ${n(p.principal)}, ಬಡ್ಡಿ ${n(p.interest)}, ದಂಡ ${n(p.fine)}. ಸಾಲ ಬಾಕಿ ${n(p.loan)}. ಕೋಡ್ ${p.code}.`,
    od: `${name}, ${date} ର ରସିଦ। ସଞ୍ଚୟ ${n(p.savings)}, କିସ୍ତି ${n(p.principal)}, ସୁଧ ${n(p.interest)}, ଜୋରିମାନା ${n(p.fine)}। ଋଣ ବାକି ${n(p.loan)}। କୋଡ୍ ${p.code}।`,
    ml: `${name}, ${date} രസീത്. സമ്പാദ്യം ${n(p.savings)}, തവണ ${n(p.principal)}, പലിശ ${n(p.interest)}, പിഴ ${n(p.fine)}. വായ്പ ബാക്കി ${n(p.loan)}. കോഡ് ${p.code}.`,
    gu: `${name}, ${date} ની રસીદ. બચત ${n(p.savings)}, હપ્તો ${n(p.principal)}, વ્યાજ ${n(p.interest)}, દંડ ${n(p.fine)}. લોન બાકી ${n(p.loan)}. કોડ ${p.code}.`,
  }),
  // P1-10 re-ask
  reask: { te: 'ఒక్కసారి మళ్ళీ చెప్పండి', hi: 'एक बार फिर से बोलिए', en: 'Please say it once more', bn: 'আরেকবার বলুন', mr: 'पुन्हा एकदा सांगा', ta: 'இன்னொரு முறை சொல்லுங்கள்', kn: 'ಇನ್ನೊಮ್ಮೆ ಹೇಳಿ', od: 'ଆଉ ଥରେ କୁହନ୍ତୁ', ml: 'ഒരിക്കൽ കൂടി പറയൂ', gu: 'ફરી એક વાર બોલો' } as Texts,
  voteNeed: (present: number, need: number): Texts => ({
    te: `${present} మంది ఉన్నారు, అప్పు ఆమోదానికి ${need} మంది అవును అనాలి.`,
    hi: `${present} हाज़िर हैं, कर्ज़ मंज़ूर करने के लिए ${need} की हाँ चाहिए।`,
    en: `${present} present; ${need} must say yes to approve a loan.`,
    bn: `${present} জন উপস্থিত, ঋণ মঞ্জুর করতে ${need} জনের হ্যাঁ লাগবে।`,
    mr: `${present} हजर आहेत, कर्ज मंजूर करण्यासाठी ${need} जणींचे होय हवे.`,
    ta: `${present} பேர் உள்ளனர், கடன் ஒப்புதலுக்கு ${need} பேர் ஆமாம் சொல்ல வேண்டும்.`,
    kn: `${present} ಜನ ಹಾಜರಿದ್ದಾರೆ, ಸಾಲ ಮಂಜೂರಿಗೆ ${need} ಜನ ಹೌದು ಎನ್ನಬೇಕು.`,
    od: `${present} ଜଣ ଉପସ୍ଥିତ, ଋଣ ମଞ୍ଜୁରି ପାଇଁ ${need} ଜଣଙ୍କ ହଁ ଦରକାର।`,
    ml: `${present} പേർ ഹാജർ, വായ്പ അംഗീകരിക്കാൻ ${need} പേർ അതെ എന്ന് പറയണം.`,
    gu: `${present} હાજર છે, લોન મંજૂર કરવા ${need} ની હા જોઈએ.`,
  }),
  // P2-15 teach-back
  tbAsk: {
    te: 'అప్పు ఆమోదం అయింది. ఇప్పుడు మీరు చెప్పండి: ఎంత అప్పు, ఎన్ని నెలలు, నెలకు ఎంత వాయిదా?',
    hi: 'कर्ज़ मंज़ूर हुआ। अब आप बताइए: कितना कर्ज़, कितने महीने, महीने की किस्त कितनी?',
    en: 'The loan is approved. Now you tell us: how much, how many months, and how much each month?',
    bn: 'ঋণ মঞ্জুর হয়েছে। এবার আপনি বলুন: কত ঋণ, কত মাস, মাসে কত কিস্তি?',
    mr: 'कर्ज मंजूर झाले. आता तुम्ही सांगा: किती कर्ज, किती महिने, महिन्याला किती हप्ता?',
    ta: 'கடன் ஒப்புதல் ஆனது. இப்போது நீங்கள் சொல்லுங்கள்: எவ்வளவு கடன், எத்தனை மாதம், மாதம் எவ்வளவு தவணை?',
    kn: 'ಸಾಲ ಮಂಜೂರಾಗಿದೆ. ಈಗ ನೀವು ಹೇಳಿ: ಎಷ್ಟು ಸಾಲ, ಎಷ್ಟು ತಿಂಗಳು, ತಿಂಗಳಿಗೆ ಎಷ್ಟು ಕಂತು?',
    od: 'ଋଣ ମଞ୍ଜୁର ହେଲା। ଏବେ ଆପଣ କୁହନ୍ତୁ: କେତେ ଋଣ, କେତେ ମାସ, ମାସକୁ କେତେ କିସ୍ତି?',
    ml: 'വായ്പ അംഗീകരിച്ചു. ഇനി നിങ്ങൾ പറയൂ: എത്ര വായ്പ, എത്ര മാസം, മാസം എത്ര തവണ?',
    gu: 'લોન મંજૂર થઈ. હવે તમે કહો: કેટલી લોન, કેટલા મહિના, મહિને કેટલો હપ્તો?',
  } as Texts,
  tbMissed: (miss: Fact[], want: { amount: number; months: number; instalment: number }): Texts => {
    const a = n(want.amount), m = want.months, i = n(want.instalment);
    const parts: Record<Lang, [Record<Fact, string>, string, string]> = {
      te: [{ amount: `అప్పు ${a}`, months: `${m} నెలలు`, instalment: `నెలకు ${i}` }, 'మళ్ళీ చెప్పండి: ', '.'],
      hi: [{ amount: `कर्ज़ ${a}`, months: `${m} महीने`, instalment: `महीने की किस्त ${i}` }, 'फिर से बताइए: ', '।'],
      en: [{ amount: `loan ${a}`, months: `${m} months`, instalment: `${i} each month` }, 'Say again: ', '.'],
      bn: [{ amount: `ঋণ ${a}`, months: `${m} মাস`, instalment: `মাসে ${i}` }, 'আবার বলুন: ', '।'],
      mr: [{ amount: `कर्ज ${a}`, months: `${m} महिने`, instalment: `महिन्याला ${i}` }, 'पुन्हा सांगा: ', '.'],
      ta: [{ amount: `கடன் ${a}`, months: `${m} மாதங்கள்`, instalment: `மாதம் ${i}` }, 'மீண்டும் சொல்லுங்கள்: ', '.'],
      kn: [{ amount: `ಸಾಲ ${a}`, months: `${m} ತಿಂಗಳು`, instalment: `ತಿಂಗಳಿಗೆ ${i}` }, 'ಮತ್ತೆ ಹೇಳಿ: ', '.'],
      od: [{ amount: `ଋଣ ${a}`, months: `${m} ମାସ`, instalment: `ମାସକୁ ${i}` }, 'ପୁଣି କୁହନ୍ତୁ: ', '।'],
      ml: [{ amount: `വായ്പ ${a}`, months: `${m} മാസം`, instalment: `മാസം ${i}` }, 'വീണ്ടും പറയൂ: ', '.'],
      gu: [{ amount: `લોન ${a}`, months: `${m} મહિના`, instalment: `મહિને ${i}` }, 'ફરી કહો: ', '.'],
    };
    return Object.fromEntries(Object.entries(parts).map(([l, [p, head, end]]) => [l, head + miss.map((k) => p[k]).join(', ') + end])) as Texts;
  },
  tbDone: {
    te: 'అన్నీ సరిగ్గా చెప్పారు. అప్పు వివరాలు మీకు తెలుసు.', hi: 'सब सही बताया। कर्ज़ की बातें आपको पता हैं।', en: 'All correct. You know the terms of the loan.',
    bn: 'সব ঠিক বলেছেন। ঋণের শর্ত আপনি জানেন।', mr: 'सगळे बरोबर सांगितले. कर्जाच्या अटी तुम्हाला माहीत आहेत.', ta: 'எல்லாம் சரியாகச் சொன்னீர்கள். கடன் விவரங்கள் உங்களுக்குத் தெரியும்.',
    kn: 'ಎಲ್ಲವೂ ಸರಿಯಾಗಿ ಹೇಳಿದಿರಿ. ಸಾಲದ ವಿವರ ನಿಮಗೆ ಗೊತ್ತಿದೆ.', od: 'ସବୁ ଠିକ୍ କହିଲେ। ଋଣର ସର୍ତ୍ତ ଆପଣ ଜାଣନ୍ତି।', ml: 'എല്ലാം ശരിയായി പറഞ്ഞു. വായ്പാ വ്യവസ്ഥകൾ നിങ്ങൾക്കറിയാം.', gu: 'બધું બરાબર કહ્યું. લોનની શરતો તમે જાણો છો.',
  } as Texts,
  tbGaveUp: {
    te: 'వివరాలు మళ్ళీ చదివి వినిపిస్తాం, తర్వాత ఒకసారి మళ్ళీ అడుగుతాం.', hi: 'हम बातें फिर पढ़कर सुनाएँगे, बाद में फिर पूछेंगे।', en: 'We will read the terms out once more and ask again later.',
    bn: 'শর্তগুলো আবার পড়ে শোনাব, পরে আরেকবার জিজ্ঞেস করব।', mr: 'अटी पुन्हा वाचून दाखवू, नंतर पुन्हा विचारू.', ta: 'விவரங்களை மீண்டும் படித்துக் காட்டுவோம், பிறகு மீண்டும் கேட்போம்.',
    kn: 'ವಿವರಗಳನ್ನು ಮತ್ತೆ ಓದಿ ಹೇಳುತ್ತೇವೆ, ನಂತರ ಮತ್ತೆ ಕೇಳುತ್ತೇವೆ.', od: 'ସର୍ତ୍ତଗୁଡ଼ିକ ପୁଣି ପଢ଼ି ଶୁଣାଇବୁ, ପରେ ଆଉ ଥରେ ପଚାରିବୁ।', ml: 'വ്യവസ്ഥകൾ വീണ്ടും വായിച്ചു കേൾപ്പിക്കാം, പിന്നീട് വീണ്ടും ചോദിക്കാം.', gu: 'શરતો ફરી વાંચી સંભળાવીશું, પછી ફરી પૂછીશું.',
  } as Texts,
  // E2 bank readiness
  pTitle: { te: 'బ్యాంకుకు సిద్ధత (పంచసూత్రాలు)', hi: 'बैंक के लिए तैयारी (पंचसूत्र)', en: 'Bank readiness (Panchasutras)', bn: 'ব্যাংকের জন্য প্রস্তুতি (পঞ্চসূত্র)', mr: 'बँकेसाठी तयारी (पंचसूत्री)', ta: 'வங்கிக்கான தயார்நிலை (பஞ்சசூத்திரம்)', kn: 'ಬ್ಯಾಂಕಿಗೆ ಸಿದ್ಧತೆ (ಪಂಚಸೂತ್ರ)', od: 'ବ୍ୟାଙ୍କ ପାଇଁ ପ୍ରସ୍ତୁତି (ପଞ୍ଚସୂତ୍ର)', ml: 'ബാങ്കിനുള്ള തയ്യാറെടുപ്പ് (പഞ്ചസൂത്രം)', gu: 'બેંક માટે તૈયારી (પંચસૂત્ર)' } as Texts,
  pName: {
    meetings: { te: 'క్రమం తప్పని మీటింగ్‌లు', hi: 'नियमित बैठकें', en: 'Regular meetings', bn: 'নিয়মিত মিটিং', mr: 'नियमित बैठका', ta: 'முறையான கூட்டங்கள்', kn: 'ನಿಯಮಿತ ಸಭೆಗಳು', od: 'ନିୟମିତ ବୈଠକ', ml: 'സ്ഥിരം യോഗങ്ങൾ', gu: 'નિયમિત મીટિંગ' },
    savings: { te: 'క్రమం తప్పని పొదుపు', hi: 'नियमित बचत', en: 'Regular savings', bn: 'নিয়মিত সঞ্চয়', mr: 'नियमित बचत', ta: 'முறையான சேமிப்பு', kn: 'ನಿಯಮಿತ ಉಳಿತಾಯ', od: 'ନିୟମିତ ସଞ୍ଚୟ', ml: 'സ്ഥിരം സമ്പാദ്യം', gu: 'નિયમિત બચત' },
    lending: { te: 'సభ్యుల మధ్య అప్పులు', hi: 'आपस में कर्ज़', en: 'Regular internal lending', bn: 'নিজেদের মধ্যে ঋণ', mr: 'अंतर्गत कर्जवाटप', ta: 'உள் கடன் வழங்கல்', kn: 'ಆಂತರಿಕ ಸಾಲ', od: 'ଭିତରେ ଋଣ ଦେବା', ml: 'ആന്തരിക വായ്പ', gu: 'આંતરિક ધિરાણ' },
    repayment: { te: 'సమయానికి తిరిగి చెల్లింపు', hi: 'समय पर वापसी', en: 'Timely repayment', bn: 'সময়ে শোধ', mr: 'वेळेवर परतफेड', ta: 'நேரத்தில் திருப்பிச் செலுத்துதல்', kn: 'ಸಮಯಕ್ಕೆ ಮರುಪಾವತಿ', od: 'ସମୟରେ ଶୁଝିବା', ml: 'സമയത്ത് തിരിച്ചടവ്', gu: 'સમયસર ચુકવણી' },
    books: { te: 'పుస్తకాలు తాజాగా', hi: 'बही अद्यतन', en: 'Up-to-date books', bn: 'হালনাগাদ খাতা', mr: 'अद्ययावत वह्या', ta: 'புதுப்பித்த புத்தகங்கள்', kn: 'ನವೀಕೃತ ಪುಸ್ತಕಗಳು', od: 'ଅଦ୍ୟତନ ଖାତା', ml: 'പുതുക്കിയ പുസ്തകങ്ങൾ', gu: 'અદ્યતન ચોપડા' },
  } as Record<string, Texts>,
  pPass: { te: 'సరే', hi: 'ठीक', en: 'Pass', bn: 'ঠিক আছে', mr: 'ठीक', ta: 'சரி', kn: 'ಸರಿ', od: 'ଠିକ୍', ml: 'ശരി', gu: 'બરાબર' } as Texts,
  pFail: { te: 'లోపం', hi: 'कमी', en: 'Needs work', bn: 'ঘাটতি', mr: 'कमतरता', ta: 'குறை', kn: 'ಕೊರತೆ', od: 'ଅଭାବ', ml: 'കുറവ്', gu: 'ખામી' } as Texts,
  pNote: {
    te: 'ఇది మీ పుస్తకాల వివరణ మాత్రమే. రుణం ఇవ్వాలా వద్దా అన్నది బ్యాంకు నిర్ణయం.',
    hi: 'यह आपकी बही का ब्योरा भर है। कर्ज़ देना या नहीं, यह बैंक तय करता है।',
    en: 'This only describes your books. The bank decides on any loan.',
    bn: 'এটি শুধু আপনার খাতার বিবরণ। ঋণ দেবে কিনা, তা ব্যাংক ঠিক করে।',
    mr: 'हे फक्त तुमच्या वह्यांचे वर्णन आहे. कर्ज द्यायचे की नाही ते बँक ठरवते.',
    ta: 'இது உங்கள் புத்தகங்களின் விவரம் மட்டுமே. கடன் தருவதா என்பதை வங்கி முடிவு செய்யும்.',
    kn: 'ಇದು ನಿಮ್ಮ ಪುಸ್ತಕಗಳ ವಿವರಣೆ ಮಾತ್ರ. ಸಾಲ ಕೊಡಬೇಕೇ ಎಂಬುದನ್ನು ಬ್ಯಾಂಕ್ ನಿರ್ಧರಿಸುತ್ತದೆ.',
    od: 'ଏହା କେବଳ ଆପଣଙ୍କ ଖାତାର ବିବରଣୀ। ଋଣ ଦେବେ କି ନାହିଁ, ତାହା ବ୍ୟାଙ୍କ ସ୍ଥିର କରେ।',
    ml: 'ഇത് നിങ്ങളുടെ പുസ്തകങ്ങളുടെ വിവരണം മാത്രം. വായ്പ നൽകണോ എന്ന് ബാങ്ക് തീരുമാനിക്കും.',
    gu: 'આ ફક્ત તમારા ચોપડાનું વર્ણન છે. લોન આપવી કે નહીં તે બેંક નક્કી કરે છે.',
  } as Texts,
  pSummary: (passed: number, total: number, failed: string[]): Texts => {
    const f = failed.join(', ');
    return {
      te: `${total} లో ${passed} అంశాలు సరిగ్గా ఉన్నాయి.` + (failed.length ? ` మెరుగుపరచాల్సినవి: ${f}.` : ''),
      hi: `${total} में से ${passed} जाँच ठीक हैं।` + (failed.length ? ` सुधारना है: ${f}।` : ''),
      en: `${passed} of ${total} checks pass.` + (failed.length ? ` To improve: ${f}.` : ''),
      bn: `${total}টির মধ্যে ${passed}টি ঠিক আছে।` + (failed.length ? ` উন্নতি দরকার: ${f}।` : ''),
      mr: `${total} पैकी ${passed} तपासण्या ठीक.` + (failed.length ? ` सुधारायचे: ${f}.` : ''),
      ta: `${total} இல் ${passed} சரியாக உள்ளன.` + (failed.length ? ` மேம்படுத்த வேண்டியவை: ${f}.` : ''),
      kn: `${total} ರಲ್ಲಿ ${passed} ಸರಿಯಾಗಿವೆ.` + (failed.length ? ` ಸುಧಾರಿಸಬೇಕಾದವು: ${f}.` : ''),
      od: `${total}ଟି ମଧ୍ୟରୁ ${passed}ଟି ଠିକ୍ ଅଛି।` + (failed.length ? ` ସୁଧାରିବାକୁ: ${f}।` : ''),
      ml: `${total} ൽ ${passed} എണ്ണം ശരിയാണ്.` + (failed.length ? ` മെച്ചപ്പെടുത്താനുള്ളവ: ${f}.` : ''),
      gu: `${total} માંથી ${passed} તપાસ બરાબર છે.` + (failed.length ? ` સુધારવાનું: ${f}.` : ''),
    };
  },
  print: { te: 'ప్రింట్', hi: 'प्रिंट', en: 'Print', bn: 'প্রিন্ট', mr: 'प्रिंट', ta: 'அச்சிடு', kn: 'ಮುದ್ರಿಸಿ', od: 'ପ୍ରିଣ୍ଟ', ml: 'പ്രിന്റ്', gu: 'પ્રિન્ટ' } as Texts,
  // P2-21 surnames
  surnameAsk: (first: string): Texts => ({
    te: `${first} అనే పేరు ఇద్దరికి ఉంది. ఇంటి పేరు కూడా చెప్పండి.`,
    hi: `${first} नाम दो सदस्यों का है। कृपया उपनाम भी बोलिए।`,
    en: `Two members are called ${first}. Please say the surname too.`,
    bn: `${first} নামে দুজন সদস্য আছেন। পদবিও বলুন।`,
    mr: `${first} नावाच्या दोन सदस्य आहेत. आडनावही सांगा.`,
    ta: `${first} என்ற பெயரில் இருவர் உள்ளனர். குடும்பப் பெயரையும் சொல்லுங்கள்.`,
    kn: `${first} ಎಂಬ ಹೆಸರಿನ ಇಬ್ಬರು ಸದಸ್ಯರಿದ್ದಾರೆ. ಮನೆತನದ ಹೆಸರನ್ನೂ ಹೇಳಿ.`,
    od: `${first} ନାମରେ ଦୁଇଜଣ ସଦସ୍ୟା ଅଛନ୍ତି। ସାଙ୍ଗିଆ ମଧ୍ୟ କୁହନ୍ତୁ।`,
    ml: `${first} എന്ന പേരിൽ രണ്ട് അംഗങ്ങളുണ്ട്. വീട്ടുപേരും പറയൂ.`,
    gu: `${first} નામના બે સભ્ય છે. અટક પણ કહો.`,
  }),
  shareVoice: { te: 'వాయిస్ రసీదు పంపండి', hi: 'आवाज़ रसीद भेजें', en: 'Send voice receipt', bn: 'ভয়েস রসিদ পাঠান', mr: 'आवाज पावती पाठवा', ta: 'குரல் ரசீது அனுப்பு', kn: 'ಧ್ವನಿ ರಸೀದಿ ಕಳುಹಿಸಿ', od: 'ଭଏସ୍ ରସିଦ ପଠାନ୍ତୁ', ml: 'ശബ്ദ രസീത് അയയ്ക്കൂ', gu: 'અવાજ રસીદ મોકલો' } as Texts,
  shareText: { te: 'రసీదు పంపండి', hi: 'रसीद भेजें', en: 'Send receipt', bn: 'রসিদ পাঠান', mr: 'पावती पाठवा', ta: 'ரசீது அனுப்பு', kn: 'ರಸೀದಿ ಕಳುಹಿಸಿ', od: 'ରସିଦ ପଠାନ୍ତୁ', ml: 'രസീത് അയയ്ക്കൂ', gu: 'રસીદ મોકલો' } as Texts,
  remind: { te: 'గుర్తు చేయండి', hi: 'याद दिलाएँ', en: 'Remind', bn: 'মনে করান', mr: 'आठवण करा', ta: 'நினைவூட்டு', kn: 'ನೆನಪಿಸಿ', od: 'ମନେ ପକାନ୍ତୁ', ml: 'ഓർമ്മിപ്പിക്കൂ', gu: 'યાદ અપાવો' } as Texts,
};
