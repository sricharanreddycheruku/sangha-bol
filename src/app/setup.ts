import { goodGroup } from '../validate';
import type { Group } from '../ledger';

/** Rate as shown to people: 0.015 gives "1.5", 0.01 gives "1" (no rounding to whole percent). */
export const fmtPct = (rate: number) => String(Math.round(rate * 10000) / 100);

/** The same check the restore uses, so setup cannot save books that restore would refuse. */
export const setupOk = (g: Group) => goodGroup(g);

/** Typed money field: digits only; anything else (a minus sign, letters) is dropped. */
export const moneyText = (v: string) => Number(v.replace(/[^0-9]/g, '')) || 0;
