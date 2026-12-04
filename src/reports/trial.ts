import { replay, type Entry, type Group, type Lang } from '../ledger';
import { rt } from './strings';

export interface MeetingStats {
  /** 1 for the first meeting in the log */
  number: number;
  sample: boolean;
  closed: boolean;
  /** start entry to the close entry, or to the last entry when the meeting is not closed */
  minutes: number;
  members: number;
  present: number;
  turnsSaved: number;
  /** attendance, turn and loan entries of the meeting (start and close are not counted) */
  entries: number;
  voice: number;
  keypad: number;
  typed: number;
  /** share of entries made by voice, 0 to 100 */
  voicePct: number;
  /** share dictated or typed into the typed box (Wispr Flow or the keyboard mic), 0 to 100 */
  typedPct: number;
  /** entries that correct an earlier entry */
  corrections: number;
  /** entries where the saved text was not the first thing the phone heard */
  secondGuess: number;
  /** median seconds between one saved member turn and the next; null with fewer than two turns */
  medianSecs: number | null;
}

const ms = (e: Entry) => new Date(e.time).getTime();

function median(a: number[]): number | null {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/** Seconds between one saved member turn and the next, for the entries of one meeting. */
function turnGaps(mine: Entry[]): number[] {
  const turns = mine.filter((e) => e.type === 'turn' && !e.corrects);
  return turns.slice(1).map((e, i) => (ms(e) - ms(turns[i])) / 1000);
}

/** How one meeting went, worked out from its log entries only. null when the meeting is not in the log. */
export function meetingStats(group: Group, log: Entry[], meetingId: string): MeetingStats | null {
  const starts = log.filter((e) => e.type === 'start');
  const start = starts.find((e) => e.meetingId === meetingId);
  if (!start) return null;
  const mine = log.filter((e) => e.meetingId === meetingId);
  const close = mine.find((e) => e.type === 'close');
  const end = close ?? mine[mine.length - 1];
  const acts = mine.filter((e) => e.type === 'attendance' || e.type === 'turn' || e.type === 'loan');
  const isText = (e: Entry) => e.values.via === 'text';
  const keypad = acts.filter((e) => e.mode === 'keypad').length;
  const typed = acts.filter((e) => e.mode !== 'keypad' && isText(e)).length;
  const voice = acts.length - keypad - typed;
  const gaps = turnGaps(mine);
  const M = replay(group, log).meetings.find((x) => x.id === meetingId);
  return {
    number: starts.indexOf(start) + 1,
    sample: !!group.sample,
    closed: !!close,
    minutes: Math.max(0, Math.round((ms(end) - ms(start)) / 60000)),
    members: group.members.length,
    present: M ? Object.values(M.attendance).filter((s) => s === 'present').length : 0,
    turnsSaved: M ? Object.keys(M.turns).length : 0,
    entries: acts.length,
    voice, keypad, typed,
    voicePct: acts.length ? Math.round((voice / acts.length) * 100) : 0,
    typedPct: acts.length ? Math.round((typed / acts.length) * 100) : 0,
    corrections: acts.filter((e) => e.corrects != null).length,
    secondGuess: acts.filter((e) => e.alternatives.length > 0 && e.chosenText !== e.alternatives[0]).length,
    medianSecs: (() => { const m = median(gaps); return m === null ? null : Math.round(m); })(),
  };
}

export interface MeetingCard {
  minutes: number;
  /** entries made on the keypad or typed box instead of by voice */
  taps: number;
  /** present members whose turn is saved */
  done: number;
  present: number;
  /** every member marked and every present member's turn saved, so the books can be locked */
  complete: boolean;
}

/** The short summary shown when a meeting closes and in Reports. null when the meeting is not in the log. */
export function meetingCard(group: Group, log: Entry[], meetingId: string): MeetingCard | null {
  const s = meetingStats(group, log, meetingId);
  const M = replay(group, log).meetings.find((x) => x.id === meetingId);
  if (!s || !M) return null;
  const present = group.members.filter((m) => M.attendance[m.id] === 'present');
  const done = present.filter((m) => M.turns[m.id]).length;
  const marked = group.members.every((m) => M.attendance[m.id]);
  return { minutes: s.minutes, taps: s.keypad + s.typed, done, present: present.length, complete: marked && done === present.length };
}

export function meetingCardLine(c: MeetingCard, lang: Lang): string {
  const done = rt('mcDone', lang).replace('{z}', String(c.done)).replace('{n}', String(c.present));
  const mins = c.minutes < 1 ? rt('mcUnder1', lang) : `${c.minutes} ${rt('tMin', lang)}`;
  return `${rt('mcThis', lang)}: ${mins}, ${c.taps} ${rt('mcTaps', lang)}, ${done}, ${rt(c.complete ? 'mcComplete' : 'mcOpen', lang)}`;
}

/** One plain line a tester can paste into a chat. */
export function trialLine(s: MeetingStats, lang: Lang): string {
  const n = (k: Parameters<typeof rt>[0], v: number) => `${v} ${rt(k, lang)}`;
  const parts = [
    n('tMin', s.minutes), n('tMembers', s.members), n('tPresent', s.present), n('tEntries', s.entries),
    `${s.voicePct}% ${rt('tByVoice', lang)}`, n('tKeypad', s.keypad), n('tTyped', s.typed),
    n(s.corrections === 1 ? 'tCorrection' : 'tCorrections', s.corrections),
  ];
  if (s.medianSecs !== null) parts.push(`${rt('tMedian', lang)} ${s.medianSecs} ${rt('tSecPer', lang)}`);
  const sample = s.sample ? ` (${rt('tSample', lang)})` : '';
  return `${rt('tMeeting', lang)} ${s.number}${sample}: ${parts.join(', ')}`;
}

export interface TrialRow extends MeetingStats {
  /** 1 for the first backup passed in */
  backup: number;
}

export interface TrialSkip {
  backup: number;
  number: number;
  reason: 'sample' | 'unclosed';
}

export interface TrialSummary {
  backups: number;
  meetings: number;
  skipped: TrialSkip[];
  minutes: number;
  entries: number;
  voice: number;
  keypad: number;
  typed: number;
  voicePct: number;
  corrections: number;
  secondGuess: number;
  /** median over every turn gap of every counted meeting; null with no gaps */
  medianSecs: number | null;
  rows: TrialRow[];
}

/**
 * Adds up the closed, non-sample meetings of several backups (each already read by parseBackup).
 * Meetings that are left out are listed in skipped with the reason, never dropped silently.
 */
export function summarizeTrials(backups: { group: Group; log: Entry[] }[]): TrialSummary {
  const rows: TrialRow[] = [];
  const skipped: TrialSkip[] = [];
  const gaps: number[] = [];
  backups.forEach(({ group, log }, i) => {
    for (const start of log.filter((e) => e.type === 'start')) {
      const s = meetingStats(group, log, start.meetingId)!;
      if (s.sample || !s.closed) {
        skipped.push({ backup: i + 1, number: s.number, reason: s.sample ? 'sample' : 'unclosed' });
        continue;
      }
      rows.push({ backup: i + 1, ...s });
      gaps.push(...turnGaps(log.filter((e) => e.meetingId === start.meetingId)));
    }
  });
  const sum = (k: 'minutes' | 'entries' | 'voice' | 'keypad' | 'typed' | 'corrections' | 'secondGuess') =>
    rows.reduce((a, r) => a + r[k], 0);
  const entries = sum('entries');
  const voice = sum('voice');
  const m = median(gaps);
  return {
    backups: backups.length,
    meetings: rows.length,
    skipped,
    minutes: sum('minutes'),
    entries,
    voice,
    keypad: sum('keypad'),
    typed: sum('typed'),
    voicePct: entries ? Math.round((voice / entries) * 100) : 0,
    corrections: sum('corrections'),
    secondGuess: sum('secondGuess'),
    medianSecs: m === null ? null : Math.round(m),
    rows,
  };
}
