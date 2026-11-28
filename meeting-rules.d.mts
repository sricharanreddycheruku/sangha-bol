import type { Entry, Group } from './src/ledger';
export function checkMeetingEvents(log: readonly Entry[]): { ok: boolean; index: number; reason: string | null };

export const MAX_MONEY: number;
export function isObj(v: unknown): v is Record<string, unknown>;
export function money(v: unknown): boolean;
export function loanTerms(amount: unknown, months: unknown): boolean;
export function validGroup(g: unknown): g is Group;
export function validEntryValues(e: Entry, ids: Set<string>): boolean;

export function validReceiptOrigin(e: Entry): boolean;

export function checkFinancialEvents(group: Group, log: readonly Entry[]): { ok: boolean; index: number; reason: string | null };
