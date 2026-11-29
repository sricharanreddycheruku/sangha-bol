import type { Entry } from './src/ledger';
export function isHash(value: unknown): value is string;
export function prefixHead(log: Entry[], count: number): string | null;
export interface LedgerDelta { baseCount: number; baseHead: string; entries: Entry[] }
export function makeDelta(log: Entry[], baseCount: number, baseHead: string): LedgerDelta | null;
export function appendCandidate(log: Entry[], delta: unknown): Entry[] | null;

export function matchesSyncSnapshot(reply: unknown, count: number, head: string, setup: string, requireSetup?: boolean): boolean;
export function parseJoinCode(input: string): {groupId:string; token:string} | null;
