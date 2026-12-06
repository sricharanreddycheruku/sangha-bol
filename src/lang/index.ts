import type { Lang } from '../ledger';
import type { LangPack } from './types';
import bn from './bn';
import mr from './mr';
import ta from './ta';
import kn from './kn';
import od from './od';
import ml from './ml';
import gu from './gu';

export type CoreLang = 'te' | 'hi' | 'en';
export type ExtraLang = Exclude<Lang, CoreLang>;

/** Languages in the picker: Telugu first (the first users), then Hindi, English, then by size of the SHG network. */
export const LANGS: Lang[] = ['te', 'hi', 'en', 'bn', 'mr', 'ta', 'kn', 'od', 'ml', 'gu'];

export const LANG_NAMES: Record<Lang, string> = {
  te: 'తెలుగు', hi: 'हिंदी', en: 'English', bn: 'বাংলা', mr: 'मराठी', ta: 'தமிழ்', kn: 'ಕನ್ನಡ', od: 'ଓଡ଼ିଆ', ml: 'മലയാളം', gu: 'ગુજરાતી',
};

/** BCP-47 locale: Sarvam saaras (speech to text) and bulbul (text to speech) take these codes, and so does the browser. */
export const LOCALE: Record<Lang, string> = {
  te: 'te-IN', hi: 'hi-IN', en: 'en-IN', bn: 'bn-IN', mr: 'mr-IN', ta: 'ta-IN', kn: 'kn-IN', od: 'od-IN', ml: 'ml-IN', gu: 'gu-IN',
};

/** The two-letter language tag a browser voice reports: Odia is 'or' there, 'od' in Sarvam's codes. */
export const isoOf = (l: Lang): string => (l === 'od' ? 'or' : l);

/** A text in each language the app has. Telugu, Hindi and English are always written; the others may be missing and then read as English. */
export type Texts = Record<CoreLang, string> & Partial<Record<ExtraLang, string>>;
export const pickText = (t: Texts, l: Lang): string => t[l] ?? t.en;

export const PACKS: Record<ExtraLang, LangPack> = { bn, mr, ta, kn, od, ml, gu };

export const isExtra = (l: Lang): l is ExtraLang => l !== 'te' && l !== 'hi' && l !== 'en';
export const packOf = (l: Lang): LangPack | null => (isExtra(l) ? PACKS[l] ?? null : null);

/** Fill a Telugu, Hindi and English text for the languages that have no text of their own: they get the English one. */
export const allLangs = (t: Record<CoreLang, string>): Record<Lang, string> => {
  const out = {} as Record<Lang, string>;
  for (const l of LANGS) out[l] = (t as Record<string, string>)[l] ?? t.en;
  return out;
};

/** A full text table: the written Telugu, Hindi and English, plus each other language's text read from its pack. */
export const withPacks = (core: Record<CoreLang, string>, f: (p: LangPack) => string): Record<Lang, string> => {
  const out = { ...core } as Record<Lang, string>;
  for (const l of LANGS) if (isExtra(l)) out[l] = PACKS[l] ? f(PACKS[l]) : core.en;
  return out;
};

/** The browser's own language when the app speaks it, else null and the first visit asks by ear. */
export function browserLang(langs: readonly string[]): Lang | null {
  const l = (langs[0] ?? '').toLowerCase().slice(0, 2);
  return l === 'en' || l === 'hi' ? l : null;
}
