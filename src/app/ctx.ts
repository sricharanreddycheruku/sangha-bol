import type { Entry, Group, Lang, MeetingView, Mode } from '../ledger';
import type { replay } from '../ledger';
import type { Session } from '../store';
import { setSimulated } from '../speech';

export type Screen = 'setup' | 'home' | 'rollcall' | 'turn' | 'loan' | 'close' | 'records' | 'reports' | 'speechtest' | 'about';
export const SCREENS: Screen[] = ['setup', 'home', 'rollcall', 'turn', 'loan', 'close', 'records', 'reports', 'speechtest', 'about'];
export const LANGS: Lang[] = ['te', 'hi', 'en'];
export type BannerKind = 'network' | 'mic' | 'unsupported' | 'storage' | 'novoice';
export type Texts = Record<Lang, string>;

export const params = new URLSearchParams(location.search);
export const SIM = params.has('sim') || params.has('screen') || params.has('speechtest') || import.meta.env.DEV;
setSimulated(SIM);

export interface Ctx {
  lang: Lang; group: Group; log: Entry[]; mode: Mode; meeting: MeetingView | undefined;
  members: ReturnType<typeof replay>['members'];
  setMode(m: Mode): void; go(s: Screen): void;
  append(b: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'>): Promise<Entry | null>;
  /** onResult also gets the milliseconds from mic start to the final result */
  listen(onResult: (alts: string[], listenMs: number) => void, onFail?: () => void): void;
  listening: boolean; talkRef: React.MutableRefObject<(() => void) | null>;
  speakT(x: Texts, onStart?: () => void): void; session: Session | null; setSession(s: Session | null): void;
  interim: string;
  /** hands-free: listen again by itself after speech ends; stopAuto holds it back until the next tap or member */
  hands: boolean; setHands(v: boolean): void; autoListen(): void;
  /** stopAuto(true) is for typed or keypad entry: hands-free then stays off for later members until a Talk tap */
  stopAuto(byHand?: boolean): void; stopMic(): void;
  easy: boolean; setEasy(v: boolean): void;
  /** open the passbook screen; null asks who */
  openPassbook(id: string | null): void; pbStart: { id: string | null } | null;
}
