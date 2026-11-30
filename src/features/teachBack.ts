// P2-15: after a loan is approved the member says the amount, months and instalment back.
// Code checks each fact against the saved loan and asks again only for the ones she missed.
import { parseNumber } from '../parser';
import { fs, type Texts } from './strings';

export type Fact = 'amount' | 'months' | 'instalment';
export interface Terms { amount: number; months: number; instalment: number }
export interface TeachBack { want: Terms; pending: Fact[]; rounds: number; status: 'asking' | 'done' | 'gaveUp' }

/** Attempts before the app reads the terms out again and moves on. */
export const MAX_ROUNDS = 3;

export function teachStart(want: Terms): { state: TeachBack; say: Texts } {
  return { state: { want, pending: ['amount', 'months', 'instalment'], rounds: 0, status: 'asking' }, say: fs.tbAsk };
}

const SPLIT = /[,;|।]|\b(?:and|aur|mariyu|tatha|then)\b|మరియు|और/i;

/** Every number said, one per phrase (the recogniser puts a comma at each pause). */
export function numbersSaid(heard: string): number[] {
  const parts = heard.split(SPLIT).map((p) => p.trim()).filter(Boolean);
  const out = parts.map((p) => parseNumber(p)).filter((n): n is number => n !== null && n > 0);
  const whole = parseNumber(heard);
  if (whole !== null && whole > 0) out.push(whole);
  return out;
}

/** One answer from the member. A fact counts as known when its exact value was said. */
export function teachHear(s: TeachBack, heard: string): { state: TeachBack; say: Texts } {
  if (s.status !== 'asking') return { state: s, say: s.status === 'done' ? fs.tbDone : fs.tbGaveUp };
  const said = new Set(numbersSaid(heard));
  const pending = s.pending.filter((f) => !said.has(s.want[f]));
  const rounds = s.rounds + 1;
  if (pending.length === 0) return { state: { ...s, pending, rounds, status: 'done' }, say: fs.tbDone };
  if (rounds >= MAX_ROUNDS) return { state: { ...s, pending, rounds, status: 'gaveUp' }, say: fs.tbGaveUp };
  return { state: { ...s, pending, rounds }, say: fs.tbMissed(pending, s.want) };
}
