import { hint, type HintKey } from '../i18n';
import { LANGS, type Texts } from '../lang';
import type { Lang } from '../ledger';
import type { Screen } from './ctx';
import { ui } from './uiStrings';

// "emi cheppali" / "madad" / "help": what can be said on this screen, out loud. Only the example phrases
// already shown in the app are used, so each one is known to work in its own step (tests/help.test.ts).
const SAY: Partial<Record<Screen, HintKey[]>> = {
  home: ['start', 'balance'],
  rollcall: ['roll', 'next'],
  turn: ['turn', 'yes', 'next'],
  loan: ['loanAsk', 'months', 'give'],
  close: ['yes', 'close'],
  records: ['passbook', 'sendFile'],
};

/** The word that slows the voice down, said last so she learns it too. */
const SLOWER: Partial<Record<Lang, string>> = { te: 'నెమ్మదిగా', hi: 'धीरे बोलो', en: 'slower' };

export const helpKeys = (screen: Screen): HintKey[] => SAY[screen] ?? SAY.home!;

export function helpPhrases(screen: Screen, lang: Lang): string[] {
  return [...helpKeys(screen).map((k) => hint(k, lang).replace(' / ', ', ')), SLOWER[lang] ?? SLOWER.en!];
}

export const helpSay = (screen: Screen): Texts =>
  Object.fromEntries(LANGS.map((l) => [l, ui('helpIntro', l) + ': ' + helpPhrases(screen, l).map((x) => `"${x}"`).join(', ')])) as Texts;
