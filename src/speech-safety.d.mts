export const NOISY_FLOOR: number;
export const SOFT_PEAK: number;
export const ROOM_CAP: number;
export function speechLevel(floor: number): number;
export function quietTake(floor: number, peak: number): 'ok' | 'quiet' | 'noisy';
export function roomProfile(samples: readonly number[]): {floor:number;trigger:number};
export function joinFinals(results: readonly (readonly string[])[]): string[];

export function playbackLease(): {signal:AbortSignal; active():boolean; close():boolean};
