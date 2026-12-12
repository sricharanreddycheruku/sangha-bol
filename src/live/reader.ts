import { hasUnsafeAmount, normalise, parseUtterance, sumNumber, tokenize, type Tok } from '../parser';
import { capsKnown, sarvamUp } from '../sarvam';
import { expectedFor, withoutTodayLoans } from '../ledger';
import { readerWords } from './understand';
import type { LiveState, Reader, Reading } from './types';

function readerContext(state: LiveState) {
  const members = state.group.members.map((member) => member.name);
  const currentMember = state.group.members.find((member) => member.id === state.current);
  const memberState = state.current ? state.members[state.current] : undefined;
  // Keep the dues from before today's payment when correcting an earlier turn.
  const due = currentMember && memberState
    ? state.meeting.turns[currentMember.id]?.values.expected ?? expectedFor(state.group, withoutTodayLoans(memberState, state.meeting.loans, currentMember.id))
    : null;
  const a = state.ask;
  const pending = a?.kind === 'which' ? { kind: a.kind, names: a.names }
    : a && 'member' in a ? {
      ...(a.kind === 'amount' ? { kind: a.kind, values: a.values, why: a.why } : a),
      member: state.group.members.find(m => m.id === a.member)?.name ?? null,
    } : a;
  return { members, current: currentMember?.name ?? null, pending, due };
}

// Count a whole spoken figure once. "Five hundred" is evidence for 500, never for 5.
function figures(text: string) {
  const values = new Set<number>();
  const fuzzy = new WeakSet<Tok>();
  // Two separate digit strings are not a new amount made by adding them.
  const tokens = tokenize(text.replace(/(\d) (?=\d)/g, '$1 , '), fuzzy);
  let run: Tok[] = [];
  const finish = () => {
    if (run.length && !run.some(t => fuzzy.has(t))) values.add(sumNumber(run));
    run = [];
  };
  for (const t of tokens) {
    if (t.t === 'num' || t.t === 'mult') run.push(t);
    else finish();
  }
  finish();
  return values;
}

function valid(r: Reading, members: string[], text: string): boolean {
  const only = (v: object, keys: string[]) => Object.keys(v).every(k => keys.includes(k));
  const named = (name: string) => members.includes(name);
  const distinct = (names: string[]) => names.length > 0 && names.every(named) && new Set(names).size === names.length;
  if (r.kind === 'attendance') {
    const { present = [], absent = [], late = false } = r;
    return only(r, ['kind', 'present', 'absent', 'late']) && Array.isArray(present) && Array.isArray(absent)
      && typeof late === 'boolean' && (!late || !absent.length) && (present.length === 1 && present[0] === '*'
        ? !absent.length || distinct(absent) : distinct([...present, ...absent]));
  }
  if (r.kind === 'due' || r.kind === 'balance') return only(r, ['kind', 'member']) && (r.member === undefined || named(r.member));
  if (r.kind === 'chat') return only(r, ['kind', 'unknown']) && (r.unknown === undefined ||
    (typeof r.unknown === 'string' && r.unknown.length <= 60 && !named(r.unknown) && /^[\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+){0,2}$/u.test(r.unknown)));
  if (r.kind !== 'payment' && r.kind !== 'loan') {
    return only(r, ['kind']) && ['collected', 'left', 'undo', 'close', 'yes', 'no'].includes(r.kind);
  }
  const parsed = parseUtterance(text);
  // The field parser sees repeated labels for different payers as a conflict.
  if (r.kind === 'payment' && r.payments.length > 1) parsed.doubt = parsed.doubt.filter(d => d !== 'conflicting-amount');
  if (hasUnsafeAmount(parsed)) return false;
  const spoken = figures(text);
  const heard = (n: number) => Number.isInteger(n) && n >= 0 && n <= 200000 && spoken.has(n);
  if (r.kind === 'loan') {
    const l = r.loan;
    return only(r, ['kind', 'loan']) && only(l, ['member', 'amount', 'months', 'purpose']) && named(l.member)
      && (l.amount === null || (heard(l.amount) && l.amount > 0))
      && (l.months === null || (heard(l.months) && l.months >= 1 && l.months <= 120))
      && typeof l.purpose === 'string' && l.purpose.length <= 120 && !/[\r\n]/.test(l.purpose)
      && [...figures(normalise(l.purpose))].every(heard);
  }
  return only(r, ['kind', 'payments']) && Array.isArray(r.payments) && distinct(r.payments.map(p => p.member))
    && r.payments.every(p => {
      if (!only(p, ['member', 'all', 'savings', 'instalment', 'interest', 'fine', 'unlabelled'])) return false;
      const fields = Object.entries(p).filter(([k]) => k !== 'member');
      if ('all' in p) return fields.length === 1 && p.all === true;
      return fields.length > 0 && (fields.length === 1 || !('unlabelled' in p)) && fields.every(([, n]) => heard(n));
    });
}

export function checkedReader(read: Reader): Reader {
  return async (heard, state, signal) => {
    const text = heard.alts[0]?.trim();
    if (!text || text.length > 400 || signal.aborted) return null;
    const controller = new AbortController();
    const stop = () => controller.abort();
    const timer = setTimeout(stop, 2500);
    signal.addEventListener('abort', stop, { once: true });
    try {
      const cancelled = new Promise<null>(resolve => controller.signal.addEventListener('abort', () => resolve(null), { once: true }));
      const result = await Promise.race([cancelled, read(heard, state, controller.signal)]);
      if (!result || controller.signal.aborted) return null;
      return valid(result, state.group.members.map(m => m.name), readerWords(state, text)) ? result : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  };
}

export const readSentence = checkedReader(async (heard, state, signal) => {
  if (globalThis.navigator?.onLine === false || (capsKnown() && !sarvamUp('parse'))) return null;
  const response = await fetch('/api/meeting', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Soft-Errors': '1' },
    body: JSON.stringify({ text: heard.alts[0].trim(), ...readerContext(state), lang: state.lang }), signal,
  });
  return response.ok && !signal.aborted ? response.json() : null;
});
