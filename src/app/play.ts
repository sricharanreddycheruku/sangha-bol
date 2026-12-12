// The scripted sample meeting for "Play sample meeting" (Home > Settings > Demo tools, or ?play).
// Each line is typed into the same path as speech; wait is the pause after it in ms.
import type { UiKey } from './uiStrings';

// tour: the coach line shown from this step on under ?play&tour, so a judge knows what to watch for
export interface PlayStep { say: string; wait: number; tour?: UiKey }

const s = (say: string, wait: number, tour?: UiKey): PlayStep => ({ say, wait, tour });

// the same meeting in each app language, so a Hindi or English judge sees words in that language
const WORDS = {
  te: { start: 'మీటింగ్ మొదలుపెట్టు', roll: 'రాణి, మేరీ తప్ప అందరూ వచ్చారు', full: 'లక్ష్మి పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై', fix: 'అంజమ్మ పొదుపు వంద కాదు కాదు నూట యాభై',
    short: 'పద్మ పొదుపు యాభై, వాయిదా ఐదు వందలు, వడ్డీ యాభై', rest: 'మిగతా అందరూ పూర్తిగా కట్టారు', loan: 'వెంకాయమ్మకు మేకల కోసం పదివేలు అప్పు, పది నెలలు', close: 'మీటింగ్ అయిపోయింది', yes: 'అవును' },
  hi: { start: 'मीटिंग शुरू करो', roll: 'रानी और मैरी को छोड़कर सब हाज़िर हैं', full: 'लक्ष्मी बचत सौ, किस्त हज़ार, ब्याज सत्तर', fix: 'अंजम्मा बचत सौ नहीं नहीं डेढ़ सौ',
    short: 'पद्मा बचत पचास, किस्त पाँच सौ, ब्याज पचास', rest: 'बाकी सबने पूरा दिया', loan: 'वेंकयम्मा को बकरी के लिए दस हज़ार का कर्ज चाहिए, दस महीने', close: 'बैठक खत्म', yes: 'हाँ' },
  en: { start: 'start meeting', roll: 'Everyone is present except Rani and Mary', full: 'Lakshmi savings 100, instalment 1000, interest 70', fix: 'Anjamma savings 100, no no, 150',
    short: 'Padma savings 50, instalment 500, interest 50', rest: 'Everyone else paid in full', loan: 'Give Venkayamma a loan of ten thousand for goats, ten months', close: 'Meeting is over', yes: 'yes' },
};

const script = (w: (typeof WORDS)['te']): PlayStep[] => [
  s(w.start, 2500, 'tourStart'),
  // one sentence marks all 12 members
  s(w.roll, 3800, 'tourRoll'),
  s(w.full, 3800, 'tourDue'),
  // a slip corrected in the same breath
  s(w.fix, 3800, 'tourFix'),
  // savings 50 of 100
  s(w.short, 4200, 'tourShort'),
  s(w.rest, 4200, 'tourFill'),
  // a loan always waits for a yes, and so does the close
  s(w.loan, 3800, 'tourLoan'), s(w.yes, 3200),
  s(w.close, 3500, 'tourClose'), s(w.yes, 2500),
];

export const PLAY_SCRIPTS = { te: script(WORDS.te), hi: script(WORDS.hi), en: script(WORDS.en) };
/** The sample meeting in the app language; the other languages keep the Telugu words. */
export const playScript = (lang: string): PlayStep[] => PLAY_SCRIPTS[lang as keyof typeof PLAY_SCRIPTS] ?? PLAY_SCRIPTS.te;
export const PLAY_SCRIPT = PLAY_SCRIPTS.te;
export const TOUR_STEPS = PLAY_SCRIPT.filter((x) => x.tour).length;
