// Page commands heard on any screen: "go to settings", "venakki vellu", "होम पर जाओ". The whole sentence must be a
// page command; one extra word (a name, an amount) and it is not, so "Lakshmi home loan 5000" never leaves the page.
// These few phrases act at once and work with no network; every other wording goes to the AI (askIntent).
import { cw } from '../cluster';
import { t } from '../i18n';
import type { Intent, Screen as PageName, TabName } from '../intent';
import { LANGS } from '../lang';
import { langAsk } from '../parser';
import { rt } from '../reports/strings';
import { str } from '../screens/strings';
import { tab as tabWord } from './tabStrings';

export type NavAct = Extract<Intent, { action: 'open' | 'back' | 'tab' | 'scroll' | 'lang' | 'start' }>;
export const isNav = (a: Intent): a is NavAct => ['open', 'back', 'tab', 'scroll', 'lang', 'start'].includes(a.action);

export const SET_TABS = ['voice', 'group', 'words', 'help'] as const;
export const REPORT_TABS = ['today', 'loans', 'health', 'share', 'reg', 'minutes', 'restore'] as const;
export const pageOfTab = (k: TabName) => ((SET_TABS as readonly string[]).includes(k) ? 'settings' : 'reports');

const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
/** words that ask to go somewhere; one of them is needed when nobody tapped the mic */
const GO = set(`go goto open show take move switch visit see launch enter
  వెళ్ళు వెళ్లు వెళ్ళండి వెళ్లండి వెళ్దాం వెళ్ళాలి వెళ్లాలి పో పోదాం తెరువు తెరవండి తెరవు తెరుచు ఓపెన్ చూపించు చూపించండి చూపు తీసుకెళ్ళు తీసుకెళ్లు
  vellu vellandi veldam vellali velli po podam theruvu teruvu teravandi choopinchu chupinchu chupinchandi chupu
  जाओ जाइए जाइये चलो चलिए जाना खोलो खोलिए खोलें खोल दिखाओ दिखाइए ओपन ले jao jaiye chalo kholo kholiye dikhao jana
  যাও যান চলো খোলো খুলুন দেখাও দেখান जा चला उघडा उघड दाखवा दाखव போ போங்கள் செல் திற திறக்கவும் காட்டு காட்டுங்கள்
  ಹೋಗು ಹೋಗಿ ತೆರೆ ತೆರೆಯಿರಿ ತೋರಿಸು ತೋರಿಸಿ ଯାଅ ଯାଆନ୍ତୁ ଖୋଲ ଖୋଲନ୍ତୁ ଦେଖାଅ പോകൂ പോകുക പോ തുറക്കൂ തുറക്കുക കാണിക്കൂ જાઓ જા ખોલો બતાવો ચાલો`);
const FILL = set(`to the a an me us my please now page screen app button on into it hey ok okay i want wanna can you lets let's just section tab and
  పేజీ పేజీకి స్క్రీన్ దయచేసి ఇప్పుడు నన్ను నాకు చెయ్యి చేయి చేయండి చెయ్యండి కి కు లోకి ట్యాబ్ ki ku loki cheyyi cheyandi cheyi naaku
  पेज स्क्रीन कृपया अब मुझे को पर में के की का करो करें कीजिए टैब par pe mein ko karo kijiye mujhe pej
  পেজ পাতা করুন করো এ তে पान करा वर मध्ये பக்கம் செய் க்கு ಪುಟ ಮಾಡಿ ಗೆ ପେଜ କରନ୍ତୁ କୁ പേജ് ചെയ്യൂ પેજ કરો પર માં`);
const TAB_WORD = set('tab ట్యాబ్ टैब');
const RESUME = set(`resume continue rejoin కొనసాగించు కొనసాగించండి konasaginchu konasaginchandi జారీ जारी रखो रखें रखिए jaari rakho rakhe`);
const START = set(`start begin new మొదలు మొదలుపెట్టు మొదలుపెట్టండి పెట్టు పెట్టండి ప్రారంభించు ప్రారంభించండి modalu modalupettu modalupettandi pettu pettandi prarambhinchu
  शुरू शुरु नई नयी shuru nayi`);
const BACK = set(`back backwards previous వెనక్కి వెనక్కు వెనుకకు venakki venakku venaki वापस पीछे vapas wapas vaapas peeche piche ফিরে পেছনে পিছনে मागे परत
  பின்னால் பின்னே திரும்பி திரும்ப ಹಿಂದೆ ಹಿಂದಕ್ಕೆ ವಾಪಸ್ ପଛକୁ ଫେରି പിന്നോട്ട് തിരികെ പുറകോട്ട് પાછા પાછળ`);
const DOWN = set('down కిందికి కిందకి క్రిందికి kindiki kindaki नीचे neeche niche নিচে खाली கீழே ಕೆಳಗೆ ତଳକୁ താഴേക്ക് താഴെ નીચે');
const UP = set('up పైకి paiki ऊपर upar oopar উপরে वर மேலே ಮೇಲೆ ಮೇಲಕ್ಕೆ ଉପରକୁ മുകളിലേക്ക് ઉપર');
const SCROLL = set('scroll స్క్రోల్ स्क्रॉल స్క్రోలు');

const PAGES: [PageName, string[]][] = [
  ['home', ['home', 'homepage', 'main', 'main menu', 'first', 'హోమ్', 'హోం', 'మొదటి', 'होम', 'मुख्य', 'হোম', 'ஹோம்', 'முகப்பு', 'ಹೋಮ್', 'ହୋମ', 'ഹോം', 'હોમ']],
  ['settings', ['settings', 'setting', 'సెట్టింగ్స్', 'సెట్టింగ్', 'సెట్టింగులు', 'సెటింగ్స్', 'सेटिंग्स', 'सेटिंग', 'সেটিংস', 'அமைப்புகள்', 'செட்டிங்ஸ்', 'ಸೆಟ್ಟಿಂಗ್ಸ್', 'ସେଟିଂସ', 'സെറ്റിംഗ്സ്', 'ക്രമീകരണങ്ങൾ', 'સેટિંગ્સ']],
  ['records', ['records', 'record', 'past records', 'old records', 'past meetings', 'old meetings', 'passbooks', 'రికార్డులు', 'రికార్డ్స్', 'రికార్డు', 'రికార్డ్', 'रिकॉर्ड', 'रिकॉर्ड्स', 'রেকর্ড', 'பதிவுகள்', 'ದಾಖಲೆಗಳು', 'ରେକର୍ଡ', 'റെക്കോർഡുകൾ', 'રેકોર્ડ']],
  ['reports', ['reports', 'report', 'రిపోర్టులు', 'రిపోర్ట్స్', 'రిపోర్టు', 'రిపోర్ట్', 'నివేదికలు', 'रिपोर्ट', 'रिपोर्ट्स', 'রিপোর্ট', 'அறிக்கைகள்', 'ವರದಿಗಳು', 'ରିପୋର୍ଟ', 'റിപ്പോർട്ടുകൾ', 'અહેવાલ']],
  ['groups', ['groups', 'all groups', 'other groups', 'group list', 'అన్ని సంఘాలు', 'సంఘాలు', 'anni sanghalu', 'सभी समूह', 'सारे समूह', 'sabhi samuh']],
  ['about', ['about', 'about us', 'about data', 'గురించి', 'जानकारी']],
  ['speechtest', ['speech test', 'voice test', 'mic test', 'మాట పరీక్ష', 'बोली जांच']],
  ['setup', ['new group', 'add group', 'add new group', 'create group', 'create new group', 'కొత్త సంఘం', 'kotta sangham', 'नया समूह', 'naya samuh']],
  ['meeting', ['meeting', 'మీటింగ్', 'సమావేశం', 'मीटिंग', 'बैठक', 'মিটিং', 'সভা', 'बैठकी', 'கூட்டம்', 'மீட்டிங்', 'ಸಭೆ', 'ಮೀಟಿಂಗ್', 'ବୈଠକ', 'യോഗം', 'മീറ്റിംഗ്', 'બેઠક', 'મિટિંગ']],
];
const TAB_SAY: Record<TabName, string[]> = {
  voice: ['voice', 'sound', 'speech'], group: ['group'], words: ['words', 'my words'], help: ['help', 'demo'],
  today: ['meeting', 'today', "today's"], loans: ['loans', 'loan', 'appulu', 'అప్పు', 'कर्ज', 'karz'], health: ['health'], share: ['share', 'share out', 'shareout', 'sharing'],
  reg: ['register', 'registers'], minutes: ['minutes', 'minute'], restore: ['backup', 'restore', 'back up'],
};

const clean = (s: string) => s.toLowerCase().normalize('NFC').replace(/[​-‍]/g, '').replace(/[.,!?।;:"“”‘’()|-]/g, ' ').replace(/\s+/g, ' ').trim();
const same = (a: string, b: string) => clean(a) === clean(b);
// "సెట్టింగ్స్కి", "రికార్డుల్లోకి": the ending that means "to"
const bare = (s: string) => s.replace(/(?:ల్లోకి|లోకి|లకు|లకి|కి|కు|లో|ని|ను|ಗೆ|க்கு|ে|তে|ला|મા|માં|ലേക്ക്|କୁ)$/u, '');

let labels: Map<string, PageName> | null = null;
/** Every page by its own name on the screen, in all ten languages, plus the short list above. */
function pageNames(): Map<string, PageName> {
  if (labels) return labels;
  const m = new Map<string, PageName>();
  for (const [p, ws] of PAGES) for (const w of ws) m.set(clean(w), p);
  for (const l of LANGS) {
    const add = (p: PageName, w: string) => { if (w && !m.has(clean(w))) m.set(clean(w), p); };
    add('settings', t('settings', l)); add('records', t('records', l)); add('reports', rt('title', l)); add('home', t('home', l));
    add('meeting', t('meeting', l)); add('setup', t('newGroup', l)); add('groups', cw('title', l)); add('about', str('about', l)); add('speechtest', str('speechTest', l));
  }
  labels = m;
  return m;
}

function tabNamed(words: string, among: readonly TabName[]): TabName | null {
  return among.find((k) => TAB_SAY[k].some((w) => same(w, words)) || LANGS.some((l) => same(tabWord(k, l), words))) ?? null;
}

/**
 * The page command in a sentence, or null. `on` is the page showing now, so "voice" picks a tab only in Settings.
 * `strict`: nobody tapped the mic (an open ear, the meeting), so a bare "records" in the talk of the room is not enough.
 */
export function navAsk(text: string, on: string, strict = false): NavAct | null {
  const said = clean(text);
  if (!said || said.length > 80 || /\d/.test(said)) return null;
  for (const l of LANGS) {
    if (same(t('resume', l), said)) return { action: 'open', screen: 'meeting' };
    if (same(t('start', l), said)) return { action: 'start' };
  }
  const lang = langAsk(text);
  if (lang) return (LANGS as readonly string[]).includes(lang) ? { action: 'lang', lang: lang as (typeof LANGS)[number] } : null;

  const words = said.split(' ');
  const has = (s: Set<string>) => words.some((w) => s.has(w));
  const rest = (...drop: Set<string>[]) => words.filter((w) => !GO.has(w) && !FILL.has(w) && !drop.some((d) => d.has(w))).join(' ');
  const asked = has(GO) || has(SCROLL);

  if (has(BACK) && !rest(BACK)) return strict && !asked ? null : { action: 'back' };
  if ((has(DOWN) || has(UP)) && !rest(DOWN, UP, SCROLL)) return strict && !has(SCROLL) ? null : { action: 'scroll', to: has(DOWN) ? 'down' : 'up' };

  const names = pageNames();
  const find = (w: string) => names.get(w) ?? names.get(bare(w)) ?? names.get(bare(bare(w)));
  // "new group" keeps its "new"; "new meeting" and "resume" are about the meeting
  const left = rest();
  const tabWordSaid = has(TAB_WORD);
  const here = on === 'settings' ? SET_TABS : on === 'reports' ? REPORT_TABS : null;
  if (here && (!strict || asked || tabWordSaid)) {
    const k = tabNamed(left, here) ?? tabNamed(bare(left), here);
    // in Reports "open meeting" is still the meeting; "meeting tab" is the tab
    if (k && (k !== 'today' || tabWordSaid || !asked)) return { action: 'tab', tab: k };
  }
  const page = find(left);
  if (page) return strict && !asked ? null : { action: 'open', screen: page };
  // "loans report", "voice settings": a tab named together with its page
  for (const [p, among] of [['settings', SET_TABS], ['reports', REPORT_TABS]] as const) {
    const parts = left.split(' ');
    if (parts.length < 2 || !parts.some((w) => find(w) === p)) continue;
    const k = tabNamed(parts.filter((w) => find(w) !== p).join(' '), among);
    if (k && (!strict || asked)) return { action: 'tab', tab: k };
  }
  if (has(RESUME)) { const r = rest(RESUME); if (!r || find(r) === 'meeting') return { action: 'open', screen: 'meeting' }; }
  if (has(START) && find(rest(START)) === 'meeting') return { action: 'start' };
  return null;
}

/** Words that could be about a page: only then is the meeting reader asked about a sentence with no payment in it. */
const PAGE_WORD = /\b(?:page|screen|settings?|records?|reports?|home|main menu|groups|about|back|exit|leave|venakki|vapas|wapas)\b|పేజీ|స్క్రీన్|సెట్టింగ|రికార్డ|రిపోర్ట|హోమ్|హోం|వెనక్కి|पेज|स्क्रीन|सेटिंग|रिकॉर्ड|रिपोर्ट|होम|वापस|সেটিং|রেকর্ড|রিপোর্ট|হোম|அமைப்பு|பதிவு|அறிக்கை|முகப்பு|ಸೆಟ್ಟಿಂಗ್|ದಾಖಲೆ|ವರದಿ|ହୋମ|ସେଟିଂ|ରେକର୍ଡ|ഹോം|സെറ്റിംഗ്|റെക്കോർഡ്|હોમ|સેટિંગ|રેકોર્ડ/iu;
export const pageWords = (text: string) => PAGE_WORD.test(text) && !/\d/.test(text);
