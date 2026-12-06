import { matchName } from '../parser';
import { replay, expectedFor, flagsFor, outOfRange, type Flag, type Entry, type Group, type MeetingView, type MemberState, type TurnValues } from '../ledger';

export interface PhoneLine { id: string; time: string; group: string; member: string; savings: number; callSid?: string; status: string }

/**
 * The turn a phone line becomes, built the way a spoken savings-only turn is: same expected dues, same flags.
 * Null reason means it can be saved; otherwise why it cannot (no open meeting, name unknown, not present, already has a turn).
 */
export function phoneTurn(g: Group, members: Record<string, MemberState>, meeting: MeetingView | undefined, line: Pick<PhoneLine, 'member' | 'savings'>):
  { ok: true; memberId: string; body: Omit<Entry, 'hash' | 'prevHash' | 'seq' | 'id' | 'time'> } | { ok: false; reason: 'noMeeting' | 'already' | 'notFound' } {
  // the name as the phone heard it: matched the way a spoken name is, never guessed between two
  const r = matchName(line.member, g.members.map((x) => x.name));
  const m = !r.ambiguous && r.best ? g.members.find((x) => x.name === r.best) : undefined;
  if (!m) return { ok: false, reason: 'notFound' };
  if (!meeting || meeting.locked || meeting.attendance[m.id] !== 'present') return { ok: false, reason: 'noMeeting' };
  if (meeting.turns[m.id]) return { ok: false, reason: 'already' };
  const st = members[m.id];
  const exp = expectedFor(g, st);
  const v: TurnValues = { savings: line.savings, principal: 0, interest: 0, fine: 0 };
  const flags: Flag[] = flagsFor(exp, v, Math.max(0, st.loanOutstanding));
  if (outOfRange(v.savings, exp.savings)) flags.push('out_of_range');
  return {
    ok: true, memberId: m.id,
    body: {
      meetingId: meeting.id, type: 'turn', member: m.id,
      values: { ...v, applied: 0, flags, expected: exp },
      alternatives: [], chosenText: `${m.name} ${line.savings} (phone)`, mode: 'voice', corrects: null,
    },
  };
}

/** Checked again with the books as they are when the save's turn comes: false when the line can no longer be saved (a second tap). */
export const phoneStill = (g: Group, log: Entry[], meetingId: string, line: Pick<PhoneLine, 'member' | 'savings'>) => {
  const r = replay(g, log);
  return phoneTurn(g, r.members, r.meetings.find((m) => m.id === meetingId), line).ok;
};
