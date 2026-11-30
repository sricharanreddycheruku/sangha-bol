// Questions the whole group can ask aloud during a meeting. Answers come from the books, worked out in code.
import { inr } from './i18n';
import { replay, type Entry, type Group, type Lang } from './ledger';
import { loanWalk } from './reports/loans';

type Texts = Record<Lang, string>;
export type GroupAsk = 'unpaid' | 'collected' | 'overdue';

const WORDS: Record<GroupAsk, string[]> = {
  unpaid: ['evaru ivvaledu', 'evaru ivvaledhu', 'evaru kattaledu', 'inka evaru', 'ఎవరు ఇవ్వలేదు', 'ఎవరు కట్టలేదు', 'ఇంకా ఎవరు',
    'kisne nahi diya', 'kisne nahin diya', 'kaun baaki hai', 'kaun reh gaya', 'किसने नहीं दिया', 'कौन बाकी है', 'कौन रह गया', 'कौन रह गई',
    'who has not paid', "who hasn't paid", 'who is left', 'who is still left'],
  collected: ['ee nela entha vachindi', 'eeroju entha vachindi', 'entha vachindi', 'motham entha', 'ఈ నెల ఎంత వచ్చింది', 'ఈ రోజు ఎంత వచ్చింది', 'ఎంత వచ్చింది', 'మొత్తం ఎంత',
    'aaj kitna aaya', 'kitna aaya', 'kul kitna', 'kitna jama hua', 'आज कितना आया', 'कितना आया', 'कुल कितना', 'कितना जमा हुआ',
    'how much today', 'how much collected', 'how much came', 'total so far'],
  overdue: ['vaayida baaki', 'evari vaayida baaki', 'baaki unnavaru', 'ఎవరి వాయిదా బాకీ', 'వాయిదా బాకీ', 'బాకీ ఉన్నవారు',
    'kist baaki', 'kiski kist baaki', 'किसकी किस्त बाकी', 'किस्त बाकी', 'who is overdue', 'overdue', 'missed instalment'],
};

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
    ? { te: `ఇంకా ఇవ్వనివారు ${names.length}: ${list(names)}`, hi: `अभी बाकी ${names.length}: ${list(names)}`, en: `Still to pay, ${names.length}: ${list(names)}` }
    : { te: 'వచ్చిన అందరూ ఇచ్చారు', hi: 'आए हुए सबने दे दिया', en: 'Everyone present has paid' },
  collected: (t: { savings: number; principal: number; interest: number; fines: number }): Texts => {
    const all = inr(t.savings + t.principal + t.interest + t.fines);
    return {
      te: `ఈ రోజు పొదుపు ${inr(t.savings)}, వాయిదా ${inr(t.principal)}, వడ్డీ ${inr(t.interest)}, జరిమానా ${inr(t.fines)}. మొత్తం ${all}`,
      hi: `आज बचत ${inr(t.savings)}, किस्त ${inr(t.principal)}, ब्याज ${inr(t.interest)}, जुर्माना ${inr(t.fines)}। कुल ${all}`,
      en: `Today savings ${inr(t.savings)}, instalments ${inr(t.principal)}, interest ${inr(t.interest)}, fines ${inr(t.fines)}. Total ${all}`,
    };
  },
  overdue: (rows: { name: string; missed: number }[]): Texts => rows.length
    ? {
      te: 'వాయిదా బాకీ: ' + rows.map((r) => `${r.name} ${r.missed} ${r.missed === 1 ? 'నెల' : 'నెలలు'}`).join(', '),
      hi: 'किस्त बाकी: ' + rows.map((r) => `${r.name} ${r.missed} ${r.missed === 1 ? 'महीना' : 'महीने'}`).join(', '),
      en: 'Instalments overdue: ' + rows.map((r) => `${r.name} ${r.missed} ${r.missed === 1 ? 'month' : 'months'}`).join(', '),
    }
    : { te: 'ఎవరి వాయిదా బాకీ లేదు', hi: 'किसी की किस्त बाकी नहीं', en: 'No instalment is overdue' },
  booksAge: (days: number | null): Texts => days === null
    ? { te: 'ఇంకా ఏ మీటింగ్ ముగించలేదు', hi: 'अभी कोई मीटिंग बंद नहीं हुई', en: 'No meeting closed yet' }
    : days === 0
      ? { te: 'పుస్తకాలు ఈ రోజు ముగించారు', hi: 'हिसाब आज बंद हुआ', en: 'Books closed today' }
      : { te: `పుస్తకాలు ${days} రోజుల క్రితం ముగించారు`, hi: `हिसाब ${days} दिन पहले बंद हुआ`, en: `Books closed ${days} days ago` },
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
