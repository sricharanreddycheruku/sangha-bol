import { cashView, type Expected, type Lang, type Totals, type TurnValues } from './ledger';
import { LANGS, PACKS, isExtra, type CoreLang, type ExtraLang } from './lang';
import type { LangPack } from './lang/types';

const L = {
  setup: ['ఏర్పాటు', 'सेटअप', 'Setup'],
  language: ['భాష', 'भाषा', 'Language'],
  loanFor: ['సభ్యురాలికి అప్పు', 'सदस्य को कर्ज़', 'Loan for a member'],
  pbBalance: ['పొదుపు నిల్వ', 'बचत जमा', 'Savings balance'],
  pbOpening: ['మొదటి నిల్వ', 'शुरुआती जमा', 'Opening balance'],
  pbLoanGiven: ['అప్పు ఇచ్చారు', 'कर्ज़ दिया', 'Loan given'],
  printedOn: ['ముద్రించిన తేదీ', 'छपाई की तारीख', 'Printed on'],
  micStop: ['ఆపండి', 'रोकें', 'Stop'],
  micPaused: ['ఆపాము. మాట్లాడాలంటే మైక్ నొక్కండి', 'रोक दिया। बोलने के लिए माइक दबाइए', 'Stopped. Tap the mic to talk'],
  backToTurns: ['చెల్లింపులకు తిరిగి', 'भुगतान पर वापस', 'Back to payments'],
  groupName: ['సంఘం పేరు', 'समूह का नाम', 'Group name'],
  members: ['సభ్యులు', 'सदस्य', 'Members'],
  addName: ['పేరు చెప్పండి, "సరే" తో చేర్చండి', 'नाम बोलें, "हाँ" से जोड़ें', 'Say a name, "yes" adds it'],
  savings: ['పొదుపు', 'बचत', 'Savings'],
  instalment: ['వాయిదా', 'किस्त', 'Instalment'],
  interest: ['వడ్డీ', 'ब्याज', 'Interest'],
  fine: ['జరిమానా', 'जुर्माना', 'Fine'],
  loan: ['అప్పు', 'कर्ज़', 'Loan'],
  rate: ['వడ్డీ రేటు (నెలకు)', 'ब्याज दर (महीना)', 'Rate a month'],
  absenceFine: ['రాకపోతే జరిమానా', 'गैरहाज़िरी जुर्माना', 'Absence fine'],
  done: ['పూర్తి', 'पूरा', 'Done'],
  start: ['మీటింగ్ మొదలుపెట్టండి', 'मीटिंग शुरू करें', 'Start meeting'],
  resume: ['మీటింగ్ కొనసాగించండి', 'मीटिंग जारी रखें', 'Resume meeting'],
  past: ['పాత మీటింగ్‌లు', 'पिछली मीटिंग', 'Past meetings'],
  settings: ['సెట్టింగ్స్', 'सेटिंग्स', 'Settings'],
  records: ['రికార్డులు', 'रिकॉर्ड', 'Records'],
  chainOk: ['రికార్డులు సురక్షితం', 'रिकॉर्ड सुरक्षित', 'Records intact'],
  rollcall: ['హాజరు', 'हाज़िरी', 'Roll call'],
  present: ['ఉన్నారు', 'हाज़िर', 'Present'],
  absent: ['రాలేదు', 'गैरहाज़िर', 'Absent'],
  repeat: ['మళ్ళీ చెప్పండి', 'फिर से बोलें', 'Repeat'],
  next: ['తర్వాతి', 'अगला', 'Next'],
  talk: ['నొక్కి మాట్లాడండి', 'दबाकर बोलें', 'Tap to talk'],
  listening: ['వింటున్నాను…', 'सुन रहे हैं…', 'Listening…'],
  heard: ['విన్నది', 'सुना', 'Heard'],
  expected: ['రావాల్సింది', 'देय', 'Due'],
  yes: ['సరే', 'हाँ', 'Yes'],
  no: ['కాదు', 'नहीं', 'No'],
  keypad: ['కీప్యాడ్', 'कीपैड', 'Keypad'],
  voice: ['మాట', 'आवाज़', 'Voice'],
  balance: ['నా బ్యాలెన్స్', 'मेरा बैलेंस', 'My balance'],
  loanReq: ['అప్పు అడగండి', 'कर्ज़ माँगें', 'Loan request'],
  loans: ['అప్పులు', 'कर्ज़', 'Loans'],
  who: ['ఎవరు?', 'कौन?', 'Who?'],
  amount: ['మొత్తం', 'राशि', 'Amount'],
  purpose: ['దేనికోసం', 'किस लिए', 'Purpose'],
  months: ['నెలలు', 'महीने', 'Months'],
  given: ['ఇవ్వండి', 'दें', 'Give'],
  nextMonth: ['వచ్చే నెల', 'अगले महीने', 'Next month'],
  refuse: ['వద్దు', 'न दें', "Don't give"],
  close: ['మీటింగ్ ముగింపు', 'मीटिंग खत्म', 'Close meeting'],
  presentCount: ['హాజరు', 'हाज़िर', 'Present'],
  principal: ['అసలు', 'मूलधन', 'Principal'],
  fines: ['జరిమానాలు', 'जुर्माने', 'Fines'],
  loansGiven: ['ఇచ్చిన అప్పులు', 'दिए कर्ज़', 'Loans given'],
  cash: ['బ్యాంకులో వేయాల్సింది', 'बैंक में जमा करने की नकद', 'Cash to deposit'],
  lock: ['సరే, లాక్ చేయండి', 'हाँ, लॉक करें', 'Yes, lock'],
  locked: ['లాక్ అయింది', 'लॉक हो गया', 'Locked'],
  passbook: ['పాస్‌బుక్', 'पासबुक', 'Passbook'],
  minutes: ['మినిట్స్', 'कार्यवृत्त', 'Minutes'],
  sendFile: ['ఫైల్ పంపండి', 'फ़ाइल भेजें', 'Send file'],
  savingsTotal: ['మొత్తం పొదుపు', 'कुल बचत', 'Total savings'],
  loanLeft: ['మిగిలిన అప్పు', 'बाकी कर्ज़', 'Loan left'],
  play: ['వినండి', 'सुनें', 'Play'],
  typed: ['టైప్ చేశారు', 'टाइप किया', 'typed'],
  confirmBig: ['ఇది చాలా ఎక్కువ. సరేనా?', 'यह बहुत ज़्यादा है। ठीक है?', 'This is very high. Confirm?'],
  done1: ['అయిపోయింది', 'हो गया', 'Already done'],
  correct: ['సరిచేయండి', 'सुधारें', 'Correct it'],
  home: ['హోమ్', 'होम', 'Home'],
  sample: ['నమూనా సంఘం', 'नमूना समूह', 'Load sample group'],
  synonyms: ['మా మాటలు (మాట = అర్థం)', 'शब्द सूची (शब्द = अर्थ)', 'Synonym list (word = meaning)'],
  save: ['సేవ్', 'सेव', 'Save'],
  meeting: ['మీటింగ్', 'मीटिंग', 'Meeting'],
  withdraw: ['బ్యాంకు నుంచి తీసుకోవాల్సింది', 'बैंक से निकालने की नकद', 'Cash to withdraw'],
  banNetwork: ['సిగ్నల్ లేదు: కీప్యాడ్ వాడండి', 'सिग्नल नहीं: कीपैड मोड', 'No signal: keypad mode'],
  banMic: ['మైక్ ఆగిపోయింది: కీప్యాడ్ లేదా టైప్ వాడండి', 'माइक बंद है: कीपैड या टाइपिंग इस्तेमाल करें', 'Microphone blocked: use the keypad or typing'],
  banUnsupported: ['ఈ బ్రౌజర్‌లో తెలుగు మాట వినపడదు. Chrome వాడండి, లేదా సర్వం వాయిస్ ఆన్ చేయండి. ఇప్పటికి కీప్యాడ్ వాడండి',
    'यह ब्राउज़र इस भाषा की आवाज़ नहीं सुन पा रहा। Chrome इस्तेमाल करें या सर्वम आवाज़ चालू करें। कीपैड अभी चलेगा',
    'This browser cannot hear this language. Use Chrome or turn on the Sarvam voice. The keypad works now'],
  banStorage: ['ఫోన్ మెమరీ నిండింది: ఇప్పుడే ఫైల్ పంపండి', 'स्टोरेज भरा है: अभी फ़ाइल भेजें', 'Storage full: export now'],
  banNoVoice: ['ఫోన్‌లో ఈ భాష గొంతు లేదు, పెద్ద అంకెలు చూడండి', 'इस भाषा की आवाज़ नहीं है, बड़े अंक देखें', 'No voice for this language, read the big numbers'],
  banTampered: ['మీటింగ్ బయట రికార్డులు మారాయి', 'मीटिंग के बाहर रिकॉर्ड बदले गए', 'Records changed outside a meeting'],
  offlineVoice: ['ఇంటర్నెట్ లేకుండా మాటలు గుర్తించలేం. కీప్యాడ్ వాడండి. మీ లెక్కలు ఈ ఫోన్‌లోనే ఉంటాయి.', 'इंटरनेट के बिना बोली पहचानना संभव नहीं है। कीपैड इस्तेमाल करें। आपके खाते इस फ़ोन में हैं।', 'Speech recognition needs internet. Use the keypad. Your books are saved on this device.'],
  typeBox: ['ఇక్కడ టైప్ చేయండి', 'बोलने की जगह टाइप करें', 'Type instead of speaking'],
  dueHint: ['"సరే" అంటే అన్నీ రావాల్సినంత', '"हाँ" बोलें तो सब देय अनुसार', 'Say "yes" for everything as due'],
  demoTools: ['డెమో సాధనాలు', 'डेमो टूल', 'Demo tools'],
  tamper: ['సేవ్ అయిన ఒక మొత్తాన్ని చేతితో మార్చండి', 'सेव की गई एक राशि हाथ से बदलें', 'Edit one saved amount by hand'],
  tamperNone: ['ముందు ఒక సభ్యురాలి నమోదు సేవ్ చేయండి', 'पहले एक सदस्य की एंट्री सेव करें', 'Save one member entry first'],
  resetSample: ['నమూనా డేటా రీసెట్', 'नमूना डेटा रीसेट', 'Reset sample data'],
  pendingExport: ['సిగ్నల్ వచ్చాక పంపుతాం', 'सिग्नल आने पर भेजेंगे', 'Will send when signal returns'],
  newGroup: ['కొత్త సంఘం', 'नया समूह', 'New group'],
  cancel: ['వెనక్కి', 'वापस', 'Back'],
  jsonBackup: ['పూర్తి బ్యాకప్ (JSON)', 'JSON बैकअप', 'JSON backup'],
  corrected: ['సరిచేసిన నమోదు, పాతది కూడా రికార్డులో ఉంది', 'सुधारी गई एंट्री, मूल रिकॉर्ड में है', 'Corrected entry, the original stays in the record'],
  loanPrompt: ['అప్పు కావాల్సిన వారి పేరు చెప్పండి. అయిపోతే "తర్వాతి"', 'जिसे कर्ज़ चाहिए उसका नाम बोलें। हो गया तो "अगला"', 'Say the name of who wants a loan. When done, say "next"'],
  loanSpoken: ['ఎవరికి అప్పు?', 'किसे कर्ज़?', 'Who wants a loan?'],
  whichOne: ['ఏది?', 'कौन सा?', 'Which one?'],
  handsFree: ['నొక్కకుండానే వినడం', 'हैंड्स-फ़्री (अपने आप सुनना)', 'Hands-free (listens by itself)'],
  dismiss: ['మూసివేయండి', 'बंद करें', 'Close'],
  voiceHi: ['హిందీ గొంతు వాడండి', 'हिंदी आवाज़ इस्तेमाल करें', 'Use the Hindi voice'],
  voiceEn: ['ఇంగ్లీష్ గొంతు వాడండి', 'अंग्रेज़ी आवाज़ इस्तेमाल करें', 'Use the English voice'],
  captions: ['మాటల కింద ఇంగ్లీష్ చూపండి', 'बोली के नीचे अंग्रेज़ी दिखाएँ', 'English captions'],
} satisfies Record<string, [string, string, string]>;

/**
 * Example phrases shown on the talk buttons and listed in the README.
 * Every one is accepted by the parser in tests/parser.test.ts.
 */
const H = {
  start: ['మీటింగ్ మొదలు పెట్టు', 'मीटिंग शुरू करो', 'start meeting'],
  roll: ['ఉన్నాను / రాలేదు', 'हाज़िर / गैरहाज़िर', 'present / absent'],
  yes: ['సరే', 'हाँ', 'yes'],
  turn: ['పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై', 'बचत सौ, किस्त हज़ार, ब्याज सत्तर', 'savings 100 instalment 1000 interest 70'],
  next: ['తర్వాతి', 'अगला', 'next'],
  loanWho: ['అప్పులు / తర్వాతి', 'कर्ज़ / अगला', 'loans / next'],
  loanAsk: ['నాకు పది వేలు అప్పు కావాలి, మేకల కోసం', 'मुझे दस हज़ार कर्ज़ चाहिए, बकरी के लिए', 'I need ten thousand loan for goats'],
  months: ['పది నెలలు', 'दस महीने', 'ten months'],
  give: ['ఇవ్వండి', 'दे दो', 'give'],
  close: ['మీటింగ్ ముగింపు', 'मीटिंग खत्म', 'close meeting'],
  passbook: ['లక్ష్మి పాస్బుక్', 'Lakshmi पासबुक', 'Lakshmi passbook'],
  balance: ['నా బ్యాలెన్స్ ఎంత', 'मेरा बैलेंस कितना है', 'my balance'],
  sendFile: ['ఫైల్ పంపు', 'फ़ाइल भेजो', 'send file'],
  savingsAmt: ['వంద', 'सौ', 'hundred'],
  rate: ['రూపాయి వడ్డీ', 'रुपये ब्याज', 'one rupee interest'],
} satisfies Record<string, [string, string, string]>;
export type LabelKey = keyof typeof L;
const IDX: Record<CoreLang, number> = { te: 0, hi: 1, en: 2 };
export const t = (k: LabelKey, lang: Lang) => (isExtra(lang) ? PACKS[lang].ui[k] : L[k][IDX[lang]]);

export type HintKey = keyof typeof H;
export const hint = (k: HintKey, lang: Lang) => (isExtra(lang) ? PACKS[lang].hints[k] : H[k][IDX[lang]]);
export const HINT_KEYS = Object.keys(H) as HintKey[];
/** A hint as a button label, in quotes. */
/** The example under Talk on a turn, built from this member's own dues so it matches what she really owes. */
export const turnHint = (lang: Lang, e: { savings: number; instalment: number; interest: number }) => {
  const w = isExtra(lang) ? [t('savings', lang), t('instalment', lang), t('interest', lang)]
    : { te: ['పొదుపు', 'వాయిదా', 'వడ్డీ'], hi: ['बचत', 'किस्त', 'ब्याज'], en: ['savings', 'instalment', 'interest'] }[lang];
  const parts = [`${w[0]} ${e.savings}`];
  if (e.instalment > 0) parts.push(`${w[1]} ${e.instalment}`);
  if (e.interest > 0) parts.push(`${w[2]} ${e.interest}`);
  return `"${parts.join(lang === 'en' ? ' ' : ', ')}"`;
};
export const quoted = (k: HintKey, lang: Lang) => `"${hint(k, lang)}"`;

const PURPOSE_NAMES: Record<string, Core> = {
  goats: { te: 'మేకలు', hi: 'बकरी', en: 'goats' },
  buffalo: { te: 'గేదెలు', hi: 'भैंस', en: 'buffalo' },
  education: { te: 'చదువు', hi: 'पढ़ाई', en: 'education' },
  medical: { te: 'వైద్యం', hi: 'इलाज', en: 'medical' },
  wedding: { te: 'పెళ్లి', hi: 'शादी', en: 'wedding' },
  business: { te: 'వ్యాపారం', hi: 'व्यापार', en: 'business' },
  farming: { te: 'వ్యవసాయం', hi: 'खेती', en: 'farming' },
  cow: { te: 'ఆవు', hi: 'गाय', en: 'cow' },
};
/** A loan purpose in the group's language; a word the parser did not know is shown as it was said. */
export const purposeName = (p: string, lang: Lang) => (isExtra(lang) ? PACKS[lang].purposes[p as keyof LangPack['purposes']] : PURPOSE_NAMES[p]?.[lang as CoreLang]) ?? p;

const DECISION_NAMES: Record<string, Core> = {
  given: { te: 'ఇచ్చారు', hi: 'दिया गया', en: 'Given' },
  next_month: { te: 'వచ్చే నెల', hi: 'अगले महीने', en: 'Next month' },
  refused: { te: 'ఇవ్వలేదు', hi: 'नहीं दिया', en: 'Not given' },
};
export const decisionName = (d: string, lang: Lang) => (isExtra(lang) ? PACKS[lang].decisions[d as keyof LangPack['decisions']] : DECISION_NAMES[d]?.[lang as CoreLang]) ?? d;

export const inr = (n: number) => n.toLocaleString('en-IN');

/** "Cash to deposit 4,000" or, when negative, "Cash to withdraw 4,850". */
export const cashLine = (cash: number, lang: Lang) => {
  const v = cashView(cash);
  return `${t(v.withdraw ? 'withdraw' : 'cash', lang)} ${inr(v.amount)}`;
};
type Core = Record<CoreLang, string>;
type Texts = Record<Lang, string>;
const EXTRA = LANGS.filter(isExtra) as ExtraLang[];
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
/** Telugu, Hindi and English texts as written here, plus the same sentence from each other language's template. */
const mk = (core: Core, f: (p: LangPack, l: ExtraLang) => string): Texts => {
  const out = { ...core } as Texts;
  for (const l of EXTRA) out[l] = PACKS[l] ? f(PACKS[l], l) : core.en;
  return out;
};

/** What is short (or over) against what is due, with the amount, e.g. "Savings 50 short." */
export function shortfalls(exp: Expected, v: TurnValues): Texts {
  const out: Core[] = [];
  const add = (te: string, hi: string, en: string) => out.push({ te, hi, en });
  // the same findings for the other languages: [template, label, amount]
  const x: ['short' | 'missed' | 'over', LabelKey, string][] = [];
  if (v.savings < exp.savings) {
    const d = inr(exp.savings - v.savings);
    add(`పొదుపు ${d} తక్కువ.`, `बचत ${d} कम।`, `Savings ${d} short.`);
    x.push(['short', 'savings', d]);
  }
  if (exp.instalment > 0 && v.principal === 0) {
    const d = inr(exp.instalment);
    add(`వాయిదా ${d} కట్టలేదు.`, `किस्त ${d} नहीं दी।`, `Instalment ${d} missed.`);
    x.push(['missed', 'instalment', d]);
  } else if (v.principal < exp.instalment) {
    const d = inr(exp.instalment - v.principal);
    add(`వాయిదా ${d} తక్కువ.`, `किस्त ${d} कम।`, `Instalment ${d} short.`);
    x.push(['short', 'instalment', d]);
  }
  if (v.interest < exp.interest) {
    const d = inr(exp.interest - v.interest);
    add(`వడ్డీ ${d} తక్కువ.`, `ब्याज ${d} कम।`, `Interest ${d} short.`);
    x.push(['short', 'interest', d]);
  } else if (v.interest > exp.interest) {
    const d = inr(v.interest - exp.interest);
    add(`వడ్డీ ${d} ఎక్కువ.`, `ब्याज ${d} ज़्यादा।`, `Interest ${d} over.`);
    x.push(['over', 'interest', d]);
  }
  return mk({ te: out.map((y) => y.te).join(' '), hi: out.map((y) => y.hi).join(' '), en: out.map((y) => y.en).join(' ') },
    (p, l) => x.map(([k, f, d]) => fill(p.say[k], { w: t(f, l), d })).join(' '));
}

const sayAll = (key: keyof LangPack['say'], core: Core, v: Record<string, string | number> = {}): Texts => mk(core, (p) => fill(p.say[key], v));

export const say = {
  rollName: (n: string): Texts => mk({ te: `${n} గారు?`, hi: `${n} जी?`, en: `${n}?` }, (p) => fill(p.say.addr, { n }) + '?'),
  again: (): Texts => sayAll('again', { te: 'మళ్ళీ చెప్పండి', hi: 'फिर से बोलिए', en: 'Please say again' }),
  /** after a miss: ask to come closer when the recording was soft or the room loud, else to say it again */
  retry: (level: string): Texts => (level === 'ok' ? say.again() : level === 'noisy' ? say.onePerson() : say.closer()),
  /** a loud room usually means several people spoke at once */
  onePerson: (): Texts => sayAll('onePerson', { te: 'ఒక్కరే చెప్పండి, ఫోన్ దగ్గరగా', hi: 'एक-एक करके बोलिए, फ़ोन के पास', en: 'One person at a time, close to the phone' }),
  meanStart: (): Texts => sayAll('meanStart', { te: 'మీటింగ్ మొదలు పెట్టాలా? సరే అనండి', hi: 'मीटिंग शुरू करें? हाँ बोलिए', en: 'Start the meeting? Say yes' }),
  closer: (): Texts => sayAll('closer', { te: 'కొంచెం ఫోన్ దగ్గరగా మాట్లాడండి', hi: 'थोड़ा पास आकर बोलिए', en: 'Please come closer to the phone' }),
  keypad: (): Texts => sayAll('keypad', { te: 'కీప్యాడ్ వాడండి', hi: 'कीपैड इस्तेमाल करें', en: 'Please use the keypad' }),
  noSignal: (): Texts => sayAll('noSignal', { te: 'సిగ్నల్ లేదు, కీప్యాడ్ వాడండి', hi: 'सिग्नल नहीं है, कीपैड इस्तेमाल करें', en: 'No signal, use the keypad' }),
  readBack: (n: string, v: TurnValues, exp: Expected): Texts => {
    const sf = shortfalls(exp, v);
    // te / hi skip an amount that is 0 and was not due, so a turn with only savings is one short line
    const say0 = (x: number, due: number) => x > 0 || due > 0;
    const part = (w: [string, string, string, string]) => [`${w[0]} ${inr(v.savings)}`,
      ...(say0(v.principal, exp.instalment) ? [`${w[1]} ${inr(v.principal)}`] : []),
      ...(say0(v.interest, exp.interest) ? [`${w[2]} ${inr(v.interest)}`] : []),
      ...(v.fine > 0 ? [`${w[3]} ${inr(v.fine)}`] : [])].join(', ');
    return mk({
      te: `${n} గారు, ${part(['పొదుపు', 'వాయిదా', 'వడ్డీ', 'జరిమానా'])}. ${sf.te ? sf.te + ' ' : ''}సరేనా?`,
      hi: `${n} जी, ${part(['बचत', 'किस्त', 'ब्याज', 'जुर्माना'])}। ${sf.hi ? sf.hi + ' ' : ''}ठीक है?`,
      en: `${n}, savings ${inr(v.savings)}, instalment ${inr(v.principal)}, interest ${inr(v.interest)}, fine ${inr(v.fine)}. ${sf.en ? sf.en + ' ' : ''}Correct?`,
    }, (p, l) => `${fill(p.say.addr, { n })}, ${part([t('savings', l), t('instalment', l), t('interest', l), t('fine', l)])}. ${sf[l] ? sf[l] + ' ' : ''}${p.say.ok}`);
  },
  balance: (n: string, s: number, l: number): Texts => mk({
    te: `${n} గారు, మొత్తం పొదుపు ${inr(s)}, మిగిలిన అప్పు ${inr(l)}`,
    hi: `${n} जी, कुल बचत ${inr(s)}, बाकी कर्ज़ ${inr(l)}`,
    en: `${n}, total savings ${inr(s)}, loan left ${inr(l)}`,
  }, (p, g) => `${fill(p.say.addr, { n })}, ${t('savingsTotal', g)} ${inr(s)}, ${t('loanLeft', g)} ${inr(l)}`),
  loanWho: (): Texts => mk({ te: t('loanSpoken', 'te'), hi: t('loanSpoken', 'hi'), en: t('loanSpoken', 'en') }, (_, l) => t('loanSpoken', l)),
  askMonths: (): Texts => sayAll('askMonths', { te: 'ఎన్ని నెలలు?', hi: 'कितने महीने?', en: 'How many months?' }),
  totals: (x: Totals): Texts => mk({
    te: `హాజరు ${x.present}. పొదుపు ${inr(x.savings)}. అసలు ${inr(x.principal)}. వడ్డీ ${inr(x.interest)}. జరిమానాలు ${inr(x.fines)}. ఇచ్చిన అప్పులు ${inr(x.loansGiven)}. ${cashLine(x.cash, 'te')}.`,
    hi: `हाज़िर ${x.present}। बचत ${inr(x.savings)}। मूलधन ${inr(x.principal)}। ब्याज ${inr(x.interest)}। जुर्माने ${inr(x.fines)}। दिए कर्ज़ ${inr(x.loansGiven)}। ${cashLine(x.cash, 'hi')}।`,
    en: `Present ${x.present}. Savings ${inr(x.savings)}. Principal ${inr(x.principal)}. Interest ${inr(x.interest)}. Fines ${inr(x.fines)}. Loans given ${inr(x.loansGiven)}. `
      + `${cashLine(x.cash, 'en')}.`,
  }, (_, l) => `${t('presentCount', l)} ${x.present}. ${t('savings', l)} ${inr(x.savings)}. ${t('principal', l)} ${inr(x.principal)}. ${t('interest', l)} ${inr(x.interest)}. `
    + `${t('fines', l)} ${inr(x.fines)}. ${t('loansGiven', l)} ${inr(x.loansGiven)}. ${cashLine(x.cash, l)}.`),
  closest: (names: string[]): Texts => mk({ te: `మీరు ${names.join(', ')} అన్నారా?`, hi: `क्या आपने ${names.join(', ')} कहा?`, en: `Did you mean ${names.join(', ')}?` }, (p) => fill(p.say.closest, { names: names.join(', ') })),
  // an amount that looks like the amount due with a zero lost or added
  didYouMean: (f: LabelKey, from: number, to: number): Texts => mk({
    te: `${t(f, 'te')} ${inr(from)} విన్నాను. మీరు ${inr(to)} అన్నారా?`,
    hi: `${t(f, 'hi')} ${inr(from)} सुना। क्या आपने ${inr(to)} कहा?`,
    en: `Heard ${t(f, 'en')} ${inr(from)}. Did you mean ${inr(to)}?`,
  }, (p, l) => fill(p.say.didYou, { f: t(f, l), from: inr(from), to: inr(to) })),
  exportNow: (): Texts => sayAll('exportNow', { te: 'ఇప్పుడే ఫైల్ పంపండి', hi: 'अभी फ़ाइल भेजें', en: 'Export now' }),
};
