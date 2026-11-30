import { hasCmd, isLoanRequest, parseLoanSentence, tokenize } from './parser';

/**
 * A loan asked for a named member outside the loan step: "Padma ki appu", "Padma ku appu kavali",
 * "पद्मा को कर्ज चाहिए". Returns her name, or null when the sentence is not such a request.
 * current: the member whose turn is open; her own "appu 500" is a repayment, so for her only a clear
 * request ("kavali", purpose or months) or a loan word with no amount counts.
 */
export function loanFor(text: string, names: string[], current?: string): string | null {
  const toks = tokenize(text);
  if (!toks.some((k) => k.t === 'field' && k.f === 'loan')) return null;
  // savings, instalment or interest words mean a payment, and "appu vaddu" refuses one
  if (toks.some((k) => k.t === 'field' && k.f !== 'loan') || hasCmd(text, 'refuse')) return null;
  const name = parseLoanSentence(text, names).name;
  if (!name) return null;
  if (name !== current) return name;
  return isLoanRequest(text) || !toks.some((k) => k.t === 'num') ? name : null;
}
