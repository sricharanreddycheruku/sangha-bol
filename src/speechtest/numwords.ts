import type { Lang } from '../ledger';

// Amounts as spoken words, so a Telugu or Hindi voice reads "250" the way a person says it.

const TE_UNITS = ['సున్నా', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది', 'పది',
  'పదకొండు', 'పన్నెండు', 'పదమూడు', 'పద్నాలుగు', 'పదిహేను', 'పదహారు', 'పదిహేడు', 'పద్దెనిమిది', 'పంతొమ్మిది'];
const TE_TENS = ['', '', 'ఇరవై', 'ముప్పై', 'నలభై', 'యాభై', 'అరవై', 'డెబ్బై', 'ఎనభై', 'తొంభై'];

export const HI_BELOW_100 = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस',
  'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पंचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे'];

function teBelow100(n: number): string {
  if (n < 20) return TE_UNITS[n];
  const u = n % 10;
  return u ? `${TE_TENS[Math.floor(n / 10)]} ${TE_UNITS[u]}` : TE_TENS[n / 10];
}

/** 1 to 999 in Telugu; "250" is "రెండు వందల యాభై", "150" is "నూట యాభై". */
function teBelow1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  if (!h) return teBelow100(r);
  if (h === 1) return r ? `నూట ${teBelow100(r)}` : 'వంద';
  return r ? `${TE_UNITS[h]} వందల ${teBelow100(r)}` : `${TE_UNITS[h]} వందలు`;
}

function te(n: number): string {
  if (n === 0) return TE_UNITS[0];
  const parts: string[] = [];
  const lakh = Math.floor(n / 100000), thou = Math.floor((n % 100000) / 1000), rest = n % 1000;
  if (lakh) parts.push(lakh === 1 ? 'లక్ష' : `${teBelow100(lakh)} లక్షలు`);
  if (thou) parts.push(thou === 1 ? 'వెయ్యి' : `${teBelow100(thou)} వేలు`);
  if (rest) parts.push(teBelow1000(rest));
  // "రెండు వేలు ఐదు వందలు" reads as "రెండు వేల ఐదు వందలు" when something follows
  return parts.map((p, i) => (i < parts.length - 1 ? p.replace(/వేలు$/, 'వేల').replace(/లక్షలు$/, 'లక్షల') : p)).join(' ');
}

function hi(n: number): string {
  if (n === 0) return HI_BELOW_100[0];
  const parts: string[] = [];
  const lakh = Math.floor(n / 100000), thou = Math.floor((n % 100000) / 1000), h = Math.floor((n % 1000) / 100), r = n % 100;
  if (lakh) parts.push(`${HI_BELOW_100[lakh]} लाख`);
  if (thou) parts.push(`${HI_BELOW_100[thou]} हज़ार`);
  if (h) parts.push(`${HI_BELOW_100[h]} सौ`);
  if (r) parts.push(HI_BELOW_100[r]);
  return parts.join(' ');
}

/** A whole amount as words in Telugu or Hindi; other languages and anything over 99 lakh stay as digits, which each voice reads in its own language. */
export function amountWords(n: number, lang: Lang): string {
  if (!Number.isInteger(n) || n < 0 || n >= 10_000_000 || (lang !== 'te' && lang !== 'hi')) return String(n);
  return lang === 'te' ? te(n) : hi(n);
}

/** Replace every number in a sentence with its words ("1,250" -> words); English text is returned as it is. */
export function spoken(text: string, lang: Lang): string {
  if (lang !== 'te' && lang !== 'hi') return text;
  // "₹960" is said "960 rupees" in words, so the voice never reads the sign in another language
  const rupees = lang === 'te' ? ' రూపాయలు' : ' रुपये';
  return text
    .replace(/₹\s?(\d+(?:,\d+)*)/g, (_, m: string) => amountWords(Number(m.replace(/,/g, '')), lang) + rupees)
    .replace(/\d+(?:,\d+)*/g, (m) => amountWords(Number(m.replace(/,/g, '')), lang));
}
