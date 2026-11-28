export type CashDirection = 'deposit' | 'withdraw';
export interface SpokenCount { direction: CashDirection; amount: number }
export function normaliseCountText(text: string): string;
export function countPrefix(text: string): { direction: CashDirection; amountText: string } | null;
export function countDigits(text: string): number | null;
export function chooseCount(alts: readonly string[], parse: (text: string) => number | null):
  { kind: 'none' | 'invalid' } | { kind: 'count'; count: SpokenCount } | { kind: 'ambiguous'; choices: string[] };
