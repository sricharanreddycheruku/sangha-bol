import type { Lang } from '../ledger';

/** Short names for the tabs on Reports and Settings. */
const W = {
  today: { te: 'మీటింగ్', hi: 'बैठक', en: 'Meeting' },
  loans: { te: 'అప్పులు', hi: 'कर्ज़', en: 'Loans' },
  health: { te: 'ఆరోగ్యం', hi: 'सेहत', en: 'Health' },
  share: { te: 'పంపకం', hi: 'बँटवारा', en: 'Share-out' },
  reg: { te: 'రిజిస్టర్', hi: 'रजिस्टर', en: 'Register' },
  minutes: { te: 'మినిట్స్', hi: 'कार्यवृत्त', en: 'Minutes' },
  restore: { te: 'బ్యాకప్', hi: 'बैकअप', en: 'Backup' },
  voice: { te: 'వాయిస్', hi: 'आवाज़', en: 'Voice' },
  group: { te: 'సంఘం', hi: 'समूह', en: 'Group' },
  words: { te: 'మాటలు', hi: 'शब्द', en: 'Words' },
  help: { te: 'సహాయం', hi: 'मदद', en: 'Help' },
} as const;

export type TabKey = keyof typeof W;
export const tab = (k: TabKey, l: Lang): string => (W[k] as Partial<Record<Lang, string>>)[l] ?? W[k].en;
