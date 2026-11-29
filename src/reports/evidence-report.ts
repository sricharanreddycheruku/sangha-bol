import { replay, type Entry, type Group, type Lang } from '../ledger';
import { loanWalk } from './loans';
import { evidenceSummary, percentage, type Evidence } from './evidence.mjs';
import { rt, type RKey } from './strings';
import { inr } from '../i18n';

/** One consistent cutoff for balances, meeting statistics and source digest. */
export function closedEvidence(group: Group, log: Entry[]) {
  let end = log.length - 1;
  while (end >= 0 && log[end].type !== 'close') end--;
  if (end < 0) return null;
  const prefix = log.slice(0, end + 1);
  const state = replay(group, prefix);
  const summary = evidenceSummary(group, state.meetings, state.members, loanWalk(group, prefix));
  if (!summary) return null;
  return { summary, head: prefix[end].hash, entries: prefix.length,
    setupCovered: prefix.some(e => e.type === 'start' && typeof e.values.groupHash === 'string') };
}

export function evidenceRows(s: Evidence, lang: Lang): [RKey, string][] {
  const ratio = (n: number, d: number, money = false) => {
    const p = percentage(n, d);
    const fmt = (v: number) => (money ? '₹' : '') + inr(v);
    return fmt(n) + ' / ' + fmt(d) + ' (' + (p === null ? rt('evidenceNA', lang) : p + '%') + ')';
  };
  const slots = s.counts.present + s.counts.absent + s.counts.unmarked;
  const currency = (v: number) => '₹' + inr(v);
  return [
    ['evidenceMeetings', String(s.closedMeetings)],
    ['evidenceMembers', String(s.memberCount)],
    ['evidenceAttendanceMarked', ratio(s.counts.present + s.counts.absent, slots)],
    ['evidenceAttendance', ratio(s.counts.present, slots)],
    ['evidencePaymentRecorded', ratio(s.counts.paidPresent, s.counts.present)],
    ['evidencePrincipal', ratio(s.principalCollectedAgainstDue, s.principalDue, true)],
    ['evidenceCashCounted', ratio(s.cash.counted, s.closedMeetings)],
    ['evidenceCashMatched', ratio(s.cash.matched, s.cash.counted)],
    ['evidenceCashDifference', String(s.cash.difference)],
    ['evidenceCashUnknown', String(s.cash.notCounted)],
    ['evidenceCashGap', '₹' + BigInt(s.cash.absoluteDifference).toLocaleString('en-IN')],
    ['evidenceSavingsCollected', currency(s.flow.savings)],
    ['evidencePrincipalCollected', currency(s.flow.principal)],
    ['evidenceInterest', currency(s.flow.interest)],
    ['evidenceFines', currency(s.flow.fines)],
    ['evidenceDisbursed', currency(s.flow.loansGiven)],
    ['pool', currency(s.savingsBalance)],
    ['outstanding', currency(s.loanBalance)],
  ];
}

export const PRACTICE_SOURCE = 'https://m.rbi.org.in/FinancialEducation/content/04SELFHELP20042018.pdf';

/** Shared localized facts for the screen, print and share; no eligibility score. */
export function practiceRows(report: NonNullable<ReturnType<typeof closedEvidence>>, lang: Lang): [RKey, string, string][] {
  const s = report.summary;
  const money = (v: number) => '₹' + inr(v);
  const gaps = s.meetingGapDays;
  const slots = s.counts.present + s.counts.absent + s.counts.unmarked;
  return [
    ['panchasutraMeetings', s.closedMeetings + ' · ' + s.firstDate + ' – ' + s.lastDate,
      rt('panchasutraGap', lang) + ': ' + (gaps ? gaps.min + '–' + gaps.max + ' ' + rt('panchasutraDays', lang) : rt('panchasutraNotEnough', lang))],
    ['panchasutraSavings', money(s.flow.savings) + ' · ' + s.counts.paidPresent + '/' + s.counts.present,
      rt('panchasutraVoluntaryLimit', lang)],
    ['panchasutraLending', s.loansDisbursedCount + ' · ' + money(s.flow.loansGiven),
      rt('outstanding', lang) + ': ' + money(s.loanBalance)],
    ['panchasutraRepayment', money(s.principalCollectedAgainstDue) + ' / ' + money(s.principalDue),
      rt('panchasutraMissed', lang) + ': ' + s.missedInstallments + ' · ' + rt('panchasutraAtRisk', lang) + ': ' + s.membersAtRisk],
    ['panchasutraBooks', rt('panchasutraVerified', lang),
      rt(report.setupCovered ? 'panchasutraSetupCovered' : 'panchasutraLegacy', lang) + ' · ' +
      rt('evidenceAttendanceMarked', lang) + ': ' + (s.counts.present + s.counts.absent) + '/' + slots + ' · ' +
      rt('evidenceCashCounted', lang) + ': ' + s.cash.counted + '/' + s.closedMeetings],
  ];
}

export function evidenceText(group: Group, report: NonNullable<ReturnType<typeof closedEvidence>>, lang: Lang) {
  return [
    group.name + ' — ' + rt('evidenceTitle', lang),
    report.summary.firstDate + ' – ' + report.summary.lastDate,
    group.sample ? rt('evidenceSample', lang) : rt('evidenceRecorded', lang),
    ...evidenceRows(report.summary, lang).map(([key, value]) => rt(key, lang) + ': ' + value),
    '',
    rt('panchasutraTitle', lang),
    rt('panchasutraIntro', lang),
    ...practiceRows(report, lang).map(([key, value, detail]) => rt(key, lang) + ': ' + value + ' — ' + detail),
    rt('panchasutraNoScore', lang),
    rt('panchasutraSource', lang) + ': ' + PRACTICE_SOURCE,
    '',
    rt('evidenceNotes', lang),
    rt(report.setupCovered ? 'evidenceSetupCovered' : 'evidenceSetupLegacy', lang),
    rt('evidenceHead', lang) + ': ' + report.head,
    rt('entries', lang) + ': ' + report.entries,
    rt('evidenceDisclaimer', lang)
  ].join('\n');
}

/** Short aggregate read-back from the same verified, closed prefix; no member identities or notes. */
export function evidenceReadback(group: Group, report: NonNullable<ReturnType<typeof closedEvidence>>, lang: Lang): string {
  const s = report.summary;
  const money = (v: number) => inr(v) + ' ' + rt('evidenceRupees', lang);
  return [
    rt(group.sample ? 'evidenceSample' : 'evidenceRecorded', lang),
    rt('evidenceMeetings', lang) + ': ' + s.closedMeetings,
    rt('pool', lang) + ': ' + money(s.savingsBalance),
    rt('outstanding', lang) + ': ' + money(s.loanBalance),
    rt('evidencePrincipal', lang) + ': ' + money(s.principalCollectedAgainstDue) + ' ' + rt('evidenceOf', lang) + ' ' + money(s.principalDue),
    rt('evidenceCashCounted', lang) + ': ' + s.cash.counted + ' ' + rt('evidenceOf', lang) + ' ' + s.closedMeetings,
    rt('evidenceCashDifference', lang) + ': ' + s.cash.difference,
    rt('evidenceDisclaimer', lang),
  ].join('. ');
}
