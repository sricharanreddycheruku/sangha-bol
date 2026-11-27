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
} as const;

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
