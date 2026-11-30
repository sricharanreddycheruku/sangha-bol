import type { HintKey, LabelKey } from '../i18n';
import type { StrKey } from '../screens/strings';
import type { RKey } from '../reports/strings';

/** Sentences with {n} {x} {d} {w} {f} {from} {to} {names} slots, filled in by i18n.ts. */
export interface SayPack {
  addr: string; again: string; onePerson: string; meanStart: string; closer: string; keypad: string; noSignal: string;
  ok: string; short: string; missed: string; over: string; closest: string; didYou: string; askMonths: string; exportNow: string;
}

export interface AboutPack { title: string; sections: { head: string; body: string[] }[] }

/** Everything a language beyond Telugu, Hindi and English has to supply. The record types make a missing key a compile error. */
export interface LangPack {
  ui: Record<LabelKey, string>;
  hints: Record<HintKey, string>;
  screens: Record<StrKey, string>;
  reports: Record<RKey, string>;
  purposes: Record<'goats' | 'buffalo' | 'education' | 'medical' | 'wedding' | 'business' | 'farming' | 'cow', string>;
  decisions: Record<'given' | 'next_month' | 'refused', string>;
  say: SayPack;
  about: AboutPack;
  ai: { thinking: string; rollCheck: string };
  voicePath: { sarvam: string; clips: string; browser: string };
  voiceLabels: { sarvam: string; clips: string; auto: string };
  crash: { title: string; safe: string; reload: string };
}
