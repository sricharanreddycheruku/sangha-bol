import { loanOk, type Entry, type Group } from './ledger';

export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => typeof v === 'string';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
export const money = (v: unknown) => num(v) && (v as number) >= 0;

/** One check for a group setup, used by the setup screen and by restore: no negative money, unique member ids. */
const LANG_CODES = ['te', 'hi', 'en', 'bn', 'mr', 'ta', 'kn', 'od', 'ml', 'gu'];

export function goodGroup(g: unknown): g is Group {
  if (!isObj(g) || !str(g.name) || !LANG_CODES.includes(g.lang as string)) return false;
  if (!money(g.savingsAmount) || !money(g.rate) || !money(g.absenceFine) || !Array.isArray(g.members)) return false;
  // optional contact details: phones by member id, and the next bank instalment
  if (g.phones !== undefined && (!isObj(g.phones) || !Object.values(g.phones).every(str))) return false;
  if (g.bankDue != null && (!isObj(g.bankDue) || !str(g.bankDue.date) || !money(g.bankDue.amount))) return false;
  if (g.upi !== undefined && !str(g.upi)) return false;
  // loan quorum as a percent of members; unset means two thirds
  if (g.quorum !== undefined && (!num(g.quorum) || (g.quorum as number) <= 0 || (g.quorum as number) > 100)) return false;
  // interest method: only 'flat' is ever stored; unset is reducing balance
  if (g.interest !== undefined && g.interest !== 'flat') return false;
  const ids = new Set<string>();
  return g.members.every((m) => {
    if (!isObj(m) || !str(m.id) || !str(m.name) || !str(m.code) || ids.has(m.id)) return false;
    ids.add(m.id);
    return money(m.openingSavings) && money(m.openingLoan) && money(m.instalment);
  });
}

export const ENTRY_TYPES = ['start', 'attendance', 'turn', 'loan', 'close', 'exit'];

/** Numbers in an entry must be usable: money not negative, a loan with an amount and at least a month. */
export function goodValues(e: Entry, ids: Set<string>): boolean {
  if (e.member !== null && !ids.has(e.member)) return false;
  const v = e.values;
  if (e.type === 'turn') return ['savings', 'principal', 'interest', 'fine'].every((k) => money(v[k])) && (v.applied === undefined || money(v.applied));
  if (e.type === 'loan') return loanOk(Number(v.amount), Number(v.months)) && typeof v.amount === 'number' && typeof v.months === 'number'
    && (v.rate === undefined || (typeof v.rate === 'number' && v.rate >= 0 && v.rate < 1));
  if (e.type === 'attendance') return (v.status === 'present' || v.status === 'absent' || v.status === 'unmarked')
    && (v.event === undefined || (v.status === 'present' && (v.event === 'late' || v.event === 'left')));
  if (e.type === 'exit') return e.member !== null && money(v.savings) && money(v.loan) && num(v.payout) && v.payout === (v.savings as number) - (v.loan as number);
  if (e.type === 'close') return v.bank === undefined || money(v.bank);
  if (e.type === 'start') return str(v.date);
  return true;
}

export function goodEntry(e: unknown): e is Entry {
  return isObj(e) && str(e.id) && Number.isSafeInteger(e.seq) && (e.seq as number) >= 0 && str(e.meetingId) && str(e.time) && ENTRY_TYPES.includes(e.type as string)
    && (e.member === null || str(e.member)) && isObj(e.values) && Array.isArray(e.alternatives) && e.alternatives.every(str)
    && str(e.chosenText) && (e.mode === 'voice' || e.mode === 'keypad') && (e.corrects === null || str(e.corrects))
    && str(e.prevHash) && str(e.hash);
}
