// "My balance" in front of the group: ask first, then say only her savings and the loan left.
import { hasCmd } from '../parser';
import { inr } from '../i18n';
import type { Texts } from '../lang';
import { balanceOf } from './summary';
import { more, moreAll } from './moreStrings';
import { LANGS } from '../lang';
import type { Entry, Group } from '../ledger';

export const privacyAsk = (): Texts => moreAll('privAsk');
export const privacyDeclined = (): Texts => moreAll('privNo');

/** Her answer to the privacy question: yes reads it out, a no keeps it quiet, anything else is not an answer. */
export function privacyAnswer(text: string): 'yes' | 'no' | null {
  if (hasCmd(text, 'no')) return 'no';
  return hasCmd(text, 'yes') ? 'yes' : null;
}

/** Savings and loan left for one member, from the books; nothing about dues or other members. */
export function privateBalanceText(g: Group, log: Entry[], memberId: string): Texts | null {
  const b = balanceOf(g, log, memberId);
  if (!b) return null;
  const s = '₹' + inr(b.savings), l = '₹' + inr(b.loanLeft);
  return Object.fromEntries(LANGS.map((lang) => [lang, more('privSav', lang, { name: b.name, s }) + ' ' + (b.loanLeft > 0 ? more('privLoan', lang, { l }) : more('privNoLoan', lang))])) as Texts;
}
