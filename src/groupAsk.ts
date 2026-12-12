// Questions the whole group can ask aloud during a meeting. Answers come from the books, worked out in code.
import { inr } from './i18n';
import { ASK_MORE } from './lang/rollwords';
import { replay, type Entry, type Group, type Lang } from './ledger';
import { loanWalk } from './reports/loans';

import type { Texts } from './lang';
export type GroupAsk = 'unpaid' | 'collected' | 'overdue';

const BASE: Record<GroupAsk, string[]> = {
  unpaid: ['evaru ivvaledu', 'evaru ivvaledhu', 'evaru kattaledu', 'inka evaru', 'ఎవరు ఇవ్వలేదు', 'ఎవరు కట్టలేదు', 'ఇంకా ఎవరు',
    'kisne nahi diya', 'kisne nahin diya', 'kaun baaki hai', 'kaun reh gaya', 'किसने नहीं दिया', 'कौन बाकी है', 'कौन रह गया', 'कौन रह गई',
    'who has not paid', "who hasn't paid", 'who is left', 'who is still left',
    "who didn't pay", 'who did not pay', 'who still owes', 'kis kis ne nahi diya', 'किस किस ने नहीं दिया',
    // "how many paid": answered with who is still to pay, which gives the count and the names
    'how many members paid', 'how many paid', 'how many have paid', 'how many people paid', 'ఎంతమంది కట్టారు', 'ఎంత మంది కట్టారు', 'ఎంతమంది ఇచ్చారు', 'ఎంత మంది ఇచ్చారు',
    'enthamandi kattaru', 'entha mandi kattaru', 'कितनों ने दिया', 'कितने लोगों ने दिया', 'कितने लोगों ने जमा किया', 'kitne logon ne diya', 'kitno ne diya'],
  collected: ['ee nela entha vachindi', 'eeroju entha vachindi', 'entha vachindi', 'motham entha', 'ఈ నెల ఎంత వచ్చింది', 'ఈ రోజు ఎంత వచ్చింది', 'ఎంత వచ్చింది', 'మొత్తం ఎంత',
    'aaj kitna aaya', 'kitna aaya', 'kul kitna', 'kitna jama hua', 'आज कितना आया', 'कितना आया', 'कुल कितना', 'कितना जमा हुआ',
    'how much today', 'how much collected', 'how much came', 'total so far',
    'how much did we collect', 'collected so far', 'total collected', 'kitna collection', 'collection hua', 'entha collect',
    'ఎంత వసూలు అయింది', 'ఎంత వసూలైంది', 'వసూలు ఎంత', 'ఎంత వసూలు', 'entha vasulu', 'vasulu entha', 'कितना वसूल हुआ', 'how much have we collected', 'how much money came'],
  overdue: ['vaayida baaki', 'evari vaayida baaki', 'baaki unnavaru', 'ఎవరి వాయిదా బాకీ', 'వాయిదా బాకీ', 'బాకీ ఉన్నవారు',
    'kist baaki', 'kiski kist baaki', 'किसकी किस्त बाकी', 'किस्त बाकी', 'who is overdue', 'overdue', 'missed instalment'],
};

const WORDS: Record<GroupAsk, string[]> = { unpaid: [...BASE.unpaid, ...ASK_MORE.unpaid], collected: [...BASE.collected, ...ASK_MORE.collected], overdue: [...BASE.overdue, ...ASK_MORE.overdue] };

const clean = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/[.,?!।|"“”]/g, ' ').replace(/\s+/g, ' ').trim();

/** Which group question the sentence asks, if any. Overdue words are checked first: "vaayida baaki" is not "who is left today". */
export function groupAsk(text: string): GroupAsk | null {
  const t = ' ' + clean(text) + ' ';
  for (const k of ['overdue', 'unpaid', 'collected'] as GroupAsk[]) if (WORDS[k].some((w) => t.includes(' ' + clean(w) + ' '))) return k;
  return null;
}

/** Members marked present who have no saved turn yet in this meeting. */
export function unpaidNames(g: Group, log: Entry[], meetingId: string): string[] {
  const M = replay(g, log).meetings.find((m) => m.id === meetingId);
  if (!M) return [];
  return g.members.filter((m) => M.attendance[m.id] === 'present' && !M.turns[m.id]).map((m) => m.name);
}

/** Members whose instalment was due and not paid in a closed meeting, with how many times. */
export function overdueList(g: Group, log: Entry[]): { name: string; missed: number; balance: number }[] {
  return loanWalk(g, log).rows.filter((r) => r.missed > 0 && r.balance > 0)
    .sort((a, b) => b.missed - a.missed || a.name.localeCompare(b.name))
    .map((r) => ({ name: r.name, missed: r.missed, balance: r.balance }));
}

/** Whole days since the last closed meeting; null when no meeting was closed yet. */
export function daysSinceClose(g: Group, log: Entry[], today = new Date()): number | null {
  const closed = replay(g, log).meetings.filter((m) => m.locked).map((m) => Date.parse(m.date)).filter(Number.isFinite);
  if (!closed.length) return null;
  const day = (t: number) => Math.floor(t / 86400000);
  return Math.max(0, day(today.getTime()) - day(Math.max(...closed)));
}

const list = (names: string[]) => names.join(', ');

export const groupSay = {
  unpaid: (names: string[]): Texts => names.length
    ? { te: `ఇంకా ఇవ్వనివారు ${names.length}: ${list(names)}`, hi: `अभी बाकी ${names.length}: ${list(names)}`, en: `Still to pay, ${names.length}: ${list(names)}`,
      bn: `এখনও বাকি ${names.length}: ${list(names)}`, mr: `अजून बाकी ${names.length}: ${list(names)}`, ta: `இன்னும் கட்டாதவர்கள் ${names.length}: ${list(names)}`,
      kn: `ಇನ್ನೂ ಕಟ್ಟದವರು ${names.length}: ${list(names)}`, od: `ଏବେ ବି ବାକି ${names.length}: ${list(names)}`, ml: `ഇനിയും അടയ്ക്കാനുള്ളവർ ${names.length}: ${list(names)}`, gu: `હજી બાકી ${names.length}: ${list(names)}` }
    : { te: 'వచ్చిన అందరూ ఇచ్చారు', hi: 'आए हुए सबने दे दिया', en: 'Everyone present has paid',
      bn: 'উপস্থিত সবাই দিয়েছেন', mr: 'आलेल्या सगळ्यांनी दिले', ta: 'வந்த அனைவரும் கட்டிவிட்டனர்', kn: 'ಬಂದವರೆಲ್ಲರೂ ಕಟ್ಟಿದ್ದಾರೆ',
      od: 'ଆସିଥିବା ସମସ୍ତେ ଦେଇଛନ୍ତି', ml: 'വന്ന എല്ലാവരും അടച്ചു', gu: 'આવેલા બધાએ આપી દીધું' },
  collected: (t: { savings: number; principal: number; interest: number; fines: number }): Texts => {
    const all = inr(t.savings + t.principal + t.interest + t.fines);
    return {
      te: `ఈ రోజు పొదుపు ${inr(t.savings)}, వాయిదా ${inr(t.principal)}, వడ్డీ ${inr(t.interest)}, జరిమానా ${inr(t.fines)}. మొత్తం ${all}`,
      hi: `आज बचत ${inr(t.savings)}, किस्त ${inr(t.principal)}, ब्याज ${inr(t.interest)}, जुर्माना ${inr(t.fines)}। कुल ${all}`,
      en: `Today savings ${inr(t.savings)}, instalments ${inr(t.principal)}, interest ${inr(t.interest)}, fines ${inr(t.fines)}. Total ${all}`,
      bn: `আজ সঞ্চয় ${inr(t.savings)}, কিস্তি ${inr(t.principal)}, সুদ ${inr(t.interest)}, জরিমানা ${inr(t.fines)}। মোট ${all}`,
      mr: `आज बचत ${inr(t.savings)}, हप्ता ${inr(t.principal)}, व्याज ${inr(t.interest)}, दंड ${inr(t.fines)}. एकूण ${all}`,
      ta: `இன்று சேமிப்பு ${inr(t.savings)}, தவணை ${inr(t.principal)}, வட்டி ${inr(t.interest)}, அபராதம் ${inr(t.fines)}. மொத்தம் ${all}`,
      kn: `ಇಂದು ಉಳಿತಾಯ ${inr(t.savings)}, ಕಂತು ${inr(t.principal)}, ಬಡ್ಡಿ ${inr(t.interest)}, ದಂಡ ${inr(t.fines)}. ಒಟ್ಟು ${all}`,
      od: `ଆଜି ସଞ୍ଚୟ ${inr(t.savings)}, କିସ୍ତି ${inr(t.principal)}, ସୁଧ ${inr(t.interest)}, ଜରିମାନା ${inr(t.fines)}। ମୋଟ ${all}`,
      ml: `ഇന്ന് സമ്പാദ്യം ${inr(t.savings)}, തവണ ${inr(t.principal)}, പലിശ ${inr(t.interest)}, പിഴ ${inr(t.fines)}. ആകെ ${all}`,
      gu: `આજે બચત ${inr(t.savings)}, હપ્તો ${inr(t.principal)}, વ્યાજ ${inr(t.interest)}, દંડ ${inr(t.fines)}. કુલ ${all}`,
    };
  },
  overdue: (rows: { name: string; missed: number }[]): Texts => rows.length
    ? {
      te: 'వాయిదా బాకీ: ' + rows.map((r) => `${r.name} ${r.missed} ${r.missed === 1 ? 'నెల' : 'నెలలు'}`).join(', '),
      hi: 'किस्त बाकी: ' + rows.map((r) => `${r.name} ${r.missed} ${r.missed === 1 ? 'महीना' : 'महीने'}`).join(', '),
      en: 'Instalments overdue: ' + rows.map((r) => `${r.name} ${r.missed} ${r.missed === 1 ? 'month' : 'months'}`).join(', '),
      bn: 'কিস্তি বাকি: ' + rows.map((r) => `${r.name} ${r.missed} মাস`).join(', '),
      mr: 'हप्ता थकीत: ' + rows.map((r) => `${r.name} ${r.missed} ${r.missed === 1 ? 'महिना' : 'महिने'}`).join(', '),
      ta: 'தவணை நிலுவை: ' + rows.map((r) => `${r.name} ${r.missed} மாதம்`).join(', '),
      kn: 'ಕಂತು ಬಾಕಿ: ' + rows.map((r) => `${r.name} ${r.missed} ತಿಂಗಳು`).join(', '),
      od: 'କିସ୍ତି ବାକି: ' + rows.map((r) => `${r.name} ${r.missed} ମାସ`).join(', '),
      ml: 'തവണ കുടിശ്ശിക: ' + rows.map((r) => `${r.name} ${r.missed} മാസം`).join(', '),
      gu: 'હપ્તો બાકી: ' + rows.map((r) => `${r.name} ${r.missed} ${r.missed === 1 ? 'મહિનો' : 'મહિના'}`).join(', '),
    }
    : { te: 'ఎవరి వాయిదా బాకీ లేదు', hi: 'किसी की किस्त बाकी नहीं', en: 'No instalment is overdue',
      bn: 'কারও কিস্তি বাকি নেই', mr: 'कोणाचाही हप्ता थकीत नाही', ta: 'யாருடைய தவணையும் நிலுவையில் இல்லை', kn: 'ಯಾರದೂ ಕಂತು ಬಾಕಿ ಇಲ್ಲ',
      od: 'କାହାର କିସ୍ତି ବାକି ନାହିଁ', ml: 'ആരുടെയും തവണ കുടിശ്ശികയില്ല', gu: 'કોઈનો હપ્તો બાકી નથી' },
  booksAge: (days: number | null): Texts => days === null
    ? { te: 'ఇంకా ఏ మీటింగ్ ముగించలేదు', hi: 'अभी कोई मीटिंग बंद नहीं हुई', en: 'No meeting closed yet',
      bn: 'এখনও কোনো মিটিং বন্ধ হয়নি', mr: 'अजून एकही बैठक बंद झाली नाही', ta: 'இன்னும் எந்தக் கூட்டமும் முடிக்கப்படவில்லை',
      kn: 'ಇನ್ನೂ ಯಾವುದೇ ಸಭೆ ಮುಗಿದಿಲ್ಲ', od: 'ଏଯାଏଁ କୌଣସି ବୈଠକ ବନ୍ଦ ହୋଇନାହିଁ', ml: 'ഇതുവരെ ഒരു യോഗവും അവസാനിപ്പിച്ചിട്ടില്ല', gu: 'હજી કોઈ બેઠક બંધ થઈ નથી' }
    : days === 0
      ? { te: 'పుస్తకాలు ఈ రోజు ముగించారు', hi: 'हिसाब आज बंद हुआ', en: 'Books closed today',
        bn: 'হিসাব আজ বন্ধ হয়েছে', mr: 'हिशोब आज बंद झाला', ta: 'கணக்குகள் இன்று முடிக்கப்பட்டன',
        kn: 'ಲೆಕ್ಕ ಇಂದು ಮುಗಿಸಲಾಗಿದೆ', od: 'ହିସାବ ଆଜି ବନ୍ଦ ହେଲା', ml: 'കണക്ക് ഇന്ന് അവസാനിപ്പിച്ചു', gu: 'હિસાબ આજે બંધ થયો' }
      : { te: `పుస్తకాలు ${days} రోజుల క్రితం ముగించారు`, hi: `हिसाब ${days} दिन पहले बंद हुआ`, en: `Books closed ${days} days ago`,
        bn: `হিসাব ${days} দিন আগে বন্ধ হয়েছে`, mr: `हिशोब ${days} दिवसांपूर्वी बंद झाला`, ta: `கணக்குகள் ${days} நாட்களுக்கு முன் முடிக்கப்பட்டன`,
        kn: `ಲೆಕ್ಕ ${days} ದಿನಗಳ ಹಿಂದೆ ಮುಗಿಸಲಾಗಿದೆ`, od: `ହିସାବ ${days} ଦିନ ଆଗରୁ ବନ୍ଦ ହେଲା`, ml: `കണക്ക് ${days} ദിവസം മുമ്പ് അവസാനിപ്പിച്ചു`, gu: `હિસાબ ${days} દિવસ પહેલાં બંધ થયો` },
};

/** Books count as behind when the last close is more than 45 days old (one missed monthly meeting). */
export const booksBehind = (days: number | null) => days !== null && days > 45;

/** The spoken answer to a group question, from the open meeting or else the last one held. */
export function groupAnswer(k: GroupAsk, g: Group, log: Entry[], meetingId?: string): Texts {
  if (k === 'overdue') return groupSay.overdue(overdueList(g, log));
  const ms = replay(g, log).meetings;
  const M = ms.find((m) => m.id === meetingId) ?? ms[ms.length - 1];
  if (!M) return groupSay.booksAge(null);
  return k === 'unpaid' ? groupSay.unpaid(unpaidNames(g, log, M.id)) : groupSay.collected(M.totals);
}
