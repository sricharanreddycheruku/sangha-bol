import type { Entry, Group, Lang, MeetingView, Mode } from '../ledger';
import type { replay } from '../ledger';
import type { Session } from '../store';
import { useSyncExternalStore } from 'react';
import { setSimulated, type TakeLevel } from '../speech';
import type { AiContext } from '../sarvam';
import type { Intent, Money, TabName } from '../intent';
import type { NavAct } from './voiceNav';

export type Screen = 'setup' | 'home' | 'live' | 'rollcall' | 'turn' | 'loan' | 'close' | 'records' | 'reports' | 'speechtest' | 'about' | 'groups' | 'settings';
export const SCREENS: Screen[] = ['setup', 'home', 'live', 'rollcall', 'turn', 'loan', 'close', 'records', 'reports', 'speechtest', 'about', 'groups', 'settings'];
export { LANGS } from '../lang';
export type BannerKind = 'network' | 'mic' | 'unsupported' | 'storage' | 'novoice' | 'saveFail' | 'booksChanged' | 'groupAdded';
import type { Texts } from '../lang';
export type { Texts };

export const params = new URLSearchParams(location.search);
export const SIM = params.has('sim') || params.has('screen') || params.has('speechtest') || import.meta.env.DEV;
setSimulated(SIM);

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

export interface Ctx {
  /** carries out a page command: spoken, typed or read by the AI */
  nav(act: NavAct): void;
  /** true while the open mic was opened by the app and not by a tap */
  micAuto(): boolean;
  /** what "back" closes first on this page (an open passbook, the bank view); returns false when nothing is open */
  subBack: { current: (() => boolean) | null };
  /** the tab asked for by voice, until its page has shown it */
  wantTab: { tab: TabName; n: number } | null;
  lang: Lang; group: Group; log: Entry[]; mode: Mode; meeting: MeetingView | undefined;
  members: ReturnType<typeof replay>['members'];
  setMode(m: Mode): void; go(s: Screen): void;
  /**
   * Saves one entry. Resolves only after the write succeeded; when it fails a visible note is shown and the promise rejects, so the code after `await` never runs.
   * Pass `next` to save the session position in the same transaction. `still` is asked again with the books as they are
   * when the save's turn in the queue comes; false rejects without saving (a second tap on the same line).
   */
  append(b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>, next?: Session | null, still?: (log: Entry[]) => boolean): Promise<Entry>;
  /** onResult also gets the milliseconds from mic start to the final result */
  listen(onResult: (alts: string[], listenMs: number) => void, onFail?: () => void): void;
  listening: boolean; talkRef: React.MutableRefObject<(() => void) | null>;
  speakT(x: Texts | Texts[], onStart?: () => void): void; session: Session | null; setSession(s: Session | null): void;
  interim: string;
  /** the recording has ended and the words are on their way; missed: the last listen heard nothing */
  sending?: boolean; missed?: boolean;
  /** how the last recording sounded: a soft voice or a loud room ('ok' on the browser recogniser, which gives no levels) */
  take(): TakeLevel;
  /** hands-free: listen again by itself after speech ends; stopAuto holds it back until the next tap or member */
  hands: boolean; setHands(v: boolean): void; autoListen(): void;
  /** stopAuto(true) is for typed or keypad entry: hands-free then stays off for later members until a Talk tap */
  stopAuto(byHand?: boolean): void; stopMic(): void;
  /** Stop button: ends the take unsent and keeps hands-free off until Talk is tapped */
  pauseMic(): void; paused: boolean;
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
  /**
   * Nothing on the screen understood the words: ask the server for one action from a fixed list. Returns false when
   * it cannot (no key, sample run, words that came from the AI); otherwise `done` later gets the checked action and,
   * for amounts, commands, names and loans, a plain sentence to run through the screen's own handler.
   */
  understand(heard: string, c: { screen: string; member?: string | null; due?: Partial<Record<Money, number>>; stage?: 'confirm' | null }, done: (a: Intent, sentence: string | null) => void): boolean;
  /** True when these words are the AI backup's sentence, not what was heard. */
  fromAi(alts: string[]): boolean;
  /** True when the last words came from the typed box, not the mic. */
  typed(): boolean;
  /** The words really heard behind a sentence the app wrote for itself ("all as due" or the AI's sentence). */
  heardOf(text: string): string;
  /** open the loan screen for a request said or tapped outside the loan step; text is what was said ('' to pick a name) */
  openLoan(text: string, who?: string): void;
  /** set while the loan screen was opened that way: the screen it came from and the turn to go back to */
  loanFrom: { text: string; from: Screen; back: Session | null; who?: string } | null;
  /** back to that screen once the loan is decided or left */
  loanBack(): void;
  /** one meeting step back, the same as the Back button */
  back(): void;
  /** the English of what the phone last said, while English captions are on in Telugu or Hindi; '' otherwise */
  caption: string;
}
