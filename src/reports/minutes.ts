import { absentUnpaid, cashView, loanRate, meetingGaps, type Group, type Lang, type MeetingView, type TurnValues } from '../ledger';
import { inr, purposeName, decisionName } from '../i18n';
import { rt } from './strings';
import { str } from '../screens/strings';
import { receiptCode } from './receipts';
import { exactWaText } from './export-safety.mjs';
import { validLoanVote } from '../../meeting-rules.mjs';

const dash = '-';

/** Report what was actually recorded; never infer a physical count from ledger totals. */
export function reconciliationLine(M: MeetingView, lang: Lang, includeReason = true): string {
  const r = M.reconciliation;
  if (!r || r.status === 'not_counted') return str('cashNotCounted', lang);
  const counted = cashView(r.actual);
  const amount = `${str('cashCounted', lang)}: ${counted.withdraw ? '−' : ''}₹${inr(counted.amount)}`;
  const status = r.status === 'matched' ? str('cashMatched', lang) : str(r.difference > 0 ? 'cashExtra' : 'cashShort', lang, { x: inr(Math.abs(r.difference)) });
  return [amount, status, ...(includeReason && r.note ? [`${str('cashReason', lang)}: ${r.note}`] : [])].join(' · ');
}

/** Keep provenance ahead of financial data so short shares retain it. */
export function reportLabels(g: Pick<Group, 'sample'>, M: Pick<MeetingView, 'locked'>, lang: Lang, chainOk = true): string[] {
  return [
    ...(g.sample ? [rt('reportSample', lang)] : []),
    ...(!M.locked ? [rt('reportDraft', lang)] : []),
    ...(!chainOk ? [rt('chainBad', lang)] : []),
  ];
}

/** Resolution-book text for one meeting, one line per point. */
export function minutes(g: Group, M: MeetingView, lang: Lang, chainOk = true): string {
  const name = (id: string | null) => g.members.find((m) => m.id === id)?.name ?? '?';
  const ids = (s: 'present' | 'absent') => Object.entries(M.attendance).filter(([, v]) => v === s).map(([id]) => name(id));
  const present = ids('present'), absent = ids('absent');
  const gaps = meetingGaps(g, M);
  const missing = gaps.unmarked.length || gaps.unpaidPresent.length;
  const gapLine = { te: 'హాజరు నమోదు కాలేదు: ', hi: 'हाजिरी दर्ज नहीं: ', en: 'Attendance not marked: ' }[lang] + (gaps.unmarked.map(name).join(', ') || dash) + '\n' + { te: 'చెల్లింపు నమోదు కాలేదు: ', hi: 'भुगतान दर्ज नहीं: ', en: 'Payment not recorded: ' }[lang] + (gaps.unpaidPresent.map(name).join(', ') || dash);
  const x = M.totals;
  const given = M.loans.filter((e) => e.values.decision === 'given');
  const cash = cashView(x.cash);
  const n = (v: number) => '₹' + inr(v);
  const list = (a: string[]) => a.join(', ') || dash;
  const loan = (e: (typeof given)[number]) => {
    const amount = n(Number(e.values.amount)), months = Number(e.values.months), purpose = purposeName(String(e.values.purpose ?? ''), lang);
    const p = purpose ? ` (${purpose})` : '';
    const rate = Number(((loanRate(e.values) ?? g.rate) * 100).toFixed(2));
    if (lang === 'te') return `${name(e.member)}: ${amount}, ${months} నెలలు, నెలకు ${rate}% వడ్డీ${p}`;
    if (lang === 'hi') return `${name(e.member)}: ${amount}, ${months} महीने, ${rate}% प्रति माह ब्याज${p}`;
    return `${name(e.member)}: ${amount}, ${months} months, ${rate}% interest a month${p}`;
  };
  const loans = given.length ? given.map(loan).join('; ') : dash;
  const votes = M.loans.filter(e => validLoanVote(e.values.vote)).map(e => {
    const v = e.values.vote;
    if (!validLoanVote(v)) return '';
    return name(e.member) + ' — ' + decisionName(String(e.values.decision), lang) + ': ' + str('loanVoteSummary', lang, { ...v });
  });
  const chain = rt(chainOk ? 'chainOk' : 'chainBad', lang);

  if (lang === 'te') return [
    ...reportLabels(g, M, lang, chainOk),
    `${g.name}: నెలవారీ మీటింగ్, ${M.date}`,
    `హాజరు ${x.present}/${g.members.length}: ${list(present)}`,
    `రానివారు: ${list(absent)}`, ...(missing ? [gapLine] : []),
    `పొదుపు ${n(x.savings)}, అసలు ${n(x.principal)}, వడ్డీ ${n(x.interest)}, జరిమానాలు ${n(x.fines)}`,
    `ఇచ్చిన అప్పులు: ${loans}`,
    `${cash.withdraw ? 'బ్యాంకు నుంచి తీసుకోవాల్సిన నగదు' : 'బ్యాంకులో జమ చేయాల్సిన నగదు'}: ${n(cash.amount)}`,
    ...votes,
    reconciliationLine(M, lang),
    chain,
  ].join('\n');
  if (lang === 'hi') return [
    ...reportLabels(g, M, lang, chainOk),
    `${g.name}: मासिक बैठक, ${M.date}`,
    `उपस्थित ${x.present}/${g.members.length}: ${list(present)}`,
    `अनुपस्थित: ${list(absent)}`, ...(missing ? [gapLine] : []),
    `बचत ${n(x.savings)}, मूलधन ${n(x.principal)}, ब्याज ${n(x.interest)}, जुर्माना ${n(x.fines)}`,
    `दिए गए कर्ज़: ${loans}`,
    `${cash.withdraw ? 'बैंक से निकालने की राशि' : 'बैंक में जमा करने की राशि'}: ${n(cash.amount)}`,
    ...votes,
    reconciliationLine(M, lang),
    chain,
  ].join('\n');
  return [
    ...reportLabels(g, M, lang, chainOk),
    `${g.name}: monthly meeting, ${M.date}`,
    `Present ${x.present} of ${g.members.length}: ${list(present)}`,
    `Absent: ${list(absent)}`, ...(missing ? [gapLine] : []),
    `Savings ${n(x.savings)}, principal ${n(x.principal)}, interest ${n(x.interest)}, fines ${n(x.fines)}`,
    `Loans given: ${loans}`,
    `${cash.withdraw ? 'Cash to withdraw from bank' : 'Cash to deposit in bank'}: ${n(cash.amount)}`,
    ...votes,
    reconciliationLine(M, lang),
    chain,
  ].join('\n');
}

/** Members who paid less than due today, or were absent and did not pay. */
function shortNames(g: Group, M: MeetingView): string[] {
  const gaps = meetingGaps(g, M);
  const unpaid = new Set([...absentUnpaid(M), ...gaps.unmarked, ...gaps.unpaidPresent]);
  const short = (id: string) => ((M.turns[id]?.values.flags ?? []) as string[]).some((f) => /short|missed/.test(f));
  return g.members.filter((m) => unpaid.has(m.id) || short(m.id)).map((m) => m.name);
}

/** Totals and the members who are short: what goes to WhatsApp when the full minutes are too long. */
export function shortMinutes(g: Group, M: MeetingView, lang: Lang, chainOk = true): string {
  const x = M.totals, cash = cashView(x.cash), n = (v: number) => '₹' + inr(v);
  const names = shortNames(g, M).join(', ') || dash;
  const chain = rt(chainOk ? 'chainOk' : 'chainBad', lang);
  if (lang === 'te') return [...reportLabels(g, M, lang, chainOk), `${g.name}: నెలవారీ మీటింగ్, ${M.date}`, `హాజరు ${x.present}/${g.members.length}`,
    `పొదుపు ${n(x.savings)}, అసలు ${n(x.principal)}, వడ్డీ ${n(x.interest)}, జరిమానాలు ${n(x.fines)}, అప్పులు ${n(x.loansGiven)}`,
    `${cash.withdraw ? 'బ్యాంకు నుంచి తీసుకోవాల్సిన నగదు' : 'బ్యాంకులో జమ చేయాల్సిన నగదు'}: ${n(cash.amount)}`, `తక్కువ కట్టినవారు, కట్టనివారు: ${names}`, reconciliationLine(M, lang, false), chain].join('\n');
  if (lang === 'hi') return [...reportLabels(g, M, lang, chainOk), `${g.name}: मासिक बैठक, ${M.date}`, `उपस्थित ${x.present}/${g.members.length}`,
    `बचत ${n(x.savings)}, मूलधन ${n(x.principal)}, ब्याज ${n(x.interest)}, जुर्माना ${n(x.fines)}, कर्ज़ ${n(x.loansGiven)}`,
    `${cash.withdraw ? 'बैंक से निकालने की राशि' : 'बैंक में जमा करने की राशि'}: ${n(cash.amount)}`, `कम या बिना जमा: ${names}`, reconciliationLine(M, lang, false), chain].join('\n');
  return [...reportLabels(g, M, lang, chainOk), `${g.name}: monthly meeting, ${M.date}`, `Present ${x.present} of ${g.members.length}`,
    `Savings ${n(x.savings)}, principal ${n(x.principal)}, interest ${n(x.interest)}, fines ${n(x.fines)}, loans ${n(x.loansGiven)}`,
    `${cash.withdraw ? 'Cash to withdraw from bank' : 'Cash to deposit in bank'}: ${n(cash.amount)}`, `Paid short or not paid: ${names}`, reconciliationLine(M, lang, false), chain].join('\n');
}

/** Group-only summary: never include member names, individual loans or free-text notes. */
export function aggregateMinutes(g: Group,M: MeetingView,lang:Lang,chainOk=true):string {
  const x=M.totals,cash=cashView(x.cash),n=(v:number)=>'₹'+inr(v);
  const labels=reportLabels(g,M,lang,chainOk);
  const gap=meetingGaps(g,M);
  const coverage={te:'నమోదు కాని హాజరు / చెల్లింపులు',hi:'बिना दर्ज हाजिरी / भुगतान',en:'Unmarked attendance / unrecorded payments'}[lang];
  // Names, amounts per person and reconciliation notes are intentionally omitted.
  const summary=lang==='te'?[g.name+' — '+M.date,`హాజరు ${x.present}/${g.members.length}`,`పొదుపు ${n(x.savings)}, అసలు ${n(x.principal)}, వడ్డీ ${n(x.interest)}, జరిమానాలు ${n(x.fines)}, అప్పులు ${n(x.loansGiven)}`,`${cash.withdraw?'బ్యాంకు నుంచి తీసుకోవాల్సిన నగదు':'బ్యాంకులో జమ చేయాల్సిన నగదు'}: ${n(cash.amount)}`]:
    lang==='hi'?[g.name+' — '+M.date,`उपस्थित ${x.present}/${g.members.length}`,`बचत ${n(x.savings)}, मूलधन ${n(x.principal)}, ब्याज ${n(x.interest)}, जुर्माना ${n(x.fines)}, कर्ज़ ${n(x.loansGiven)}`,`${cash.withdraw?'बैंक से निकालने की राशि':'बैंक में जमा करने की राशि'}: ${n(cash.amount)}`]:
    [g.name+' — '+M.date,`Present ${x.present} of ${g.members.length}`,`Savings ${n(x.savings)}, principal ${n(x.principal)}, interest ${n(x.interest)}, fines ${n(x.fines)}, loans ${n(x.loansGiven)}`,`${cash.withdraw?'Cash to withdraw from bank':'Cash to deposit in bank'}: ${n(cash.amount)}`];
  return [...labels,...summary,`${coverage}: ${gap.unmarked.length} / ${gap.unpaidPresent.length}`,reconciliationLine(M,lang,false),rt(chainOk?'chainOk':'chainBad',lang)].join('\n');
}

/** One member's payment in a meeting and its receipt code, or '' when she has no turn there. */
export function receiptLine(g: Group, M: MeetingView, id: string, lang: Lang, chainOk = true): string {
  const e = M.turns[id];
  if (!e) return '';
  const v = e.values as unknown as TurnValues, n = (a: number) => '₹' + inr(a), code = receiptCode(e);
  const name = g.members.find((m) => m.id === id)?.name ?? '?';
  const labels = reportLabels(g, M, lang, chainOk);
  const prefix = labels.length ? labels.join('\n') + '\n' : '';
  if (lang === 'te') return `${prefix}${g.name}, ${M.date}\n${name}: పొదుపు ${n(v.savings)}, అసలు ${n(v.principal)}, వడ్డీ ${n(v.interest)}, జరిమానా ${n(v.fine)}\nరసీదు కోడ్: ${code}`;
  if (lang === 'hi') return `${prefix}${g.name}, ${M.date}\n${name}: बचत ${n(v.savings)}, मूलधन ${n(v.principal)}, ब्याज ${n(v.interest)}, जुर्माना ${n(v.fine)}\nरसीद कोड: ${code}`;
  return `${prefix}${g.name}, ${M.date}\n${name}: savings ${n(v.savings)}, principal ${n(v.principal)}, interest ${n(v.interest)}, fine ${n(v.fine)}\nReceipt code: ${code}`;
}

export const WA = 'https://wa.me/?text=';
/** Longest encoded text we put in a wa.me link; long links fail on some phones. */
export const WA_MAX = 1500;

/** Receipts must retain their entire content and code; never truncate them. */
export function exactWaLink(text:string,max=WA_MAX):string|null {
  const encoded=exactWaText(text,max);
  return encoded===null?null:WA+encoded;
}

/** WhatsApp link for the first text that fits; if none does, the last one cut to fit. */
export function waLink(texts: string[], max = WA_MAX): string {
  for (const t of texts) if (encodeURIComponent(t).length <= max) return WA + encodeURIComponent(t);
  const cs = Array.from(texts.at(-1) ?? '');
  let len = encodeURIComponent(cs.join('') + '…').length;
  while (len > max && cs.length) len -= encodeURIComponent(cs.pop()!).length;
  return WA + encodeURIComponent(cs.join('') + '…');
}

/** Opens WhatsApp (app on a phone, web on a laptop) with the text ready; nothing is sent until the user sends it there. */
export const openWa = (url: string) => { window.open(url, '_blank', 'noopener'); };

/** Web Share when the phone has it, otherwise copy to the clipboard. Returns what happened. */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'none'> {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return 'shared'; }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'none';
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'none'; }
}
