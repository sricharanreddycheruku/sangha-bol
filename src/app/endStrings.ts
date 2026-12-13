import type { Lang } from '../ledger';

const W = {
  end: { te: 'సమావేశం ముగించు', hi: 'बैठक खत्म करें', en: 'End meeting' },
  ask: { te: 'సమావేశం ముగించాలా?', hi: 'बैठक बंद करें?', en: 'Close the meeting?' },
  discard: { te: 'సేవ్ చేయకుండా ముగించు', hi: 'बिना सहेजे बंद करें', en: 'Close without saving' },
  sure: { te: 'ఈ సమావేశంలోని అన్నీ తొలగించాలా?', hi: 'इस बैठक का सब कुछ मिटा दें?', en: 'Delete everything from this meeting?' },
  use: { te: 'ఈ సంఘం తెరువు', hi: 'यह समूह खोलें', en: 'Use this group' },
} as const;

export const es = (k: keyof typeof W, l: Lang): string => (W[k] as Partial<Record<Lang, string>>)[l] ?? W[k].en;

/** "close without saving", "don't save", "discard the meeting", "delete this meeting" */
const DROP_RE = /\b(?:without sav\w*|(?:do not|dont|don't|no) sav\w*|discard|delete (?:the |this )?meeting|throw (?:it|the meeting) away)\b|సేవ్ చేయకుండా|సేవ్ చేయొద్దు|बिना (?:सेव|सहेजे)|सेव मत|मीटिंग (?:मिटा|डिलीट)|మీటింగ్ (?:తొలగించు|డిలీట్)/;
export const dropSaid = (text: string) => DROP_RE.test(text.toLowerCase());

/** "end the meeting", "close meeting" */
const END_RE = /\b(?:end|close|finish|stop) (?:the |this )?meeting\b|మీటింగ్ ముగించు|సమావేశం ముగించు|(?:मीटिंग|बैठक) (?:बंद|खत्म)/;
export const endSaid = (text: string) => END_RE.test(text.toLowerCase());
