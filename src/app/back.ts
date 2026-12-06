import type { Group, MeetingView } from '../ledger';
import type { Session } from '../store';
import type { Screen } from './ctx';

/**
 * Where the back button on a meeting step goes: the previous member on turns, else the previous step.
 * Only the screen and the place in the meeting change; saved entries stay as they are.
 * present: how many members are in the turn queue (the last one is where loans go back to).
 */
export function backStep(screen: Screen, s: Session | null, meetingId: string, present: number): { screen: Screen; session: Session | null } {
  const at = (step: Session['step'], index: number): Session => ({ meetingId, step, index });
  if (screen === 'turn') {
    const i = s?.step === 'turns' ? s.index : 0;
    return i > 0 ? { screen: 'turn', session: at('turns', i - 1) } : { screen: 'rollcall', session: at('rollcall', 0) };
  }
  if (screen === 'loan') return { screen: 'turn', session: at('turns', Math.max(0, present - 1)) };
  if (screen === 'close') return { screen: 'loan', session: at('loans', 0) };
  return { screen: 'home', session: s };
}

/** Next on a meeting step: the next member (saved or not) or the next step; null when there is none. */
export function fwdStep(screen: Screen, s: Session | null, meetingId: string, present: number, rollDone: boolean): { screen: Screen; session: Session } | null {
  const at = (step: Session['step'], index: number): Session => ({ meetingId, step, index });
  if (screen === 'rollcall') return rollDone ? { screen: 'turn', session: at('turns', 0) } : null;
  if (screen === 'turn') {
    const i = s?.step === 'turns' ? s.index : 0;
    return i + 1 < present ? { screen: 'turn', session: at('turns', i + 1) } : { screen: 'loan', session: at('loans', 0) };
  }
  if (screen === 'loan') return { screen: 'close', session: at('close', 0) };
  return null;
}

const STEP_SCREEN: Record<Session['step'], Screen> = { rollcall: 'rollcall', turns: 'turn', loans: 'loan', close: 'close' };

/**
 * Where an open meeting picks up after a reload or a reopen. The saved place is kept when it belongs to this
 * meeting; without one the place comes from the books: the first unmarked name, else the first present member
 * with no turn saved, else the loans.
 */
export function resumeAt(g: Group, m: MeetingView, s: Session | null | undefined, members: Record<string, { exited?: boolean }> = {}): { screen: Screen; session: Session } {
  const at = (step: Session['step'], index: number): Session => ({ meetingId: m.id, step, index });
  const queue = g.members.filter((x) => m.attendance[x.id] === 'present');
  // a member who left the group is never called
  const unmarked = g.members.findIndex((x) => !m.attendance[x.id] && !members[x.id]?.exited);
  if (s && s.meetingId === m.id) {
    const n = s.step === 'rollcall' ? g.members.length : s.step === 'turns' ? queue.length : 1;
    const idx = Math.max(0, Math.min(s.index, n - 1));
    if (s.step !== 'rollcall' && unmarked >= 0) return { screen: 'rollcall', session: at('rollcall', unmarked) };
    return { screen: STEP_SCREEN[s.step], session: at(s.step, idx) };
  }
  if (unmarked >= 0) return { screen: 'rollcall', session: at('rollcall', unmarked) };
  const next = queue.findIndex((x) => !m.turns[x.id]);
  if (next >= 0) return { screen: 'turn', session: at('turns', next) };
  return { screen: 'loan', session: at('loans', 0) };
}
