// Parser phrases for the seven added languages. Word-list tests only: no native speaker has checked these phrases.
import { describe, expect, it } from 'vitest';
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseNumber, parseRate, parseUtterance, tokenize } from '../src/parser';
import { PACKS } from '../src/lang';
import { parseBulkRoll } from '../src/rollcall';
import { groupAsk } from '../src/groupAsk';
import type { ExtraLang } from '../src/lang';

interface Set7 {
  digits: string;
  numbers: [string, number][];
  yes: string[]; no: string[]; present: string[]; absent: string[]; next: string[]; start: string[]; close: string[]; give: string[];
  sav: string; inst: string; intr: string; loan: string;
}

const D: Record<ExtraLang, Set7> = {
  bn: {
    digits: '৫০০',
    numbers: [['বারো', 12], ['পঁচিশ', 25], ['সত্তর', 70], ['নিরানব্বই', 99], ['একশো', 100], ['দুইশো', 200], ['দুইশো পঞ্চাশ', 250], ['পাঁচশো', 500], ['এক হাজার', 1000], ['এক হাজার পাঁচশো', 1500], ['দশ হাজার', 10000], ['এক লক্ষ', 100000]],
    yes: ['হ্যাঁ', 'ঠিক আছে'], no: ['না', 'ভুল'], present: ['আছি', 'এসেছি'], absent: ['আসেনি', 'আসিনি'], next: ['পরের'], start: ['মিটিং শুরু করো', 'সভা শুরু'], close: ['মিটিং শেষ', 'সভা শেষ করো'], give: ['দিন', 'দিয়ে দিন'],
    sav: 'সঞ্চয়', inst: 'কিস্তি', intr: 'সুদ', loan: 'ঋণ',
  },
  mr: {
    digits: '५००',
    numbers: [['बारा', 12], ['पंचवीस', 25], ['सत्तर', 70], ['नव्व्याण्णव', 99], ['शंभर', 100], ['दोनशे', 200], ['दोनशे पन्नास', 250], ['पाचशे', 500], ['एक हजार', 1000], ['एक हजार पाचशे', 1500], ['दहा हजार', 10000], ['एक लाख', 100000]],
    yes: ['हो', 'बरोबर'], no: ['नाही', 'चूक'], present: ['हजर', 'आहे'], absent: ['आले नाही', 'आली नाही'], next: ['पुढचे'], start: ['बैठक सुरू करा', 'मीटिंग सुरू'], close: ['बैठक संपली', 'सभा समाप्त'], give: ['द्या', 'मंजूर'],
    sav: 'बचत', inst: 'हप्ता', intr: 'व्याज', loan: 'कर्ज',
  },
  ta: {
    digits: '௫௦௦',
    numbers: [['பன்னிரண்டு', 12], ['இருபத்தைந்து', 25], ['எழுபது', 70], ['தொண்ணூற்றொன்பது', 99], ['நூறு', 100], ['இருநூறு', 200], ['இரண்டு நூறு ஐம்பது', 250], ['ஐந்நூறு', 500], ['ஆயிரம்', 1000], ['ஆயிரம் ஐந்நூறு', 1500], ['பத்தாயிரம்', 10000], ['ஒரு லட்சம்', 100000]],
    yes: ['ஆம்', 'சரி'], no: ['இல்லை', 'தவறு'], present: ['வந்தேன்', 'இருக்கிறேன்'], absent: ['வரவில்லை', 'வரல'], next: ['அடுத்து'], start: ['கூட்டம் தொடங்கு', 'கூட்டத்தைத் தொடங்கு'], close: ['கூட்டம் முடிந்தது', 'கூட்டம் முடி'], give: ['கொடு', 'கொடுங்கள்'],
    sav: 'சேமிப்பு', inst: 'தவணை', intr: 'வட்டி', loan: 'கடன்',
  },
  kn: {
    digits: '೫೦೦',
    numbers: [['ಹನ್ನೆರಡು', 12], ['ಇಪ್ಪತ್ತೈದು', 25], ['ಎಪ್ಪತ್ತು', 70], ['ತೊಂಬತ್ತೊಂಬತ್ತು', 99], ['ನೂರು', 100], ['ಇನ್ನೂರು', 200], ['ಎರಡು ನೂರು ಐವತ್ತು', 250], ['ಐನೂರು', 500], ['ಸಾವಿರ', 1000], ['ಸಾವಿರ ಐನೂರು', 1500], ['ಹತ್ತು ಸಾವಿರ', 10000], ['ಒಂದು ಲಕ್ಷ', 100000]],
    yes: ['ಹೌದು', 'ಸರಿ'], no: ['ಇಲ್ಲ', 'ತಪ್ಪು'], present: ['ಇದ್ದೇನೆ', 'ಬಂದಿದ್ದೇನೆ'], absent: ['ಬಂದಿಲ್ಲ', 'ಬರಲಿಲ್ಲ'], next: ['ಮುಂದಿನದು'], start: ['ಸಭೆ ಶುರು ಮಾಡಿ', 'ಸಭೆ ಶುರು'], close: ['ಸಭೆ ಮುಗಿಯಿತು', 'ಸಭೆ ಮುಗಿಸಿ'], give: ['ಕೊಡಿ', 'ಮಂಜೂರು'],
    sav: 'ಉಳಿತಾಯ', inst: 'ಕಂತು', intr: 'ಬಡ್ಡಿ', loan: 'ಸಾಲ',
  },
  od: {
    digits: '୫୦୦',
    numbers: [['ବାର', 12], ['ପଚିଶ', 25], ['ସତୁରି', 70], ['ଶହେ', 100], ['ଦୁଇ ଶହ', 200], ['ଦୁଇ ଶହ ପଚାଶ', 250], ['ପାଞ୍ଚ ଶହ', 500], ['ହଜାର', 1000], ['ଏକ ହଜାର ପାଞ୍ଚ ଶହ', 1500], ['ଦଶ ହଜାର', 10000], ['ଏକ ଲକ୍ଷ', 100000], ['ପଚାଶ ପାଞ୍ଚ', 55]],
    yes: ['ହଁ', 'ଠିକ୍ ଅଛି'], no: ['ନା', 'ଭୁଲ'], present: ['ଅଛି', 'ଆସିଛି'], absent: ['ଆସିନାହିଁ', 'ଆସି ନାହିଁ'], next: ['ପରବର୍ତ୍ତୀ'], start: ['ବୈଠକ ଆରମ୍ଭ କର', 'ସଭା ଆରମ୍ଭ'], close: ['ବୈଠକ ଶେଷ', 'ସଭା ଶେଷ କର'], give: ['ଦିଅ', 'ଦିଅନ୍ତୁ'],
    sav: 'ସଞ୍ଚୟ', inst: 'କିସ୍ତି', intr: 'ସୁଧ', loan: 'ଋଣ',
  },
  ml: {
    digits: '൫൦൦',
    numbers: [['പന്ത്രണ്ട്', 12], ['ഇരുപത്തിയഞ്ച്', 25], ['എഴുപത്', 70], ['തൊണ്ണൂറ്റിയൊമ്പത്', 99], ['നൂറ്', 100], ['ഇരുനൂറ്', 200], ['ഇരുനൂറ് അമ്പത്', 250], ['അഞ്ഞൂറ്', 500], ['ആയിരം', 1000], ['ആയിരം അഞ്ഞൂറ്', 1500], ['പതിനായിരം', 10000], ['ഒരു ലക്ഷം', 100000]],
    yes: ['അതെ', 'ശരി'], no: ['അല്ല', 'തെറ്റ്'], present: ['ഉണ്ട്', 'വന്നു'], absent: ['വന്നിട്ടില്ല', 'വന്നില്ല'], next: ['അടുത്തത്'], start: ['യോഗം തുടങ്ങൂ', 'യോഗം തുടങ്ങുക'], close: ['യോഗം അവസാനിപ്പിക്കൂ', 'യോഗം കഴിഞ്ഞു'], give: ['കൊടുക്കൂ', 'കൊടുക്കുക'],
    sav: 'സമ്പാദ്യം', inst: 'തവണ', intr: 'പലിശ', loan: 'വായ്പ',
  },
  gu: {
    digits: '૫૦૦',
    numbers: [['બાર', 12], ['પચ્ચીસ', 25], ['સિત્તેર', 70], ['નવ્વાણું', 99], ['સો', 100], ['બસો', 200], ['બે સો પચાસ', 250], ['પાંચસો', 500], ['એક હજાર', 1000], ['એક હજાર પાંચસો', 1500], ['દસ હજાર', 10000], ['એક લાખ', 100000]],
    yes: ['હા', 'બરાબર'], no: ['ના', 'ખોટું'], present: ['છું', 'આવ્યા'], absent: ['આવ્યા નથી', 'આવી નથી'], next: ['આગળ'], start: ['બેઠક શરૂ કરો', 'સભા શરૂ'], close: ['બેઠક પૂરી', 'બેઠક સમાપ્ત'], give: ['આપો', 'મંજૂર'],
    sav: 'બચત', inst: 'હપ્તો', intr: 'વ્યાજ', loan: 'લોન',
  },
};

describe.each(Object.keys(D) as ExtraLang[])('parser phrases in %s', (lang) => {
  const d = D[lang];
  const n = (v: number) => d.numbers.find(([, x]) => x === v)![0];
  it.each(d.numbers)('number %s', (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });
  it('script digits', () => {
    expect(parseNumber(d.digits)).toBe(500);
    expect(parseUtterance(`${d.sav} ${d.digits}`).fields).toEqual({ savings: 500 });
  });
  it('yes, no, present, absent', () => {
    for (const t of d.yes) expect(hasCmd(t, 'yes')).toBe(true);
    for (const t of d.no) { expect(hasCmd(t, 'no')).toBe(true); expect(hasCmd(t, 'yes')).toBe(false); }
    for (const t of d.present) { expect(hasCmd(t, 'present')).toBe(true); expect(hasCmd(t, 'absent')).toBe(false); }
    for (const t of d.absent) { expect(hasCmd(t, 'absent')).toBe(true); expect(hasCmd(t, 'present')).toBe(false); }
  });
  it('next, start, close, give', () => {
    for (const t of d.next) expect(hasCmd(t, 'next')).toBe(true);
    for (const t of d.start) { expect(hasCmd(t, 'start')).toBe(true); expect(hasCmd(t, 'close')).toBe(false); }
    for (const t of d.close) { expect(hasCmd(t, 'close')).toBe(true); expect(hasCmd(t, 'start')).toBe(false); }
    for (const t of d.give) expect(hasCmd(t, 'given')).toBe(true);
  });
  it('a full turn: savings, instalment, interest', () => {
    expect(parseUtterance(`${d.sav} ${n(100)}, ${d.inst} ${n(1000)}, ${d.intr} ${n(70)}`).fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
    expect(parseUtterance(`${d.inst} ${n(500)}, ${d.sav} ${n(25)}`).fields).toEqual({ instalment: 500, savings: 25 });
    expect(parseUtterance(`${d.inst} ${n(1500)}`).fields).toEqual({ instalment: 1500 });
  });
  it('a correction', () => {
    const p = parseUtterance(`${d.sav} ${n(100)} ${d.no[0]} ${n(200)}`);
    expect(p.corrections).toHaveLength(1);
    expect(p.corrections[0].to).toBe(200);
  });
  it('a loan field and a loan request', () => {
    expect(tokenize(d.loan).some((k) => k.t === 'field' && k.f === 'loan')).toBe(true);
    expect(parseLoanRequest(PACKS[lang].hints.loanAsk)).toEqual({ amount: 10000, purpose: 'goats' });
  });
  it('every hint shown in the app is understood', () => {
    const h = PACKS[lang].hints;
    const [p, a] = h.roll.split(' / ');
    expect(hasCmd(h.start, 'start')).toBe(true);
    expect(hasCmd(h.yes, 'yes')).toBe(true);
    expect(hasCmd(h.next, 'next')).toBe(true);
    expect(hasCmd(h.close, 'close')).toBe(true);
    expect(hasCmd(h.give, 'given')).toBe(true);
    expect(hasCmd(p, 'present')).toBe(true);
    expect(hasCmd(a, 'absent')).toBe(true);
    expect(parseUtterance(h.turn).fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
    expect(parseMonths(h.months)).toBe(10);
    expect(hasCmd(h.balance, 'balance')).toBe(true);
    expect(hasCmd(h.sendFile, 'sendfile')).toBe(true);
    expect(parseNumber(h.savingsAmt)).toBe(100);
    expect(parseRate(h.rate)).toBe(0.01);
    expect(matchName(h.passbook, ['Saraswathi', 'Lakshmi', 'Padma']).best).toBe('Lakshmi');
  });
});

// roll call and group questions: [everyone, came, Lakshmi, except, not came, "who has not paid"]
const ROLL: Record<ExtraLang, string[]> = {
  bn: ['সবাই', 'আছি', 'লক্ষ্মী', 'ছাড়া', 'আসেনি', 'কে দেয়নি'],
  mr: ['सगळे', 'हजर', 'लक्ष्मी', 'वगळता', 'आली नाही', 'कोणी दिले नाही'],
  ta: ['எல்லோரும்', 'வந்தார்கள்', 'லக்ஷ்மி', 'தவிர', 'வரவில்லை', 'யார் கொடுக்கவில்லை'],
  kn: ['ಎಲ್ಲರೂ', 'ಬಂದರು', 'ಲಕ್ಷ್ಮಿ', 'ಹೊರತುಪಡಿಸಿ', 'ಬಂದಿಲ್ಲ', 'ಯಾರು ಕೊಟ್ಟಿಲ್ಲ'],
  od: ['ସମସ୍ତେ', 'ଆସିଛନ୍ତି', 'ଲକ୍ଷ୍ମୀ', 'ଛଡ଼ା', 'ଆସିନାହିଁ', 'କିଏ ଦେଇନାହିଁ'],
  ml: ['എല്ലാവരും', 'വന്നു', 'ലക്ഷ്മി', 'ഒഴികെ', 'വന്നില്ല', 'ആരാണ് ബാക്കി'],
  gu: ['બધા', 'આવ્યા', 'લક્ષ્મી', 'સિવાય', 'આવ્યા નથી', 'કોણે નથી આપ્યું'],
};
const members = [{ id: '1', name: 'Saraswathi' }, { id: '2', name: 'Lakshmi' }, { id: '3', name: 'Padma' }];
describe.each(Object.keys(ROLL) as ExtraLang[])('roll call and group questions in %s', (lang) => {
  const [all, came, name, except, notCame, ask] = ROLL[lang];
  it('everyone except one member', () => {
    expect(parseBulkRoll(`${all} ${came} ${name} ${except}`, members)).toEqual({ present: ['1', '3'], absent: ['2'], ask: null });
  });
  it('one member absent, the rest present', () => {
    expect(parseBulkRoll(`${name} ${notCame}, ${all} ${came}`, members)).toEqual({ present: ['1', '3'], absent: ['2'], ask: null });
  });
  it('who has not paid', () => {
    expect(groupAsk(ask)).toBe('unpaid');
  });
});
