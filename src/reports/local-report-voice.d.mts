import type { Lang } from '../ledger';
export function localReportVoice<T extends { localService: boolean; lang: string }>(voices: readonly T[], lang: Lang): T | undefined;
