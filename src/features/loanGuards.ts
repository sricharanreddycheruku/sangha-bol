// E21 other-loans question and monthly load warning, E22 bank-loan due reminder.
// Answers are self-declared by the member; the app only does the sums and says nothing about any scheme.
import { hasCmd, parseNumber } from '../parser';
import { fs, type Texts } from './strings';

/** Total monthly repayment above this share of her savings is called heavy. A prompt for the group, not a rule. */
export const HEAVY_SHARE = 0.25;

export const otherLoansQuestion = (name: string): Texts => fs.otherAsk(name);

export interface OtherLoans { has: boolean; monthly: number }

/** "no" -> none; a number -> that much a month elsewhere; anything else -> null so the screen asks again. */
export function parseOtherLoans(heard: string): OtherLoans | null {
  const amount = parseNumber(heard);
  if (amount !== null && amount > 0) return { has: true, monthly: amount };
  if (hasCmd(heard, 'no') || /\b(none|ledu|nahi|nahin)\b|లేదు|नहीं|नही/i.test(heard)) return { has: false, monthly: 0 };
  return null;
}

export interface Load { monthly: number; savings: number; heavy: boolean }

/** Her instalments already running, the new one and what she pays elsewhere, against her savings. */
export function monthlyLoad(o: { otherMonthly: number; groupInstalment: number; newInstalment: number; savings: number }): Load {
  const monthly = Math.max(0, o.otherMonthly) + Math.max(0, o.groupInstalment) + Math.max(0, o.newInstalment);
  const savings = Math.max(0, o.savings);
  return { monthly, savings, heavy: monthly > 0 && monthly > savings * HEAVY_SHARE };
}

export const loadWarning = (l: Load): Texts | null => (l.heavy ? fs.heavy(l) : null);

const DAY = 86400000;
const dayOf = (t: number) => Math.floor(t / DAY);

/** The group's bank instalment as a reminder for close: days left, or the date passed. Null when no valid date is set. */
export function bankReminder(due: { date: string; amount: number } | null, today = new Date()): { overdue: boolean; days: number; text: Texts } | null {
  if (!due) return null;
  const t = Date.parse(due.date);
  if (!Number.isFinite(t) || !(due.amount > 0)) return null;
  const days = dayOf(t) - dayOf(today.getTime());
  return days < 0
    ? { overdue: true, days: -days, text: fs.bankOver(due) }
    : { overdue: false, days, text: fs.bankDue({ ...due, days }) };
}
