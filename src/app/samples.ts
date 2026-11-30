// Sample phrases for the "Try a sample" button. Each one is fed to the same handler as the typed box,
// so parsing, read-back, flags and saving follow the real path.
import type { Expected, Lang } from '../ledger';

export type SampleStep = 'rollcall' | 'turn-idle' | 'turn-confirm' | 'turn-saved' | 'loan-who' | 'loan-ask' | 'loan-months' | 'loan-decide' | 'loan-confirm';

const W = {
  te: { present: 'ఉన్నాను', absent: 'రాలేదు', yes: 'సరే', next: 'తర్వాత', savings: 'పొదుపు', instalment: 'వాయిదా', interest: 'వడ్డీ',
    ask: 'నాకు పది వేల అప్పు కావాలి', months: 'పది నెలలు', give: 'ఇవ్వండి' },
  hi: { present: 'हाँ मौजूद हूँ', absent: 'नहीं आया', yes: 'ठीक है', next: 'अगला', savings: 'बचत', instalment: 'किस्त', interest: 'ब्याज',
    ask: 'मुझे दस हज़ार का कर्ज़ चाहिए', months: 'दस महीने', give: 'दे दो' },
  en: { present: 'present', absent: 'absent', yes: 'yes', next: 'next', savings: 'savings', instalment: 'instalment', interest: 'interest',
    ask: 'I need ten thousand loan', months: 'ten months', give: 'give' },
  bn: { present: 'উপস্থিত', absent: 'আসেনি', yes: 'হ্যাঁ', next: 'পরের', savings: 'সঞ্চয়', instalment: 'কিস্তি', interest: 'সুদ',
    ask: 'আমার দশ হাজার টাকা ঋণ চাই, ছাগলের জন্য', months: 'দশ মাস', give: 'দিন' },
  mr: { present: 'हजर', absent: 'आले नाही', yes: 'हो', next: 'पुढचे', savings: 'बचत', instalment: 'हप्ता', interest: 'व्याज',
    ask: 'मला दहा हजार रुपये कर्ज हवे, शेळ्यांसाठी', months: 'दहा महिने', give: 'द्या' },
  ta: { present: 'வந்தேன்', absent: 'வரவில்லை', yes: 'சரி', next: 'அடுத்து', savings: 'சேமிப்பு', instalment: 'தவணை', interest: 'வட்டி',
    ask: 'எனக்குப் பத்தாயிரம் ரூபாய் கடன் வேண்டும், ஆடுகளுக்காக', months: 'பத்து மாதம்', give: 'கொடு' },
  kn: { present: 'ಇದ್ದೇನೆ', absent: 'ಬಂದಿಲ್ಲ', yes: 'ಹೌದು', next: 'ಮುಂದಿನದು', savings: 'ಉಳಿತಾಯ', instalment: 'ಕಂತು', interest: 'ಬಡ್ಡಿ',
    ask: 'ನನಗೆ ಹತ್ತು ಸಾವಿರ ರೂಪಾಯಿ ಸಾಲ ಬೇಕು, ಮೇಕೆಗಳಿಗೆ', months: 'ಹತ್ತು ತಿಂಗಳು', give: 'ಕೊಡಿ' },
  od: { present: 'ଉପସ୍ଥିତ', absent: 'ଆସିନାହିଁ', yes: 'ହଁ', next: 'ପରବର୍ତ୍ତୀ', savings: 'ସଞ୍ଚୟ', instalment: 'କିସ୍ତି', interest: 'ସୁଧ',
    ask: 'ମୋତେ ଦଶ ହଜାର ଟଙ୍କା ଋଣ ଦରକାର, ଛେଳି ପାଇଁ', months: 'ଦଶ ମାସ', give: 'ଦିଅ' },
  ml: { present: 'ഉണ്ട്', absent: 'വന്നിട്ടില്ല', yes: 'അതെ', next: 'അടുത്തത്', savings: 'സമ്പാദ്യം', instalment: 'തവണ', interest: 'പലിശ',
    ask: 'എനിക്ക് പതിനായിരം രൂപ വായ്പ വേണം, ആടിനു വേണ്ടി', months: 'പത്ത് മാസം', give: 'കൊടുക്കൂ' },
  gu: { present: 'હાજર', absent: 'આવ્યા નથી', yes: 'હા', next: 'આગળ', savings: 'બચત', instalment: 'હપ્તો', interest: 'વ્યાજ',
    ask: 'મને દસ હજાર રૂપિયાની લોન જોઈએ, બકરી માટે', months: 'દસ મહિના', give: 'આપો' },
} as const satisfies Record<Lang, Record<string, string>>;

/**
 * The phrase for this step. n counts taps so the phrases cycle; exp is what the current member owes
 * this month (turn steps); name is the member to pick (loan-who).
 */
export function samplePhrase(lang: Lang, step: SampleStep, n = 0, exp?: Expected, name = ''): string {
  const w = W[lang];
  switch (step) {
    case 'rollcall': return n % 4 === 3 ? w.absent : w.present;
    case 'turn-idle': {
      // every second tap says only "yes", which means everything as due
      if (!exp || n % 2 === 1) return w.yes;
      const parts = [`${w.savings} ${exp.savings}`];
      if (exp.instalment > 0) parts.push(`${w.instalment} ${exp.instalment}`);
      if (exp.interest > 0) parts.push(`${w.interest} ${exp.interest}`);
      return parts.join(', ');
    }
    case 'turn-confirm': return w.yes;
    case 'turn-saved': return w.next;
    case 'loan-who': return name;
    case 'loan-ask': return w.ask;
    case 'loan-months': return w.months;
    case 'loan-decide': return w.give;
    case 'loan-confirm': return w.yes;
  }
}

const X = {
  te: { all: 'అందరూ ఉన్నారు', except: (n: string) => `అందరూ వచ్చారు ${n} తప్ప`, repeat: 'మళ్ళీ చెప్పండి', no: 'కాదు', balance: 'నా బ్యాలెన్స్ ఎంత', pause: 'ఆగు',
    fine: 'జరిమానా', ask2: 'ఐదు వేలు మేకల కోసం ఆరు నెలలు', ask3: 'రెండు వేలు చదువు కోసం', six: 'ఆరు నెలలు', refuse: 'ఇవ్వొద్దు', later: 'వచ్చే నెల', done: 'అప్పులు అయిపోయాయి, తర్వాత' },
  hi: { all: 'सब हाज़िर हैं', except: (n: string) => `${n} को छोड़कर सब हाज़िर`, repeat: 'फिर से बोलो', no: 'नहीं', balance: 'मेरा बैलेंस कितना है', pause: 'रुको',
    fine: 'जुर्माना', ask2: 'पाँच हज़ार बकरी के लिए छह महीने', ask3: 'दो हज़ार रुपये पढ़ाई के लिए', six: 'छह महीने', refuse: 'मत दो', later: 'अगले महीने', done: 'कर्ज़ हो गए, अगला' },
  en: { all: 'all present', except: (n: string) => `all present except ${n}`, repeat: 'repeat', no: 'no', balance: 'my balance', pause: 'pause',
    fine: 'fine', ask2: 'five thousand for goats six months', ask3: 'two thousand for education', six: 'six months', refuse: "don't give", later: 'next month', done: 'next' },
  bn: { all: 'সবাই এসেছে', except: (n: string) => `${n} ছাড়া সবাই এসেছে`, repeat: 'আবার বলুন', no: 'না', balance: 'আমার ব্যালেন্স কত', pause: 'থামুন',
    fine: 'জরিমানা', ask2: 'পাঁচ হাজার ছাগলের জন্য ছয় মাস', ask3: 'দুই হাজার শিক্ষার জন্য', six: 'ছয় মাস', refuse: 'দেবেন না', later: 'পরের মাসে', done: 'পরের' },
  mr: { all: 'सगळे आले', except: (n: string) => `${n} सोडून सगळे आले`, repeat: 'पुन्हा सांगा', no: 'नाही', balance: 'माझी शिल्लक किती', pause: 'थांबा',
    fine: 'दंड', ask2: 'पाच हजार शेळ्यांसाठी सहा महिने', ask3: 'दोन हजार शिक्षण साठी', six: 'सहा महिने', refuse: 'देऊ नका', later: 'पुढच्या महिन्यात', done: 'पुढचे' },
  ta: { all: 'எல்லோரும் வந்தார்கள்', except: (n: string) => `${n} தவிர எல்லோரும் வந்தார்கள்`, repeat: 'மறுபடி சொல்லுங்கள்', no: 'இல்லை', balance: 'என் இருப்பு எவ்வளவு', pause: 'நில்லுங்கள்',
    fine: 'அபராதம்', ask2: 'ஐந்து ஆயிரம் ஆடுகளுக்காக ஆறு மாதம்', ask3: 'இரண்டாயிரம் கல்வி காக', six: 'ஆறு மாதம்', refuse: 'கொடுக்க வேண்டாம்', later: 'அடுத்த மாதம்', done: 'அடுத்து' },
  kn: { all: 'ಎಲ್ಲರೂ ಬಂದಿದ್ದಾರೆ', except: (n: string) => `${n} ಬಿಟ್ಟು ಎಲ್ಲರೂ ಬಂದಿದ್ದಾರೆ`, repeat: 'ಮತ್ತೆ ಹೇಳಿ', no: 'ಇಲ್ಲ', balance: 'ನನ್ನ ಬಾಕಿ ಎಷ್ಟು', pause: 'ನಿಲ್ಲಿಸಿ',
    fine: 'ದಂಡ', ask2: 'ಐದು ಸಾವಿರ ಮೇಕೆಗಳಿಗೆ ಆರು ತಿಂಗಳು', ask3: 'ಎರಡು ಸಾವಿರ ಶಿಕ್ಷಣ ಕ್ಕೆ', six: 'ಆರು ತಿಂಗಳು', refuse: 'ಕೊಡಬೇಡಿ', later: 'ಮುಂದಿನ ತಿಂಗಳು', done: 'ಮುಂದಿನದು' },
  od: { all: 'ସମସ୍ତେ ଆସିଛନ୍ତି', except: (n: string) => `${n} ଛଡ଼ା ସମସ୍ତେ ଆସିଛନ୍ତି`, repeat: 'ପୁଣି କୁହ', no: 'ନା', balance: 'ମୋ ବାକି କେତେ', pause: 'ଅଟକ',
    fine: 'ଜରିମାନା', ask2: 'ପାଞ୍ଚ ହଜାର ଛେଳି ପାଇଁ ଛଅ ମାସ', ask3: 'ଦୁଇ ହଜାର ଶିକ୍ଷା ପାଇଁ', six: 'ଛଅ ମାସ', refuse: 'ଦିଅ ନାହିଁ', later: 'ଆସନ୍ତା ମାସରେ', done: 'ପରବର୍ତ୍ତୀ' },
  ml: { all: 'എല്ലാവരും വന്നു', except: (n: string) => `${n} ഒഴികെ എല്ലാവരും വന്നു`, repeat: 'വീണ്ടും പറയൂ', no: 'അല്ല', balance: 'എന്റെ ബാക്കി എത്ര', pause: 'നിർത്തൂ',
    fine: 'പിഴ', ask2: 'അയ്യായിരം ആടിനു വേണ്ടി ആറ് മാസം', ask3: 'രണ്ടായിരം വിദ്യാഭ്യാസം വേണ്ടി', six: 'ആറ് മാസം', refuse: 'കൊടുക്കണ്ട', later: 'അടുത്ത മാസം', done: 'അടുത്തത്' },
  gu: { all: 'બધા આવ્યા', except: (n: string) => `${n} સિવાય બધા આવ્યા`, repeat: 'ફરી કહો', no: 'ના', balance: 'મારી બાકી કેટલી', pause: 'થોભો',
    fine: 'દંડ', ask2: 'પાંચ હજાર બકરી માટે છ મહિના', ask3: 'બે હજાર ભણતર માટે', six: 'છ મહિના', refuse: 'ના આપો', later: 'આવતા મહિને', done: 'આગળ' },
} as const satisfies Record<Lang, Record<string, string | ((n: string) => string)>>;

/** Phrases for the "Try examples" list of one step; each one goes through the typed path like a spoken sentence. */
export function examples(lang: Lang, step: SampleStep, exp?: Expected, names: string[] = []): string[] {
  const w = W[lang];
  const x = X[lang];
  const due = (s: number) => [`${w.savings} ${s}`, ...(exp && exp.instalment > 0 ? [`${w.instalment} ${exp.instalment}`] : []), ...(exp && exp.interest > 0 ? [`${w.interest} ${exp.interest}`] : [])].join(', ');
  const out: string[] = (() => {
    switch (step) {
      case 'rollcall': return [w.present, w.absent, x.all, ...(names[0] ? [x.except(names[0])] : []), x.repeat, w.next];
      case 'turn-idle': return [w.yes, ...(exp ? [due(exp.savings), `${w.savings} ${exp.savings}`, `${w.savings} ${Math.max(10, Math.round(exp.savings / 2))}`, `${due(exp.savings)}, ${x.fine} 10`] : []),
        ...(names[1] ? [`${names[1]} ${w.savings} ${exp?.savings ?? 100}`] : []), x.balance];
      case 'turn-confirm': return [w.yes, x.no, `${w.savings} ${(exp?.savings ?? 100) + 50}`, x.pause];
      case 'turn-saved': return [w.next, w.yes, x.balance];
      case 'loan-who': return [...names.slice(0, 5), x.done];
      case 'loan-ask': return [w.ask, x.ask2, x.ask3, x.no];
      case 'loan-months': return [w.months, x.six, '12', x.no];
      case 'loan-decide': return [w.give, x.later, x.refuse];
      case 'loan-confirm': return [w.yes, x.no];
    }
  })();
  return [...new Set(out)].slice(0, 8);
}

/** One phrase for each step, for the "What to say" card on the home screen; exp is a member with a loan. */
export function stepPhrases(lang: Lang, exp?: Expected, name = '') {
  const x = X[lang];
  return { roll: x.all, turn: samplePhrase(lang, 'turn-idle', 0, exp), loan: W[lang].ask, balance: `${name} ${x.balance}`.trim() };
}
