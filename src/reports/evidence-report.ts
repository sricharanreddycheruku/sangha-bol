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

export function evidenceText(group: Group, report: NonNullable<ReturnType<typeof closedEvidence>>, lang: Lang) {
  return [
    group.name + ' — ' + rt('evidenceTitle', lang),
    report.summary.firstDate + ' – ' + report.summary.lastDate,
    group.sample ? rt('evidenceSample', lang) : rt('evidenceRecorded', lang),
    ...evidenceRows(report.summary, lang).map(([key, value]) => rt(key, lang) + ': ' + value),
    rt('evidenceNotes', lang),
    rt(report.setupCovered ? 'evidenceSetupCovered' : 'evidenceSetupLegacy', lang),
    rt('evidenceHead', lang) + ': ' + report.head,
    rt('entries', lang) + ': ' + report.entries,
    rt('evidenceDisclaimer', lang)
  ].join('\n');
}
