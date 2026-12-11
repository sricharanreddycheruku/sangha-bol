import { isFlat, replay, type Entry, type Group, type Lang, type MeetingView } from '../ledger';
import { inr, t, type LabelKey } from '../i18n';
import { bi, ps, type PKey } from '../features/printStrings';
import { ev } from '../features/eventStrings';
import { bankFacts, exitLines } from '../features/BankView';
import { fs, say } from '../features/strings';
import { rt } from './strings';
import { minutes } from './minutes';
import { lokosRows } from './lokos';
import { receiptCode, sealCode } from './receipts';
import { memberStatement } from './member-statement.mjs';
import { gs } from '../features/groupStrings';
import { fmtPct } from '../app/setup';

export type Block =
  | { type: 'table'; head: string[]; rows: string[][]; foot?: string[] }
  | { type: 'text'; heading?: string; lines: string[] };

/** One printable A4 document: what the print view draws and what the tests read. */
export interface PrintDoc {
  kind: 'minutes' | 'passbook' | 'bank' | 'lokos';
  title: string;
  meta: [string, string][];
  blocks: Block[];
  code: string;
  note?: string;
}

const n = (v: number) => (v ? inr(v) : '-');
const P = (k: PKey, lang: Lang) => bi(ps(k, lang), ps(k, 'en'), lang);
const L = (k: LabelKey, lang: Lang) => bi(t(k, lang), t(k, 'en'), lang);
const attWord = (a: string, lang: Lang) => (a === 'present' ? t('present', lang) : a === 'absent' ? t('absent', lang) : '-');

const meetingNo = (all: MeetingView[], M: MeetingView) => all.findIndex((x) => x.id === M.id) + 1;

function memberTable(g: Group, M: MeetingView, lang: Lang): Block {
  const rows = lokosRows(g, M);
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + f(r), 0);
  const head = [P('member', lang), P('attendance', lang), L('savings', lang), P('loanRepaid', lang), L('interest', lang), L('fine', lang), P('newLoan', lang)];
  return {
    type: 'table', head: ['#', ...head],
    rows: rows.map((r, i) => [String(i + 1), r.name, attWord(r.attendance, lang), n(r.savings), n(r.repaid), n(r.interest), n(r.penalty), n(r.newLoan)]),
    foot: ['', P('total', lang), '', n(sum((r) => r.savings)), n(sum((r) => r.repaid)), n(sum((r) => r.interest)), n(sum((r) => r.penalty)), n(sum((r) => r.newLoan))],
  };
}

const header = (g: Group, M: MeetingView, all: MeetingView[], lang: Lang): [string, string][] => [
  [P('date', lang), M.date], [P('meetingNo', lang), String(meetingNo(all, M))],
];

export function minutesDoc(g: Group, log: Entry[], M: MeetingView, lang: Lang, chainOk: boolean): PrintDoc {
  const all = replay(g, log).meetings;
  const seal = M.locked ? sealCode(log, M.id) : '';
  return {
    kind: 'minutes', title: bi(rt('minutes', lang), rt('minutes', 'en'), lang), meta: [[P('group', lang), g.name], ...header(g, M, all, lang)],
    blocks: [memberTable(g, M, lang), { type: 'text', heading: bi(rt('minutes', lang), rt('minutes', 'en'), lang), lines: minutes(g, M, lang, chainOk, seal).split('\n') }],
    code: seal || '-',
  };
}

export function lokosDoc(g: Group, log: Entry[], M: MeetingView, lang: Lang): PrintDoc {
  const all = replay(g, log).meetings;
  return {
    kind: 'lokos', title: P('lokosSheet', lang), meta: [[P('group', lang), g.name], ...header(g, M, all, lang)],
    blocks: [memberTable(g, M, lang)], code: M.locked ? sealCode(log, M.id) || '-' : '-', note: ps('lokosNote', lang),
  };
}

export function passbookDoc(g: Group, log: Entry[], memberId: string, lang: Lang): PrintDoc | null {
  const { members } = replay(g, log);
  const m = g.members.find((x) => x.id === memberId);
  const s = members[memberId];
  const st = m && s ? memberStatement(g, log, memberId, s) : null;
  if (!m || !st) return null;
  const rows = st.rows.filter((r) => r.kind !== 'loan' || r.loanGiven > 0).map((r) => r.kind === 'loan'
    ? [r.date, `${t('pbLoanGiven', lang)} ${inr(r.loanGiven)} · ${r.months} ${t('months', lang)}`, '', '', '', n(r.loanBalance), n(r.savingsBalance)]
    : r.kind === 'exit' ? [r.date, `${ev('exitTag', lang)} · ₹${inr(r.payout ?? 0)}`, '', '', '', n(0), n(0)]
    : [r.date, n(r.savings), n(r.principalRecorded), n(r.interest), n(r.fine), n(r.loanBalance), n(r.savingsBalance)]);
  return {
    kind: 'passbook', title: L('passbook', lang), meta: [[P('group', lang), g.name], [P('member', lang), m.name]],
    blocks: [{
      type: 'table', head: [P('date', lang), L('savings', lang), P('loanRepaid', lang), L('interest', lang), L('fine', lang), L('loanLeft', lang), L('pbBalance', lang)],
      rows: [[L('pbOpening', lang), '', '', '', '', n(st.openingLoan), n(st.openingSavings)], ...rows],
      foot: [P('total', lang), n(st.totals.savings), n(st.totals.principalRecorded), n(st.totals.interest), n(st.totals.fine), n(st.closingLoan), n(st.closingSavings)],
    }],
    code: st.sourceHead ? receiptCode({ hash: st.sourceHead }) : '-',
  };
}

export function bankDoc(g: Group, log: Entry[], chainOk: boolean, lang: Lang, date: string): PrintDoc {
  const f = bankFacts(g, log, chainOk, date);
  const s = (k: 'savings' | 'loan') => f.rows.reduce((a, r) => a + r[k], 0);
  return {
    kind: 'bank', title: P('bankSheet', lang), meta: [[P('group', lang), g.name], [P('date', lang), date], [L('members', lang), String(f.members)], ...(isFlat(g) ? [[gs('intMethod', lang), `${gs('intFlat', lang)}, ${fmtPct(g.rate)}%`] as [string, string]] : [])],
    blocks: [
      { type: 'table', head: ['#', P('member', lang), L('savings', lang), L('loanLeft', lang), say(fs.bv.missed, lang)], rows: f.rows.map((r, i) => [String(i + 1), r.name, n(r.savings), n(r.loan), r.missed ? String(r.missed) : '-']), foot: ['', P('total', lang), n(s('savings')), n(s('loan')), ''] },
      { type: 'table', head: [P('date', lang), L('present', lang), L('savings', lang), say(fs.bv.collected, lang)], rows: f.last.map((m) => [m.date + (m.locked ? '' : ' ...'), `${m.present}/${m.size}`, n(m.savings), n(m.collected)]) },
      { type: 'text', lines: [...exitLines(f.last, lang), `${rt(chainOk ? 'chainOk' : 'chainBad', lang)}`, `${say(fs.pTitle, lang)} ${f.ready.passed}/${f.ready.total}`] },
    ],
    code: log.length ? receiptCode(log[log.length - 1]) : '-',
  };
}
