import type { Entry } from './src/ledger';
export function checkMeetingEvents(log: readonly Entry[]): { ok: boolean; index: number; reason: string | null };
