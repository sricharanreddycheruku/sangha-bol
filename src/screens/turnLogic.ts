import type { Entry, TurnValues } from '../ledger';
import { matchName, type Field, type Parsed } from '../parser';

export interface ChipRef { f: keyof TurnValues; pf: Field }
export interface Fix { from: number; to: number; field?: Field }

export const RECENT_TURN_MS = 6000;
interface RecentTurn { meetingId: string; member: string; index: number; entryId: string; savedAt: number }
let recent: RecentTurn | null = null;
let requested: RecentTurn | null = null;

/** A short, explicit correction cue refers to the last save only before the next amounts are entered. */
export function correctionCue(text: string): boolean {
  const s = text.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').trim().replace(/\s+/g, ' ');
  return ['kaadu', 'kadu', 'tappu', 'కాదు', 'తప్పు', 'no', 'wrong', 'correct it', 'गलत', 'नहीं', 'सुधारो'].includes(s);
}

export function rememberTurn(e: Entry, index: number, now = Date.now()) {
  recent = e.type === 'turn' && e.member ? { meetingId: e.meetingId, member: e.member, entryId: e.id, index, savedAt: now } : null;
  requested = null;
}

export function requestTurnCorrection(text: string, meetingId: string, now = Date.now()): RecentTurn | null {
  if (!recent || recent.meetingId !== meetingId || now < recent.savedAt || now - recent.savedAt > RECENT_TURN_MS || !correctionCue(text)) return null;
  requested = recent; recent = null;
  return requested;
}

/** Consumed after the member changes, including when the last turn had already opened Loans. */
export function takeTurnCorrection(meetingId: string, member: string): RecentTurn | null {
  if (!requested || requested.meetingId !== meetingId || requested.member !== member) return null;
  const r = requested; requested = null;
  return r;
}

export type Applied =
  | { kind: 'ok'; h: Partial<TurnValues>; touched: (keyof TurnValues)[] }
  | { kind: 'nomatch'; from: number }
  /** two or more fields hold the old amount: the secretary picks; rest starts with the correction that is waiting */
  | { kind: 'tie'; h: Partial<TurnValues>; touched: (keyof TurnValues)[]; options: ChipRef[]; rest: Fix[] };

/**
 * Apply one utterance to the amounts on screen: every named field first, then each correction
 * to the one field it names, or to the one field that holds the old amount. Nothing is guessed.
 */
export function applyUtterance(base: Partial<TurnValues>, fields: Partial<Record<Field, number>>, fixes: Fix[], chips: ChipRef[]): Applied {
  const h = { ...base };
  const touched: (keyof TurnValues)[] = [];
  for (const c of chips) {
    const v = fields[c.pf];
    if (v !== undefined) { h[c.f] = v; touched.push(c.f); }
  }
  for (let i = 0; i < fixes.length; i++) {
    const fx = fixes[i];
    const hits = fx.field ? chips.filter((c) => c.pf === fx.field) : chips.filter((c) => h[c.f] === fx.from);
    if (hits.length === 0) return { kind: 'nomatch', from: fx.from };
    if (hits.length > 1) return { kind: 'tie', h, touched, options: hits, rest: fixes.slice(i) };
    h[hits[0].f] = fx.to; touched.push(hits[0].f);
  }
  return { kind: 'ok', h, touched };
}

/** Only the four amounts of a saved turn, so a correction does not carry over flags, input source or the old expected values. */
export const amountsOf = (v: Record<string, unknown>): TurnValues =>
  ({ savings: Number(v.savings), principal: Number(v.principal), interest: Number(v.interest), fine: Number(v.fine) });

/** How much of the principal is more than the member still owes (0 when it fits). */
export const overpayOf = (principal: number, owed: number) => Math.max(0, principal - owed);

/**
 * The member a turn sentence names. Absent members are matched too, so "Lakshmi 150" on someone
 * else's turn is never given to the member on screen when Lakshmi is away today.
 */
export function namedIn(said: string, present: string[], absent: string[]):
  { kind: 'ask'; names: string[] } | { kind: 'absent' | 'present'; name: string } | null {
  const r = matchName(said, [...present, ...absent]);
  if (r.ambiguous) return { kind: 'ask', names: r.close };
  if (!r.best) return null;
  return { kind: absent.includes(r.best) ? 'absent' : 'present', name: r.best };
}

/** The field that has an amount due when it is the only one, else undefined. */
export function onlyDue(exp: Partial<Record<Field, number>>): Field | undefined {
  const due = (Object.keys(exp) as Field[]).filter((f) => Number(exp[f]) > 0);
  return due.length === 1 ? due[0] : undefined;
}

/** "Saraswathi paid 200" when only savings is due: the lone amount goes there and is read back to confirm. */
export function loneToDue(p: Parsed, due?: Field): Parsed {
  if (!due || p.loose.length !== 1 || Object.keys(p.fields).length || p.corrections.length || p.doubt.length) return p;
  return { ...p, fields: { [due]: p.loose[0] }, loose: [] };
}

/**
 * A savings or instalment amount that is the amount due with a zero lost or added, or "hundred" or
 * "thousand" dropped or added (50 or 5,000 for 500), or an interest that is a rate said as rupees: returns the amount
 * due to ask about, else null.
 */
export function suspectOf(field: Field, heard: number, exp: Partial<Record<Field, number>>): number | null {
  const due = Number(exp[field]);
  // "vaddi okka rupayi" is how the rate is said (1 rupee per hundred), and "noota okka" is 101: when the interest due is
  // not that small, ask about the amount due instead of saving 1 or 101
  if (field === 'interest' && heard !== due && due >= 0 && (due === 0 || due >= 10) && ((heard > 0 && heard <= 5) || (heard > 100 && heard <= 105))) return due;
  if ((field !== 'savings' && field !== 'instalment') || !(due > 0) || !(heard > 0) || heard === due) return null;
  return [10, 100, 1000].some((k) => heard === due * k || heard * k === due) ? due : null;
}
