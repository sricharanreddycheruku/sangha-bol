import type { TurnValues } from './ledger';
export interface PaymentSnapshot { head: string | null; member: string; meetingId: string; corrects: string | null; values: TurnValues }
export function appendDigit(value: string, digit: string): string;
export function samePayment(a: PaymentSnapshot | null, b: PaymentSnapshot): boolean;
