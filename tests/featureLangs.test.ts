import { describe, expect, it } from 'vitest';
import { LANGS } from '../src/lang';
import { UI, type UiKey } from '../src/app/uiStrings';
import { fs } from '../src/features/strings';

// a letter from each language's own script, so English copied in by mistake is caught
const SCRIPT: Record<string, RegExp> = {
  te: /[ఀ-౿]/, hi: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, bn: /[ঀ-৿]/, ta: /[஀-௿]/,
  kn: /[ಀ-೿]/, od: /[଀-୿]/, ml: /[ഀ-ൿ]/, gu: /[઀-૿]/, en: /[A-Za-z]/,
};
const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

// every fs entry as plain texts: functions are called with sample values
const sample: Record<string, unknown[]> = {
  month: [{ present: 9, members: 12, saved: 1100, loans: 1, cash: 'off' }],
  nextDue: ['Rani', 430, { savings: 100, instalment: 300, interest: 30 }],
  myBalance: ['Rani', 3400, 6000, 430], whichOne: [['Rani', 'Ramya']],
  overdue: [[{ name: 'Rani', missed: 2, late: 600 }]], otherAsk: ['Rani'], heavy: [{ monthly: 4000, savings: 2000 }],
  bankDue: [{ amount: 12000, date: '2026-12-10', days: 10 }], bankOver: [{ amount: 12000, date: '2026-11-10' }],
  remindAbsent: ['Group', 'Rani', '2026-11-10', 430], remindShort: ['Group', 'Rani', '2026-11-10', 100],
  receipt: ['Rani', '2026-11-10', { savings: 100, principal: 1000, interest: 70, fine: 0, loan: 6000, code: 'AB1-CD2' }],
  voteNeed: [11, 8], tbMissed: [['instalment'], { amount: 6000, months: 6, instalment: 1000 }],
  pSummary: [2, 5, ['x']], surnameAsk: ['Rani'],
};
const all: [string, Record<string, string>][] = Object.entries(fs).flatMap(([k, v]) => {
  if (typeof v === 'function') return [[k, (v as (...a: unknown[]) => Record<string, string>)(...sample[k])]];
  if ('en' in v) return [[k, v as Record<string, string>]];
  return Object.entries(v as Record<string, Record<string, string>>).map(([k2, t]) => [`${k}.${k2}`, t] as [string, Record<string, string>]);
});

describe('feature text in every language', () => {
  it('layout labels: each key in all ten languages, own script, same slots', () => {
    const keys = Object.keys(UI.en) as UiKey[];
    for (const l of LANGS) for (const k of keys) {
      const v = UI[l]?.[k];
      expect(v, `${l}.${k}`).toBeTruthy();
      expect(SCRIPT[l].test(v!), `${l}.${k} script`).toBe(true);
      expect(slots(v!), `${l}.${k} slots`).toBe(slots(UI.en[k]));
    }
  });

  it('spoken feature lines: each entry in all ten languages and own script', () => {
    expect(Object.keys(sample).every((k) => typeof (fs as Record<string, unknown>)[k] === 'function')).toBe(true);
    for (const [k, t] of all) for (const l of LANGS) {
      expect(t[l], `${k}.${l}`).toBeTruthy();
      expect(SCRIPT[l].test(t[l]), `${k}.${l} script`).toBe(true);
    }
  });
});
