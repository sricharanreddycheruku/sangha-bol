// Group rules for a new loan, worked out in code and said aloud before the vote.
import { inr } from './i18n';
import { parseNumber } from './parser';
import type { Lang } from './ledger';

import type { Texts } from './lang';
export type LoanWarn = 'overSavings' | 'openLoan' | 'cashShort';

/**
 * Members who must be present before a loan can be approved. Each group sets its own rule; unset is two thirds
 * (14 members: 10). pct is the group's percent, e.g. 50 for half, 75 for three quarters.
 */
export const quorumNeeded = (members: number, pct?: number) =>
  pct === undefined ? Math.ceil((members * 2) / 3) : Math.max(1, Math.ceil((members * pct) / 100 - 1e-9));
export const hasQuorum = (present: number, members: number, pct?: number) => members > 0 && present >= quorumNeeded(members, pct);

/** Quorum choices offered in setup: undefined is the two-thirds default. */
export const QUORUM_CHOICES: (number | undefined)[] = [50, 60, undefined, 75, 100];

/** A loan to a leader needs this many other members, not leaders, to say yes by name. */
export const APPROVERS = 2;
export const isLeader = (leaders: string[] | undefined, id: string | null) => !!id && !!leaders?.includes(id);
export const canApprove = (leaders: string[] | undefined, borrower: string, id: string) => id !== borrower && !leaders?.includes(id);

/** Times her own savings a loan may reach before the group is warned. */
export const SAVINGS_TIMES = 4;

/**
 * Warnings for a loan request. cash: what the group holds today from this meeting's collection
 * minus loans already given today; above it, money has to come out of the bank.
 */
export function loanWarnings(o: { amount: number; savings: number; owed: number; cash: number }): LoanWarn[] {
  const w: LoanWarn[] = [];
  if (o.amount > SAVINGS_TIMES * Math.max(0, o.savings)) w.push('overSavings');
  if (o.owed > 0) w.push('openLoan');
  if (o.amount > Math.max(0, o.cash)) w.push('cashShort');
  return w;
}

export const loanSay = {
  warn: (w: LoanWarn[], o: { amount: number; savings: number; owed: number; cash: number }): Texts => {
    const te: string[] = [], hi: string[] = [], en: string[] = [];
    if (w.includes('overSavings')) {
      te.push(`${inr(o.amount)} అప్పు, ఆమె పొదుపు ${inr(o.savings)} కి నాలుగు రెట్లు కంటే ఎక్కువ.`);
      hi.push(`${inr(o.amount)} का कर्ज़, उनकी बचत ${inr(o.savings)} के चार गुना से ज़्यादा है।`);
      en.push(`A loan of ${inr(o.amount)} is more than 4 times her savings of ${inr(o.savings)}.`);
    }
    if (w.includes('openLoan')) {
      te.push(`ఆమెకు ఇంకా ${inr(o.owed)} అప్పు ఉంది.`);
      hi.push(`उनका ${inr(o.owed)} कर्ज़ अभी बाकी है।`);
      en.push(`She still owes ${inr(o.owed)} on a loan.`);
    }
    if (w.includes('cashShort')) {
      te.push(`ఈ రోజు చేతిలో ${inr(Math.max(0, o.cash))} మాత్రమే, మిగతాది బ్యాంకు నుంచి తీయాలి.`);
      hi.push(`आज हाथ में सिर्फ़ ${inr(Math.max(0, o.cash))} है, बाकी बैंक से निकालना होगा।`);
      en.push(`Only ${inr(Math.max(0, o.cash))} is in hand today; the rest must come from the bank.`);
    }
    return { te: te.join(' '), hi: hi.join(' '), en: en.join(' ') };
  },
  noQuorum: (present: number, members: number, pct?: number): Texts => {
    const need = quorumNeeded(members, pct);
    return {
      te: `${members} మందిలో ${present} మందే ఉన్నారు. అప్పు ఇవ్వాలంటే కనీసం ${need} మంది ఉండాలి.`,
      hi: `${members} में से सिर्फ़ ${present} हाज़िर हैं। कर्ज़ देने के लिए कम से कम ${need} चाहिए।`,
      en: `Only ${present} of ${members} are present. A loan needs at least ${need} present.`,
    };
  },
};

/** How long the group is invited to object before a loan is given, in ms. */
export const OBJECT_MS = 10000;
const OBJECT_WORDS = ['objection', 'object', 'abhyantaram', 'abhyantharam', 'అభ్యంతరం', 'aapatti', 'apatti', 'आपत्ति', 'etraaz', 'aitraaz', 'एतराज', 'एतराज़'];
/** A member speaks against the loan: "abhyantaram", "aapatti", "objection". */
export const saysObject = (text: string) => text.toLowerCase().split(/[\s,.!?।]+/).some((w) => OBJECT_WORDS.includes(w));

// "ఎనిమిది మంది అవును", "8 people yes", "आठ लोग हाँ": a count of yes votes, never a loan amount
const VOTE_WORD = /(?:^|\s)(?:మంది|mandi|people|members|hands|votes?|ఓట్లు|ఓటు|వోట్లు|otlu|log|लोग|सदस्य|वोट|हाथ)(?=\s|$)/;
const MONEY_WORD = /(?:రూపాయ|rupa|rupee|(?<!\w)rs\b|₹|వేలు|వేల|velu|vela|thousand|hazaar|हज़ार|हजार|रुपय|రుణం|అప్పు|appu|loan|कर्ज|लोन)/;
export function voteCount(text: string): number | null {
  const s = text.toLowerCase().replace(/[.,!?।]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!VOTE_WORD.test(s) || MONEY_WORD.test(s)) return null;
  const n = parseNumber(s.replace(new RegExp(VOTE_WORD.source, 'g'), ' '));
  return n !== null && Number.isInteger(n) && n >= 0 && n <= 100 ? n : null;
}
