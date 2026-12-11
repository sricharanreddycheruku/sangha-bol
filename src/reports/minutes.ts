import { absentUnpaid, cashView, countGap, inMeeting, isFlat, loanRate, type Group, type Lang, type MeetingView, type TurnValues } from '../ledger';
import { inr, purposeName, t } from '../i18n';
import { isExtra } from '../lang';
import { rt } from './strings';
import { ui } from '../app/uiStrings';
import { receiptCode } from './receipts';
import { vs } from '../features/voiceStrings';
import { ev, hhmm } from '../features/eventStrings';
import { gs } from '../features/groupStrings';

const dash = '-';

/** Resolution-book text for one meeting, one line per point; a locked meeting ends with its seal code. */
export function minutes(g: Group, M: MeetingView, lang: Lang, chainOk = true, seal = ''): string {
  const body = minutesBody(g, M, lang, chainOk);
  return seal ? body + '\n' + ui('sealSay', lang, { code: seal }) : body;
}

function minutesBody(g: Group, M: MeetingView, lang: Lang, chainOk: boolean): string {
  const name = (id: string | null) => g.members.find((m) => m.id === id)?.name ?? '?';
  const ids = (s: 'present' | 'absent') => Object.entries(M.attendance).filter(([, v]) => v === s).map(([id]) => name(id));
  // came after the roll call or went home early: the time goes beside her name
  const tag = (id: string) => (M.late?.[id] ? ` (${ev('lateTag', lang, { time: hhmm(M.late[id]) })})` : '') + (M.left?.[id] ? ` (${ev('leftTag', lang, { time: hhmm(M.left[id]) })})` : '');
  const present = Object.entries(M.attendance).filter(([, v]) => v === 'present').map(([id]) => name(id) + tag(id)), absent = ids('absent');
  const x = M.totals;
  const size = inMeeting(g, M).length;
  const given = M.loans.filter((e) => e.values.decision === 'given');
  const cash = cashView(x.cash);
  const n = (v: number) => '₹' + inr(v);
  const list = (a: string[]) => a.join(', ') || dash;
  const loan = (e: (typeof given)[number]) => {
    const amount = n(Number(e.values.amount)), months = Number(e.values.months), purpose = purposeName(String(e.values.purpose ?? ''), lang);
    const ob = Number(e.values.objections) || 0;
    const p = (isFlat(g) ? `, ${gs('flatTag', lang)}` : '') + (purpose ? ` (${purpose})` : '') + (ob ? `, ${ui('objectMin', lang, { n: ob })}` : '');
    const rate = Number(((loanRate(e.values) ?? g.rate) * 100).toFixed(2));
    if (lang === 'te') return `${name(e.member)}: ${amount}, ${months} నెలలు, నెలకు ${rate}% వడ్డీ${p}`;
    if (lang === 'hi') return `${name(e.member)}: ${amount}, ${months} महीने, ${rate}% प्रति माह ब्याज${p}`;
    if (isExtra(lang)) return `${name(e.member)}: ${amount}, ${months} ${t('months', lang)}, ${t('interest', lang)} ${rate}%${p}`;
    return `${name(e.member)}: ${amount}, ${months} months, ${rate}% interest a month${p}`;
  };
  const loans = given.length ? given.map(loan).join('; ') : dash;
  const chain = rt(chainOk ? 'chainOk' : 'chainBad', lang);
  // the box count at close differed from the book: the gap and the reason the secretary gave
  const gap = countGap(M);
  const cashDiff = !gap ? [] : [`${rt('cashDiff', lang)} ${n(Math.abs(gap.diff))} ${rt(gap.diff < 0 ? 'cashShort' : 'cashExtra', lang)}${gap.reason ? ': ' + gap.reason : ''}`];

  const saidBy = saidByOf(g, M, lang);
  // any other business the secretary added at close, as she said it or tidied
  const notes = M.notes?.length ? [`${vs('aobMin', lang)}: ${M.notes.join('; ')}`] : [];
  // a member who left the group at this meeting, and what was paid to her (minus: what she paid in)
  const exits = M.exits && Object.keys(M.exits).length ? [`${ev('exitTitle', lang)}: ${Object.entries(M.exits).map(([id, p]) => `${name(id)} ${n(p)}`).join('; ')}`] : [];
  if (lang === 'te') return [
    `${g.name}: నెలవారీ మీటింగ్, ${M.date}`,
    `హాజరు ${x.present}/${size}: ${list(present)}`,
    `రానివారు: ${list(absent)}`,
    `పొదుపు ${n(x.savings)}, అసలు ${n(x.principal)}, వడ్డీ ${n(x.interest)}, జరిమానాలు ${n(x.fines)}`,
    `ఇచ్చిన అప్పులు: ${loans}`,
    ...exits,
    `${cash.withdraw ? 'బ్యాంకు నుంచి తీసింది' : 'బ్యాంకులో వేసింది'}: ${n(cash.amount)}`,
    ...cashDiff,
    ...saidBy,
    ...notes,
    chain,
  ].join('\n');
  if (lang === 'hi') return [
    `${g.name}: मासिक बैठक, ${M.date}`,
    `उपस्थित ${x.present}/${size}: ${list(present)}`,
    `अनुपस्थित: ${list(absent)}`,
    `बचत ${n(x.savings)}, मूलधन ${n(x.principal)}, ब्याज ${n(x.interest)}, जुर्माना ${n(x.fines)}`,
    `दिए गए कर्ज़: ${loans}`,
    ...exits,
    `${cash.withdraw ? 'बैंक से निकाला' : 'बैंक में जमा'}: ${n(cash.amount)}`,
    ...cashDiff,
    ...saidBy,
    ...notes,
    chain,
  ].join('\n');
  if (isExtra(lang)) return [
    `${g.name}: ${rt('minutes', lang)}, ${M.date}`,
    `${t('present', lang)} ${x.present}/${size}: ${list(present)}`,
    `${t('absent', lang)}: ${list(absent)}`,
    `${t('savings', lang)} ${n(x.savings)}, ${t('principal', lang)} ${n(x.principal)}, ${t('interest', lang)} ${n(x.interest)}, ${t('fines', lang)} ${n(x.fines)}`,
    `${t('loansGiven', lang)}: ${loans}`,
    ...exits,
    `${rt(cash.withdraw ? 'cashOut' : 'cashIn', lang)}: ${n(cash.amount)}`,
    ...saidBy,
    ...notes,
    chain,
  ].join('\n');
  return [
    `${g.name}: monthly meeting, ${M.date}`,
    `Present ${x.present} of ${size}: ${list(present)}`,
    `Absent: ${list(absent)}`,
    `Savings ${n(x.savings)}, principal ${n(x.principal)}, interest ${n(x.interest)}, fines ${n(x.fines)}`,
    `Loans given: ${loans}`,
    ...exits,
    `${cash.withdraw ? 'Cash withdrawn from bank' : 'Cash deposited in bank'}: ${n(cash.amount)}`,
    ...cashDiff,
    ...saidBy,
    ...notes,
    chain,
  ].join('\n');
}

/** Turns another member said for her ("Sita for Lakshmi"), as one minutes line; none: no line. */
export function saidByOf(g: Group, M: MeetingView, lang: Lang): string[] {
  const name = (id: string) => g.members.find((m) => m.id === id)?.name ?? '?';
  const pairs = Object.entries(M.turns).filter(([, e]) => typeof e.values.saidBy === 'string').map(([id, e]) => ui('saidByPair', lang, { by: name(String(e.values.saidBy)), for: name(id) }));
  return pairs.length ? [ui('saidByMin', lang, { list: pairs.join('; ') })] : [];
}

/** Members who paid less than due today, or were absent and did not pay. */
function shortNames(g: Group, M: MeetingView): string[] {
  const unpaid = new Set(absentUnpaid(M));
  const short = (id: string) => ((M.turns[id]?.values.flags ?? []) as string[]).some((f) => /short|missed/.test(f));
  return inMeeting(g, M).filter((m) => unpaid.has(m.id) || short(m.id)).map((m) => m.name);
}

/** Totals and the members who are short: what goes to WhatsApp when the full minutes are too long. */
export function shortMinutes(g: Group, M: MeetingView, lang: Lang, chainOk = true): string {
  const x = M.totals, cash = cashView(x.cash), n = (v: number) => '₹' + inr(v), size = inMeeting(g, M).length;
  const names = shortNames(g, M).join(', ') || dash;
  const ex = M.exits && Object.keys(M.exits).length ? [`${ev('exitTitle', lang)}: ${Object.entries(M.exits).map(([id, p]) => `${g.members.find((m) => m.id === id)?.name ?? '?'} ${n(p)}`).join('; ')}`] : [];
  const chain = rt(chainOk ? 'chainOk' : 'chainBad', lang);
  if (lang === 'te') return [`${g.name}: నెలవారీ మీటింగ్, ${M.date}`, `హాజరు ${x.present}/${size}`,
    `పొదుపు ${n(x.savings)}, అసలు ${n(x.principal)}, వడ్డీ ${n(x.interest)}, జరిమానాలు ${n(x.fines)}, అప్పులు ${n(x.loansGiven)}`,
    ...ex, `${cash.withdraw ? 'బ్యాంకు నుంచి తీసింది' : 'బ్యాంకులో వేసింది'}: ${n(cash.amount)}`, `తక్కువ కట్టినవారు, కట్టనివారు: ${names}`, chain].join('\n');
  if (lang === 'hi') return [`${g.name}: मासिक बैठक, ${M.date}`, `उपस्थित ${x.present}/${size}`,
    `बचत ${n(x.savings)}, मूलधन ${n(x.principal)}, ब्याज ${n(x.interest)}, जुर्माना ${n(x.fines)}, कर्ज़ ${n(x.loansGiven)}`,
    ...ex, `${cash.withdraw ? 'बैंक से निकाला' : 'बैंक में जमा'}: ${n(cash.amount)}`, `कम या बिना जमा: ${names}`, chain].join('\n');
  if (isExtra(lang)) return [`${g.name}: ${rt('minutes', lang)}, ${M.date}`, `${t('present', lang)} ${x.present}/${size}`,
    `${t('savings', lang)} ${n(x.savings)}, ${t('principal', lang)} ${n(x.principal)}, ${t('interest', lang)} ${n(x.interest)}, ${t('fines', lang)} ${n(x.fines)}, ${t('loansGiven', lang)} ${n(x.loansGiven)}`,
    ...ex, `${rt(cash.withdraw ? 'cashOut' : 'cashIn', lang)}: ${n(cash.amount)}`, `${rt('whoShort', lang)}: ${names}`, chain].join('\n');
  return [`${g.name}: monthly meeting, ${M.date}`, `Present ${x.present} of ${size}`,
    `Savings ${n(x.savings)}, principal ${n(x.principal)}, interest ${n(x.interest)}, fines ${n(x.fines)}, loans ${n(x.loansGiven)}`,
    ...ex, `${cash.withdraw ? 'Cash withdrawn from bank' : 'Cash deposited in bank'}: ${n(cash.amount)}`, `Paid short or not paid: ${names}`, chain].join('\n');
}

/** One member's payment in a meeting and its receipt code, or '' when she has no turn there. */
export function receiptLine(g: Group, M: MeetingView, id: string, lang: Lang): string {
  const e = M.turns[id];
  if (!e) return '';
  const v = e.values as unknown as TurnValues, n = (a: number) => '₹' + inr(a), code = receiptCode(e);
  const name = g.members.find((m) => m.id === id)?.name ?? '?';
  const by = typeof e.values.saidBy === 'string' ? '\n' + ui('saidByPair', lang, { by: g.members.find((m) => m.id === e.values.saidBy)?.name ?? '?', for: name }) : '';
  if (lang === 'te') return `${g.name}, ${M.date}\n${name}: పొదుపు ${n(v.savings)}, అసలు ${n(v.principal)}, వడ్డీ ${n(v.interest)}, జరిమానా ${n(v.fine)}${by}\nరసీదు కోడ్: ${code}`;
  if (lang === 'hi') return `${g.name}, ${M.date}\n${name}: बचत ${n(v.savings)}, मूलधन ${n(v.principal)}, ब्याज ${n(v.interest)}, जुर्माना ${n(v.fine)}${by}\nरसीद कोड: ${code}`;
  if (isExtra(lang)) return `${g.name}, ${M.date}\n${name}: ${t('savings', lang)} ${n(v.savings)}, ${t('principal', lang)} ${n(v.principal)}, ${t('interest', lang)} ${n(v.interest)}, ${t('fine', lang)} ${n(v.fine)}${by}\n${rt('colReceipt', lang)}: ${code}`;
  return `${g.name}, ${M.date}\n${name}: savings ${n(v.savings)}, principal ${n(v.principal)}, interest ${n(v.interest)}, fine ${n(v.fine)}${by}\nReceipt code: ${code}`;
}

export const WA = 'https://wa.me/?text=';
/** Longest encoded text we put in a wa.me link; long links fail on some phones. */
export const WA_MAX = 1500;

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
