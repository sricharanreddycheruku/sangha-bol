import type { Entry, Group, Lang, MeetingView, Mode } from '../ledger';
import type { replay } from '../ledger';
import type { Session } from '../store';
import { useSyncExternalStore } from 'react';
import { setSimulated, type TakeLevel } from '../speech';
import type { AiContext } from '../sarvam';

export type Screen = 'setup' | 'home' | 'rollcall' | 'turn' | 'loan' | 'close' | 'records' | 'reports' | 'speechtest' | 'about';
export const SCREENS: Screen[] = ['setup', 'home', 'rollcall', 'turn', 'loan', 'close', 'records', 'reports', 'speechtest', 'about'];
export const LANGS: Lang[] = ['te', 'hi', 'en'];
export type BannerKind = 'network' | 'mic' | 'unsupported' | 'storage' | 'novoice' | 'saveFail';
export type Texts = Record<Lang, string>;

export const params = new URLSearchParams(location.search);
export let SIM = params.has('sim') || params.has('screen') || params.has('speechtest') || import.meta.env.DEV;
setSimulated(SIM);

/** A URL may demonstrate the sample, but must never automate a real or existing ledger. */
export function restrictDemoQuery() {
  for (const key of ['say', 'play', 'member', 'error', 'sim', 'dev']) params.delete(key);
  SIM = false;
  setSimulated(false);
}

// demo tools (typed box, sample phrases, timings, tamper): on with ?sim or ?dev, or from Settings, kept on this phone
const DEV_KEY = 'sb-devtools';
const readDev = () => { try { return localStorage.getItem(DEV_KEY) === '1'; } catch { return false; } };
let dev = params.has('sim') || params.has('dev') || readDev();
const devSubs = new Set<() => void>();
export const setDev = (v: boolean) => {
  dev = v;
  try { localStorage.setItem(DEV_KEY, v ? '1' : '0'); } catch { /* private window */ }
  devSubs.forEach((f) => f());
};
export const useDev = () => useSyncExternalStore((f) => { devSubs.add(f); return () => { devSubs.delete(f); }; }, () => dev);

export interface AttendanceBatch {
  meetingId: string; head: string | null; mode: Mode; text: string; alternatives: string[];
  changes: { member: string; status: 'present' | 'absent' | 'unmarked' }[];
}
export interface Ctx {
  lang: Lang; group: Group; log: Entry[]; mode: Mode; meeting: MeetingView | undefined;
  members: ReturnType<typeof replay>['members'];
  setMode(m: Mode): void; go(s: Screen): void;
  /**
   * Saves one entry. Resolves only after the write succeeded; when it fails a visible note is shown and the promise rejects, so the code after `await` never runs.
   * Pass `next` to save the session position in the same transaction.
   */
  append(b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>, next?: Session | null, expectedHead?: string | null): Promise<Entry>;
  /** One spoken/tapped attendance instruction is committed atomically. */
  appendAttendance(batch: AttendanceBatch, next?: Session | null): Promise<void>;
  /** onResult also gets the milliseconds from mic start to the final result */
  listen(onResult: (alts: string[], listenMs: number) => void, onFail?: () => void, language?: Lang): void;
  listening: boolean; talkRef: React.MutableRefObject<(() => void) | null>;
  speakT(x: Texts, onStart?: () => void): void; session: Session | null; setSession(s: Session | null): void;
  interim: string;
  /** the recording has ended and the words are on their way; missed: the last listen heard nothing */
  sending?: boolean; missed?: boolean;
  /** how the last recording sounded: a soft voice or a loud room ('ok' on the browser recogniser, which gives no levels) */
  take(): TakeLevel;
  /** hands-free: listen again by itself after speech ends; stopAuto holds it back until the next tap or member */
  hands: boolean; setHands(v: boolean): void; autoListen(): void;
  /** stopAuto(true) is for typed or keypad entry: hands-free then stays off for later members until a Talk tap */
  stopAuto(byHand?: boolean): void; stopMic(): void;
  easy: boolean; setEasy(v: boolean): void;
  /** open the passbook screen; null asks who */
  openPassbook(id: string | null): void; pbStart: { id: string | null } | null;
  /** open the records screen on one meeting */
  openRecords(meetingId: string): void; recSel: string | null;
  /** feed text to the current step as if it was heard; saved entries are marked as typed */
  runSim(text: string): void;
  /**
   * The screen did not understand a sentence: ask the AI backup with what is on screen. Returns false when it
   * cannot (no key, sample meeting, already asked); otherwise `again` later gets the AI sentence, or the same
   * words when the AI could not help, so the screen's usual answer follows.
   */
  rescue(alts: string[], c: AiContext, again: (alts: string[]) => void): boolean;
  /** True when these words are the AI backup's sentence, not what was heard. */
  fromAi(alts: string[]): boolean;
}
