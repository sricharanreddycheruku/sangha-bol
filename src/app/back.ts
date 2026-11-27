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
