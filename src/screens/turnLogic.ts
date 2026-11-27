import type { TurnValues } from '../ledger';
import type { Field } from '../parser';

export interface ChipRef { f: keyof TurnValues; pf: Field }
export interface Fix { from: number; to: number; field?: Field }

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
