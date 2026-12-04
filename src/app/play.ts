// The scripted sample meeting for "Play sample meeting" (Home > Settings > Demo tools, or ?play).
// Each line is typed into the same path as speech; wait is the pause after it in ms.
import type { UiKey } from './uiStrings';

// tour: the coach line shown from this step on under ?play&tour, so a judge knows what to watch for
export interface PlayStep { say: string; wait: number; tour?: UiKey }

const SLOW = 1500, FAST = 450;
const s = (say: string, wait = SLOW, tour?: UiKey): PlayStep => ({ say, wait, tour });

// the same meeting in each app language, so a Hindi or English judge sees words in that language;
// Hindi Ramanamma says the digits, since a lone पचास gets the "50 or 25?" question, one more step than the script has
const WORDS = {
  te: { start: 'meeting modalu pettu', here: 'unnanu', away: 'raaledu', yes: 'sare', lakshmi: 'podupu vanda, vaayida veyyi, vaddi debbai', fix: 'vanda kaadu, rendu vandalu',
    padma: 'podupu yabhai, vaayida 500, vaddi 50', rama: 'podupu yabhai', loans: 'appulu', who: 'Venkayamma', ask: 'naaku padi vela appu kavali, mekala kosam', months: 'padi nelalu', give: 'ivvandi', next: 'tarvati' },
  hi: { start: 'मीटिंग शुरू करो', here: 'हाज़िर', away: 'नहीं आई', yes: 'हाँ', lakshmi: 'बचत सौ, किस्त हज़ार, ब्याज सत्तर', fix: 'सौ नहीं, दो सौ',
    padma: 'बचत पचास, किस्त 500, ब्याज 50', rama: 'बचत 50', loans: 'कर्ज', who: 'Venkayamma', ask: 'मुझे दस हज़ार कर्ज चाहिए, बकरियों के लिए', months: 'दस महीने', give: 'दे दो', next: 'अगला' },
  en: { start: 'start meeting', here: 'present', away: 'absent', yes: 'yes', lakshmi: 'savings 100, instalment 1000, interest 70', fix: 'not 100, 200',
    padma: 'savings 50, instalment 500, interest 50', rama: 'savings 50', loans: 'loan', who: 'Venkayamma', ask: 'I need a loan of 10,000 for goats', months: '10 months', give: 'give', next: 'next' },
};

const script = (w: (typeof WORDS)['te']): PlayStep[] => [
  s(w.start, SLOW, 'tourStart'),
  // roll call, 12 members in the order of the sample group: Rani and Mary are absent
  ...[w.here, w.here, w.here].map((x, i) => s(x, SLOW, i ? undefined : 'tourRoll')),
  ...[w.here, w.here, w.here, w.here, w.here, w.away, w.away, w.here, w.here].map((x) => s(x, FAST)),
  // a saved turn moves on to the next member by itself, so no "next" after a save
  // Saraswathi: everything as due
  s(w.yes, SLOW, 'tourDue'), s(w.yes, 2200),
  // Lakshmi: amounts said, then one correction at the read-back
  s(w.lakshmi, 2000), s(w.fix, 2200, 'tourFix'), s(w.yes, 2200),
  // Padma: savings 50 is short, the read-back says how much
  s(w.padma, 3000, 'tourShort'), s(w.yes, 3200),
  // Ramanamma says only savings; the instalment and interest are filled with what is due
  s(w.rama, 2500, 'tourFill'), s(w.yes, 2200),
  // the other six turns, filled fast; the last read-back is longer ("last turn"), so it gets more time
  ...Array.from({ length: 6 }, (_, i) => [s(w.yes, i === 5 ? 2600 : 1500), s(w.yes, 1800)]).flat(),
  // loan to Venkayamma
  s(w.loans, SLOW, 'tourLoan'), s(w.who), s(w.ask, 2000), s(w.months), s(w.give, 1800), s(w.yes, 1500), s(w.next, 2500),
  // close: cash to withdraw, lock, then Records
  s(w.yes, 2500, 'tourClose'),
];

export const PLAY_SCRIPTS = { te: script(WORDS.te), hi: script(WORDS.hi), en: script(WORDS.en) };
/** The sample meeting in the app language; the other languages keep the Telugu words. */
export const playScript = (lang: string): PlayStep[] => PLAY_SCRIPTS[lang as keyof typeof PLAY_SCRIPTS] ?? PLAY_SCRIPTS.te;
export const PLAY_SCRIPT = PLAY_SCRIPTS.te;
export const TOUR_STEPS = PLAY_SCRIPT.filter((x) => x.tour).length;
