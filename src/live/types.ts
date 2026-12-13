import type { Entry, Group, Lang, MeetingView, MemberState, TurnValues } from '../ledger';
import type { Texts } from '../lang';

/** One finished sentence from the open mic, in the order it was spoken. */
export interface Heard {
  id: number;
  /** best guess first; never empty */
  alts: string[];
  /** monotonic milliseconds */
  from: number;
  to: number;
  via: 'server' | 'browser' | 'typed';
}

export type EarState =
  | 'off'
  | 'opening'
  | 'listening'
  /** a voice is being heard right now */
  | 'hearing'
  /** the mic is open and sentences are kept, but the recogniser cannot be reached */
  | 'reconnecting'
  | 'denied'
  | 'unsupported';

export interface EarEvents {
  onHeard(h: Heard): void;
  onState?(s: EarState): void;
  /** words so far; browser recogniser only */
  onInterim?(text: string): void;
  /** 0 to 1, about ten times a second */
  onLevel?(v: number): void;
  /** the member started talking over the app: stop the app's voice */
  onBargeIn?(): void;
  /** a sentence could not be read and was given up: ask for it again */
  onLost?(): void;
}

export interface Ear {
  /** call inside a tap; resolves once the mic is open, or with the reason it is not */
  start(lang: Lang): Promise<EarState>;
  stop(): void;
  setLang(lang: Lang): void;
  state(): EarState;
  /** the app starts (text) or stops (null) saying a line, so its own words are not taken for an answer */
  speaking(text: string | null): void;
  /** typed words join the same queue */
  type(text: string): void;
}

/** A question the app is waiting on. Any clear new sentence may also answer something else instead. */
export type Ask =
  | { kind: 'which'; names: string[]; heard: string }
  | { kind: 'amount'; member: string; values: TurnValues; why: string[]; batch?: { member: string; values: TurnValues; why: string[] }[] }
  | { kind: 'loan'; member: string | null; amount: number | null; months: number | null; purpose: string; checkPresent?: boolean }
  | { kind: 'close' }
  /** close without saving: one more yes before the meeting is thrown away */
  | { kind: 'drop' };

export interface LiveState {
  group: Group;
  members: Record<string, MemberState>;
  meeting: MeetingView;
  log: Entry[];
  lang: Lang;
  /** the member the last sentence was about; amounts without a name belong to her */
  current: string | null;
  ask: Ask | null;
  /** id of the newest entry saved from this screen, for "no" and "no, 500" */
  last: string | null;
  /** the meeting has moved on since that save: a bare "no" no longer means it */
  moved?: boolean;
}

/** Member fields hold ids, never names. */
export type Act =
  | { do: 'mark'; present: string[]; absent: string[]; event?: 'late' | 'left' }
  | { do: 'pay'; member: string; values: TurnValues; corrects: string | null }
  | { do: 'loan'; member: string; amount: number; months: number; purpose: string }
  | { do: 'close' }
  | { do: 'discard' };

export interface Understood {
  /** saved in this order */
  acts: Act[];
  ask: Ask | null;
  current: string | null;
  /** one short line to show and speak; null when there is nothing to say */
  say: Texts | null;
  /** A payer outside the group ends the previous member's turn. */
  needsName?: boolean;
  /** No entry or reply. A clear name can still change who a continuation refers to. */
  ignored: boolean;
}

export type Understand = (h: Heard, s: LiveState) => Understood;

// The reader uses names from the group list. Only the rules can turn them into book ids.
export interface ReadPayment {
  member: string;
  all?: true;
  savings?: number;
  instalment?: number;
  interest?: number;
  fine?: number;
  unlabelled?: number;
}

export type Reading =
  | { kind: 'attendance'; present?: string[]; absent?: string[]; late?: boolean }
  | { kind: 'payment'; payments: ReadPayment[] }
  | { kind: 'loan'; loan: { member: string; amount: number | null; months: number | null; purpose: string } }
  | { kind: 'due' | 'balance'; member?: string }
  | { kind: 'chat'; unknown?: string }
  /** a page command said in the meeting; it never touches the books */
  | { kind: 'open'; screen: 'home' | 'settings' | 'records' | 'reports' | 'groups' | 'about' | 'back' }
  | { kind: 'collected' | 'left' | 'undo' | 'close' | 'yes' | 'no' };

export type Reader = (heard: Heard, state: LiveState, signal: AbortSignal) => Promise<Reading | null>;
