import type { Lang } from '../ledger';

const W = {
  end: { te: 'సమావేశం ముగించు', hi: 'बैठक खत्म करें', en: 'End meeting' },
  ask: { te: 'సమావేశం ముగించాలా?', hi: 'बैठक बंद करें?', en: 'Close the meeting?' },
  discard: { te: 'సేవ్ చేయకుండా ముగించు', hi: 'बिना सहेजे बंद करें', en: 'Close without saving' },
  sure: { te: 'ఈ సమావేశంలోని అన్నీ తొలగించాలా?', hi: 'इस बैठक का सब कुछ मिटा दें?', en: 'Delete everything from this meeting?' },
  use: { te: 'ఈ సంఘం తెరువు', hi: 'यह समूह खोलें', en: 'Use this group' },
} as const;

export const es = (k: keyof typeof W, l: Lang): string => (W[k] as Partial<Record<Lang, string>>)[l] ?? W[k].en;
