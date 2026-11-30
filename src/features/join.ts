import { LANGS, pickText, type Texts } from '../lang';

/** Two sayings as one, in every language; a language missing from either side uses its English. */
export const joinT = (a: Partial<Record<string, string>> & { en: string }, b?: (Partial<Record<string, string>> & { en: string }) | null): Texts =>
  Object.fromEntries(LANGS.map((l) => [l, b ? pickText(a as Texts, l) + ' ' + pickText(b as Texts, l) : pickText(a as Texts, l)])) as Texts;
