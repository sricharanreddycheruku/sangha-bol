import { cashView, type Group, type Lang, type MeetingView } from '../ledger';
import { inr, purposeName } from '../i18n';
import { rt } from './strings';

const dash = '-';

/** Resolution-book text for one meeting, one line per point. */
export function minutes(g: Group, M: MeetingView, lang: Lang, chainOk = true): string {
  const name = (id: string | null) => g.members.find((m) => m.id === id)?.name ?? '?';
  const ids = (s: 'present' | 'absent') => Object.entries(M.attendance).filter(([, v]) => v === s).map(([id]) => name(id));
  const present = ids('present'), absent = ids('absent');
  const x = M.totals;
  const rate = Number((g.rate * 100).toFixed(2));
  const given = M.loans.filter((e) => e.values.decision === 'given');
  const cash = cashView(x.cash);
  const n = (v: number) => '₹' + inr(v);
  const list = (a: string[]) => a.join(', ') || dash;
  const loan = (e: (typeof given)[number]) => {
    const amount = n(Number(e.values.amount)), months = Number(e.values.months), purpose = purposeName(String(e.values.purpose ?? ''), lang);
    const p = purpose ? ` (${purpose})` : '';
    if (lang === 'te') return `${name(e.member)}: ${amount}, ${months} నెలలు, నెలకు ${rate}% వడ్డీ${p}`;
    if (lang === 'hi') return `${name(e.member)}: ${amount}, ${months} महीने, ${rate}% प्रति माह ब्याज${p}`;
    return `${name(e.member)}: ${amount}, ${months} months, ${rate}% interest a month${p}`;
  };
  const loans = given.length ? given.map(loan).join('; ') : dash;
  const chain = rt(chainOk ? 'chainOk' : 'chainBad', lang);

  if (lang === 'te') return [
    `${g.name}: నెలవారీ మీటింగ్, ${M.date}`,
    `హాజరు ${x.present}/${g.members.length}: ${list(present)}`,
    `రానివారు: ${list(absent)}`,
    `పొదుపు ${n(x.savings)}, అసలు ${n(x.principal)}, వడ్డీ ${n(x.interest)}, జరిమానాలు ${n(x.fines)}`,
    `ఇచ్చిన అప్పులు: ${loans}`,
    `${cash.withdraw ? 'బ్యాంకు నుంచి తీసింది' : 'బ్యాంకులో వేసింది'}: ${n(cash.amount)}`,
    chain,
  ].join('\n');
  if (lang === 'hi') return [
    `${g.name}: मासिक बैठक, ${M.date}`,
    `उपस्थित ${x.present}/${g.members.length}: ${list(present)}`,
    `अनुपस्थित: ${list(absent)}`,
    `बचत ${n(x.savings)}, मूलधन ${n(x.principal)}, ब्याज ${n(x.interest)}, जुर्माना ${n(x.fines)}`,
    `दिए गए कर्ज़: ${loans}`,
    `${cash.withdraw ? 'बैंक से निकाला' : 'बैंक में जमा'}: ${n(cash.amount)}`,
    chain,
  ].join('\n');
  return [
    `${g.name}: monthly meeting, ${M.date}`,
    `Present ${x.present} of ${g.members.length}: ${list(present)}`,
    `Absent: ${list(absent)}`,
    `Savings ${n(x.savings)}, principal ${n(x.principal)}, interest ${n(x.interest)}, fines ${n(x.fines)}`,
    `Loans given: ${loans}`,
    `${cash.withdraw ? 'Cash withdrawn from bank' : 'Cash deposited in bank'}: ${n(cash.amount)}`,
    chain,
  ].join('\n');
}

/** Web Share when the phone has it, otherwise copy to the clipboard. Returns what happened. */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'none'> {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return 'shared'; }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'none';
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'none'; }
}
