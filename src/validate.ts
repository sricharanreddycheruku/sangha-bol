import type { Entry } from './ledger';
import { isObj, money, validGroup, validEntryValues } from '../meeting-rules.mjs';

export { isObj, money };
export const goodGroup = validGroup;
export const goodValues = validEntryValues;
const str = (v: unknown) => typeof v === 'string';

export const ENTRY_TYPES = ['start', 'attendance', 'turn', 'loan', 'close'];

export function goodEntry(e: unknown): e is Entry {
  return isObj(e) && str(e.id) && Number.isSafeInteger(e.seq) && (e.seq as number) >= 0 && str(e.meetingId) && str(e.time) && ENTRY_TYPES.includes(e.type as string)
    && (e.member === null || str(e.member)) && isObj(e.values) && Array.isArray(e.alternatives) && e.alternatives.every(str)
    && str(e.chosenText) && (e.mode === 'voice' || e.mode === 'keypad') && (e.corrects === null || str(e.corrects))
    && str(e.prevHash) && str(e.hash);
}
