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

const X = {
  te: { all: 'అందరూ ఉన్నారు', except: (n: string) => `అందరూ వచ్చారు ${n} తప్ప`, repeat: 'మళ్ళీ చెప్పండి', no: 'కాదు', balance: 'నా బ్యాలెన్స్ ఎంత', pause: 'ఆగు',
    fine: 'జరిమానా', ask2: 'ఐదు వేలు మేకల కోసం ఆరు నెలలు', ask3: 'రెండు వేలు చదువు కోసం', six: 'ఆరు నెలలు', refuse: 'ఇవ్వొద్దు', later: 'వచ్చే నెల', done: 'అప్పులు అయిపోయాయి, తర్వాత' },
  hi: { all: 'सब हाज़िर हैं', except: (n: string) => `${n} को छोड़कर सब हाज़िर`, repeat: 'फिर से बोलो', no: 'नहीं', balance: 'मेरा बैलेंस कितना है', pause: 'रुको',
    fine: 'जुर्माना', ask2: 'पाँच हज़ार बकरी के लिए छह महीने', ask3: 'दो हज़ार रुपये पढ़ाई के लिए', six: 'छह महीने', refuse: 'मत दो', later: 'अगले महीने', done: 'कर्ज़ हो गए, अगला' },
  en: { all: 'all present', except: (n: string) => `all present except ${n}`, repeat: 'repeat', no: 'no', balance: 'my balance', pause: 'pause',
    fine: 'fine', ask2: 'five thousand for goats six months', ask3: 'two thousand for education', six: 'six months', refuse: "don't give", later: 'next month', done: 'next' },
} as const;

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
