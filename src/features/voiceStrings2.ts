// The heard-words panel under the mic: what the phone took from the last answer, in all ten languages.
import type { Lang } from '../ledger';

type Row = Record<Lang, string>;

const V = {
  heardLbl: { te: 'మీరు చెప్పింది', hi: 'आपने कहा', en: 'You said', bn: 'আপনি বললেন', gu: 'તમે કહ્યું', kn: 'ನೀವು ಹೇಳಿದ್ದು', ml: 'നിങ്ങൾ പറഞ്ഞത്', mr: 'तुम्ही म्हणालात', od: 'ଆପଣ କହିଲେ', ta: 'நீங்கள் சொன்னது' },
  heardNo: { te: 'తప్పైతే "కాదు" అనండి', hi: 'ग़लत हो तो "नहीं" बोलिए', en: 'Wrong? Say "no"', bn: 'ভুল হলে "না" বলুন', gu: 'ખોટું હોય તો "ના" બોલો', kn: 'ತಪ್ಪಾದರೆ "ಇಲ್ಲ" ಎನ್ನಿ', ml: 'തെറ്റാണെങ്കിൽ "ഇല്ല" എന്ന് പറയൂ', mr: 'चूक असेल तर "नाही" म्हणा', od: 'ଭୁଲ ହେଲେ "ନା" କୁହନ୍ତୁ', ta: 'தவறு என்றால் "இல்லை" என்று சொல்லுங்கள்' },
} satisfies Record<string, Row>;

export type Voice2Key = keyof typeof V;
export const vs2 = (k: Voice2Key, l: Lang): string => V[k][l] ?? V[k].en;
