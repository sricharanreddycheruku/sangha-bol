// What was said, and what to do about it. A pure function: no clock, storage, network or screen.
// Money is saved only when the sentence is clear; anything doubtful becomes one short question.
import type { Entry, Expected, Group, TurnValues } from '../ledger';
import { activeMembers, appliedOf, canGiveLoan, dueValues, expectedFor, isHere, meetingGaps, outOfRange, owedOf, withoutTodayLoans, type MemberState } from '../ledger';
import { hasQuorum, isLeader } from '../loanRules';
import {
  chooseAlternative, hasCmd, hasUnsafeAmount, isLoanRequest, knownWord, lev, matchName, normalise, parseLoanRequest,
  parseMonths, parseUtterance, phon, tokenize, transliterate, withoutName, type Field, type Parsed,
} from '../parser';
import { isRollWord, parseArrival, parseBulkRoll } from '../rollcall';
import {
  amountsOf, applyUtterance, asksDue, awayKind, bigOf, foldDoubts, loanEdit, noneOf, saysAllPaid, saysNo, suspectOf,
  type ChipRef,
} from '../screens/turnLogic';
import type { Texts } from '../lang';
import type { Act, Ask, Heard, LiveState, ReadPayment, Reading, Understand, Understood } from './types';
import { FIELD_WORDS, line } from './words';

type Key = keyof TurnValues;
type Say = Texts | null;
const KEYS: Key[] = ['savings', 'principal', 'interest', 'fine'];
const FIELD_OF: Record<Exclude<Field, 'loan'>, Key> = { savings: 'savings', instalment: 'principal', interest: 'interest', fine: 'fine' };
const CHIPS: ChipRef[] = [
  { f: 'savings', pf: 'savings' }, { f: 'principal', pf: 'instalment' }, { f: 'interest', pf: 'interest' }, { f: 'fine', pf: 'fine' },
];
const inr = (n: number) => n.toLocaleString('en-IN');
const total = (v: TurnValues) => v.savings + v.principal + v.interest + v.fine;
const sameValues = (a: TurnValues, b: TurnValues) => KEYS.every((k) => a[k] === b[k]);

// words that carry no meaning for the book: fillers, honorifics and the verb "paid"
const FILLER = new Set(('uh um umm uhh hmm hm ah aah oh ok okay so and also then now today well yes yeah haan haa arre are arey ante ayyo sare nuvvu ' +
  'all everything full sab sabhi sabne sabkuch total motham mottam rupaye rupees rupee aur ' +
  'a an the is was are were to of for in on at it this that she her he his has had have been did does do ' +
  'my mine our ours their they them me we you your yours s sister both only just garu gaaru ji amma akka didi bai anna aunty madam mam ' +
  'paid pay pays gave give gives giving given deposited deposit kattindi kattaru kattesindi kattesaru katti ichindi icharu ichcharu ichesaru ' +
  'diya diye di de jama kiya kar kari cheyyi cheppu please sir ne ke ki ko hai tha the ' +
  'ఆ అవును సరే అంతే మాత్రమే గారు అమ్మ అక్క అక్కా కూడా ఈరోజు ఇవాళ కట్టింది కట్టారు ఇచ్చింది ఇచ్చారు ఇస్తోంది ఇస్తుంది కడుతోంది కట్టేసింది కట్టేశారు అన్నీ మొత్తం ' +
  'हाँ हां है हैं रही हूँ आज भी के में दिए सिर्फ केवल जी दीदी दिया दिये दे दिया दिया दी दे जमा किया ने को का की सब सभी सबने सबकुछ पूरा').split(' '));

interface C {
  s: LiveState;
  g: Group;
  names: string[];
  idOf: Record<string, string>;
  nameOf: Record<string, string>;
}

const ctx = (s: LiveState): C => {
  const names = s.group.members.map((m) => m.name);
  const idOf: Record<string, string> = {};
  const nameOf: Record<string, string> = {};
  for (const m of s.group.members) { idOf[m.name] = m.id; nameOf[m.id] = m.name; }
  return { s, g: s.group, names, idOf, nameOf };
};

const out = (C: C, o: Partial<Understood> = {}): Understood =>
  ({ acts: [], ask: C.s.ask, current: C.s.current, say: null, ignored: false, ...o });
const ignore = (C: C): Understood => out(C, { ignored: true });

// ---------- names ----------

const key = (w: string) => phon(/[a-z]/.test(w) ? w : transliterate(w));
const SUFFIX = ['ki', 'ku', 'ko', 'ne', 'ni', 'ke', 'ka', 'ga', 'కి', 'కు', 'ను', 'ని', 'కో', 'को', 'ने', 'की', 'का'];

/** True when the word is the name itself, not just something that sounds a little like it. */
function strong(word: string, name: string): boolean {
  const parts = normalise(name).split(' ').filter(Boolean).map(key);
  const tries = [word, ...SUFFIX.filter((x) => word.length > x.length + 2 && word.endsWith(x)).map((x) => word.slice(0, -x.length))];
  return tries.some((w) => {
    const wk = key(w);
    // English names ending in -ary are often written with an e or ai vowel and a final i.
    if (/[\p{Script=Telugu}\p{Script=Devanagari}]/u.test(w) && parts.includes(wk.replace(/(?:ai|e)ri$/, 'ary'))) return true;
    return !!wk && parts.some((pk) => pk === wk || (pk.length >= 5 && wk.length >= 5 && lev(pk, wk) <= 1));
  });
}

interface Hit { i: number; name: string | null; close: string[]; strong: boolean }

/** Everyday words that sound like a name ("meri" = my, sounds like Mary). */
const SMALL_WORDS = new Set(['record', 'write', 'mark', 'enter', 'चुका', 'चुकी', 'कर', 'पैसा', 'मेरी', 'मेरा', 'मेरे', 'तेरी', 'हमारी', 'meri', 'mera', 'mere', 'teri', 'hamari']);

/** Every word that is, or may be, a member's name. */
function scan(text: string, C: C, includeShort = false): Hit[] {
  const words = normalise(text).split(' ').filter((w) => w && w !== ',');
  const hits: Hit[] = [];
  const moneyTalk = /\d/.test(text) || MONEY_WORD.test(text);
  words.forEach((w, i) => {
    if (/\d/.test(w) || FILLER.has(w) || SMALL_WORDS.has(w) || ((knownWord(w) || isRollWord(w)) && !C.names.some((n) => normalise(n).split(' ').includes(w)))) return;
    const r = matchName(w, C.names);
    // very short words that only sound like a name are small talk unless money is being said
    const shy = !includeShort && w.length <= 3 && !moneyTalk;
    if (r.ambiguous) { if (!shy) hits.push({ i, name: null, close: r.close, strong: false }); }
    else if (r.best) {
      const st = strong(w, r.best);
      if (st || !shy) hits.push({ i, name: r.best, close: [], strong: st });
    }
  });
  return hits;
}

const distinct = (hits: Hit[]) => [...new Set(hits.filter((h) => h.name).map((h) => h.name as string))];

/** The sentence without member names: a name can sound like a number word ("Fathima" is not 25). */
function clean(text: string, C: C, keepPauses = false): string {
  const at = new Set(scan(text, C).map(h => h.i));
  let i = 0;
  return normalise(text).split(' ').filter(w => w === ',' ? keepPauses : !at.has(i++)).join(' ');
}

// ---------- one reading of the sentence ----------

interface Money {
  p: Parsed;
  text: string;
  /** amounts said with a field word, as saved fields */
  H: Partial<TurnValues>;
  loose: number[];
  fixes: { from: number; to: number; field?: Field }[];
  all: boolean;
  doubt: boolean;
  /** words left over that mean nothing for the book */
  extra: string[];
  money: boolean;
}

function extraWords(p: Parsed, C: C): string[] {
  return p.words.filter((w) => {
    if (FILLER.has(w) || JOIN.has(w)) return false;
    if (knownWord(w)) return false;
    const r = matchName(w, C.names);
    return !(r.best || r.ambiguous);
  });
}

const FULL_WORDS = new Set('amount whole dues due owes owed month monthly ఈ నెలది అంతా తన లెక్క చెల్లించింది చెల్లించారు इस अपना हिसाब रकम पैसा पूरी चुकाया'.split(' '));

function fullPayment(text: string, p: Parsed): boolean {
  if (p.loose.length || p.corrections.length || Object.keys(p.fields).length || p.doubt.length || p.cmds.includes('no')) return false;
  const n = normalise(text);
  return saysAllPaid(text, p) || (/\b(?:all|everything|full|whole|motham|mottam)\b|మొత్తం|అన్నీ|అంతా|पूरा|पूरी/.test(n)
    && (PAYMENT_ACTION.test(n) || /చెల్లించింది|చెల్లించారు|కట్టేసింది|दिए|चुकाया/.test(n)));
}

// Keep the number adjacent to its field for the shared amount parser.
function paymentText(text: string, C: C): string {
  return clean(text, C, true)
    .replace(/\b(?:will give(?=[^,]*\bnow\b)|gives|giving)\b/g, 'gave')
    .replace(/\bnow (?=(?:for |towards? )?(?:the )?(?:savings?|instal+ment|interest|fine|principal)\b)/g, '')
    .replace(/\b(?:for|towards?) (?:the )?loan\b/g, 'instalment')
    .replace(/\b(?:for|in|towards?) (?:the )?(?=savings?\b|instal+ments?\b|interest\b|principal\b|fine\b)/g, '')
    .replace(/(?:^| )बस (?=[^,]*(?:बचत|किस्त|ब्याज|जुर्माना))/g, ' ')
    .replace(/(बचत|किस्त|ब्याज|जुर्माना|सेविंग्स) में(?= |$)/g, '$1');
}

// A speaker can switch from "interest thirty" to "200 instalment" within one turn.
// Only join clauses if each independently accounts for all its amounts and fields.
function parsePayment(text: string, C: C): Parsed {
  const words = paymentText(text, C);
  const p = parseUtterance(words);
  // A leading correction word otherwise blocks amount-first labels.
  if (p.cmds.includes('no') && p.loose.length === 1 && p.doubt.includes('unresolved') && !hasUnsafeAmount(p)) {
    const corrected = parseUtterance(words.replace(/^(?:no|नहीं|కాదు|kaadu|nahi)(?: ,)* /, ''));
    if (!corrected.doubt.length && !corrected.loose.length && Object.keys(corrected.fields).length === 1) return corrected;
  }
  if (hasUnsafeAmount(p) || p.corrections.length || p.cmds.includes('no')) return p;
  if (!p.doubt.includes('unresolved') && !p.loose.length) return p;
  const parts = words.split(/(?:^| )(?:,|and|aur|और|మరియు|ఇంకా|అండ్)(?= |$)/).map(w => w.trim()).filter(Boolean);
  if (parts.length === 1 && p.doubt.includes('unresolved')) {
    const ws = parts[0].split(' ');
    const field = (w: string) => tokenize(w).some(t => t.t === 'field');
    const cut = ws.findIndex((w, i) => i > 0 && field(w) && field(ws[i - 1]));
    if (cut > 0) parts.splice(0, 1, ws.slice(0, cut).join(' '), ws.slice(cut).join(' '));
  }
  if (parts.length < 2) return p;
  const fields: Parsed['fields'] = {};
  for (const part of parts) {
    const q = parseUtterance(part);
    if (q.doubt.length || q.loose.length || q.corrections.length || !Object.keys(q.fields).length) return p;
    if (Object.keys(q.fields).some(f => f in fields || f === 'loan')) return p;
    Object.assign(fields, q.fields);
  }
  return { ...p, fields, loose: [], doubt: p.doubt.filter(d => d !== 'unresolved') };
}

function moneyOf(text: string, C: C, name: string | null, altsDoubt: boolean): Money {
  const p = parsePayment(text, C);
  const H: Partial<TurnValues> = {};
  for (const [f, v] of Object.entries(p.fields) as [Field, number][]) if (f !== 'loan') H[FIELD_OF[f]] = v;
  const none = noneOf(name ? withoutName(text, name) : text);
  if (none) for (const [f, v] of Object.entries(none) as [Field, number][]) if (f !== 'loan') H[FIELD_OF[f]] = v;
  const all = fullPayment(text, p);
  const doubt = p.doubt.length > 0 || hasUnsafeAmount(p) || altsDoubt;
  // "ten months", "12 percent": a number with a unit that is not rupees is never a payment
  const unit = p.cmds.some((c) => c === 'months' || c === 'year' || c === 'percent');
  const loose = unit ? [] : p.loose;
  const money = Object.keys(H).length > 0 || loose.length > 0 || p.corrections.length > 0 || all;
  return { p, text, H, loose, fixes: p.corrections, all, doubt, extra: extraWords(p, C).filter(w => !all || !FULL_WORDS.has(w)), money };
}

/** The alternatives disagree about what was paid: money must not be saved on a coin toss. */
function altsDisagree(alts: string[], C: C, ambiguous: string | null): boolean {
  if (ambiguous === 'amount') return true;
  if (alts.length < 2) return false;
  const sig = (a: string) => {
    const p = parsePayment(a, C);
    const all = fullPayment(a, p);
    if (!Object.keys(p.fields).length && !p.loose.length && !p.corrections.length && !all) return null;
    return JSON.stringify([Object.entries(p.fields).sort(), p.loose, p.corrections.map((c) => [c.from, c.to]), all]);
  };
  const sigs = alts.map(sig).filter((x): x is string => x !== null);
  if (sigs.length < 2) return false;
  const first = sigs[0];
  const differing = sigs.filter((x) => x !== first).length;
  return differing / sigs.length >= 0.2 && C.names.length > 0;
}

// ---------- the member's money ----------

function before(C: C, id: string): { st: MemberState; exp: Expected; owed: number } {
  const st0 = C.s.members[id];
  const done = C.s.meeting.turns[id];
  let st = st0;
  if (done) {
    const v = amountsOf(done.values);
    st = { ...st0, savingsTotal: st0.savingsTotal - v.savings, loanOutstanding: st0.loanOutstanding + appliedOf(done.values) };
  }
  st = withoutTodayLoans(st, C.s.meeting.loans, id);
  return { st, exp: expectedFor(C.g, st), owed: owedOf(st) };
}

const expF = (e: Expected): Partial<Record<Field, number>> => ({ savings: e.savings, instalment: e.instalment, interest: e.interest, fine: e.fine });

interface Plan { acts: Act[]; ask: Ask | null; say: Say }

function marksFor(C: C, id: string): Act[] {
  const a = C.s.meeting.attendance[id];
  if (a === 'present') return [];
  return [{ do: 'mark', present: [id], absent: [], ...(a === 'absent' ? { event: 'late' as const } : {}) }];
}

function askText(C: C, id: string, v: TurnValues, why: string[], owed: number): Texts {
  const name = C.nameOf[id];
  const pick = why.find((w) => w.startsWith('pick:'));
  if (pick) return line('whichField', { name, n: inr(Number(pick.slice(5))) });
  if (why.includes('undone')) return line('howMuch', { name });
  const keys = why.filter((w): w is Key => (KEYS as string[]).includes(w));
  if (keys.length === 1 && !why.includes('unsure') && !why.includes('overpay')) return line('sure', { name, field: FIELD_WORDS[keys[0]], n: inr(v[keys[0]]) });
  if (why.includes('overpay')) return line('owes', { name, heard: inr(v.principal), n: inr(owed) });
  return line('sureAll', { name, n: inr(total(v)) });
}

// Only change spoken fields, starting with today's saved amounts or a pending answer.
function planPay(C: C, id: string, H: Partial<TurnValues>, o: { base?: TurnValues; doubt?: boolean; confirmed?: boolean; extraWhy?: string[] } = {}): Plan {
  const kind = awayKind(C.s.meeting, id, !!C.s.members[id]?.exited);
  if (kind === 'gone') return { acts: [], ask: null, say: line('gone', { name: C.nameOf[id] }) };
  const { exp, owed } = before(C, id);
  const done = C.s.meeting.turns[id];
  const base = o.base ?? (done ? amountsOf(done.values) : { savings: 0, principal: 0, interest: 0, fine: 0 });
  const v0: TurnValues = { ...base, ...H };
  const fold = foldDoubts(v0, exp, owed);
  const e = expF(exp);
  const why: string[] = [...(o.extraWhy ?? [])];
  if (v0.principal > owed) why.push('overpay');
  for (const k of KEYS) {
    const f = CHIPS.find((c) => c.f === k)!.pf;
    const slip = suspectOf(f, v0[k], e) !== null && v0[k] > Number(e[f]);
    if (slip || bigOf(f, v0[k], e) || outOfRange(v0[k], Number(e[f]))) why.push(k);
  }
  if (o.doubt) why.push('unsure');
  const v = fold.v;
  if (why.length && !o.confirmed) {
    return { acts: [], ask: { kind: 'amount', member: id, values: v, why }, say: askText(C, id, v0, why, owed) };
  }
  if (done && sameValues(amountsOf(done.values), v)) return { acts: [], ask: null, say: line('already') };
  const name = C.nameOf[id];
  const left = Math.max(0, total(dueValues(exp)) - total(v));
  return {
    acts: [...marksFor(C, id), { do: 'pay', member: id, values: v, corrects: done?.id ?? null }],
    ask: null,
    say: left > 0
      ? line('savedLeft', { name, n: inr(total(v)), left: inr(left) })
      : line(done ? 'fixed' : 'saved', { name, n: inr(total(v)) }),
  };
}

/** Plan one member from a reading of the sentence. */
function planFrom(C: C, id: string, m: Pick<Money, 'fixes' | 'H' | 'loose' | 'all' | 'money' | 'doubt'>): Plan {
  const { exp } = before(C, id);
  const done = C.s.meeting.turns[id];
  const due = dueValues(exp);
  const base: TurnValues = done ? amountsOf(done.values) : { savings: 0, principal: 0, interest: 0, fine: 0 };
  // "Rani was 200, not 100": fix the field that held the old amount, on her saved turn
  if (m.fixes.length && done) {
    const r = applyUtterance({ ...amountsOf(done.values) }, {}, m.fixes, CHIPS);
    if (r.kind === 'ok') return planPay(C, id, r.h, { base: amountsOf(done.values), doubt: m.doubt });
    const to = m.fixes[0].to;
    if (r.kind === 'tie') return askPick(C, id, to, amountsOf(done.values));
    return askAgain(C, id, base);
  }
  const H: Partial<TurnValues> = m.all ? { ...due } : { ...m.H };
  let loose = m.loose.slice();
  if (m.fixes.length && !done) loose = [...loose, ...m.fixes.map((f) => f.to)];
  if (loose.length && (Object.keys(H).length || loose.length > 1)) {
    return askAgain(C, id, base);
  }
  if (!Object.keys(H).length && loose.length) {
    const n = loose[0];
    const allDue = total(due);
    const leftDue = KEYS.reduce((sum, k) => sum + Math.max(0, due[k] - base[k]), 0);
    if (n > 0 && (n === allDue || n === leftDue)) {
      Object.assign(H, due);
    } else {
      const fields = KEYS.filter((k) => due[k] > 0 && due[k] === n);
      if (fields.length !== 1) return askPick(C, id, n, base);
      H[fields[0]] = n;
    }
  }
  if (!Object.keys(H).length && !m.all && !m.money) {
    return askAgain(C, id, base);
  }
  return planPay(C, id, H, { base, doubt: m.doubt });
}

function repeatAmount(C: C, id: string): Understood {
  const done = C.s.meeting.turns[id];
  return asPlan(C, id, askAgain(C, id, done ? amountsOf(done.values) : { savings: 0, principal: 0, interest: 0, fine: 0 }));
}

function askAgain(C: C, id: string, base: TurnValues, field?: Key | null): Plan {
  const why = field ? ['repeat', field] : ['repeat'];
  return { acts: [], ask: { kind: 'amount', member: id, values: base, why }, say: line('howMuch', { name: C.nameOf[id] }) };
}

function askPick(C: C, id: string, n: number, base: TurnValues): Plan {
  return { acts: [], ask: { kind: 'amount', member: id, values: base, why: [`pick:${n}`] }, say: line('whichField', { name: C.nameOf[id], n: inr(n) }) };
}

// ---------- sentence kinds ----------

const CLOSE_RE = /\b(?:meeting|sabha|baithak|we are done|we re done|that is all|thats all)\b.{0,16}\b(?:over|done|finished|end|ended|khatam|khatm|band|mugisindi|ayipoyindi|aipoyindi|close|closed)\b|\b(?:close|end|finish)\b.{0,10}\bmeeting\b|(?:మీటింగ్|సమావేశం|సభ) (?:అయిపోయింది|ముగిసింది|ముగించు|ముగించండి|క్లోజ్)|(?:मीटिंग|बैठक) (?:खत्म|बंद|ख़त्म|समाप्त)/i;
const EXCEPT_RE = /\b(?:except|apart from|other than|excluding|but not|bina|chhod ?kar|chhod ?ke|tappa|thappa)\b|తప్ప|छोड़कर|को छोड़|के सिवा|सिवाय/i;
const ALL_RE = /\b(?:everyone|everybody|all of them|all|andaru|andaroo|andari|anni|sabhi|sab|sabne)\b|అందరూ|అందరు|అందరి|అన్నీ|सब|सभी|सबने|सारे/i;
const PAID_RE = /\b(?:paid|pay|payed|deposited|gave|gives|giving|will give now|kattaru|kattindi|kattesaru|kattesaaru|ichcharu|icharu|ichaaru|ichharu|ichesaru|diya|diye|dediya|bhara)\b|కట్టారు|కట్టింది|కట్టేశారు|ఇచ్చారు|ఇచ్చేశారు|दिया|दिये|दे दिया|दे दिए|भर दिया|जमा/i;
const WHO_LEFT_RE = /\b(?:who|whos|kaun|kon|evaru|evvaru)\b.{0,14}\b(?:left|baaki|baki|pending|remaining|not paid|hasn ?t paid|not yet|unpaid|migilaru|migilindi|migilina)\b|\b(?:left|baaki|baki|pending|remaining)\b.{0,10}\b(?:who|kaun|evaru)\b|మిగిలిన వాళ్ళు ఎవరు|ఎవ(?:రు|రెవరు) (?:ఇంకా )?(?:కట్టలేదు|కట్టాలి|చెల్లించలేదు|మిగిలారు)|किसने (?:अभी )?नहीं (?:दिया|भरा|चुकाया|जमा)|कौन (?:अभी )?नहीं (?:दे|भरा)|कौन रह गया|कौन बाकी|बाकी कौन/i;

function present(C: C): string[] {
  const M = C.s.meeting;
  return C.g.members.filter((m) => !C.s.members[m.id]?.exited && isHere(M, m.id)).map((m) => m.id);
}

const listNames = (C: C, ids: string[]) => ids.map((i) => C.nameOf[i]);

function closeAsk(C: C): Understood {
  const M = C.s.meeting;
  const gaps = meetingGaps(C.g, M, M.gone ?? []);
  const names = listNames(C, gaps.unpaid);
  const say = !names.length ? line('closeNone')
    : names.length <= 3 ? line('closeAsk', { names: names.join(', ') })
      : line('closeMore', { names: names.slice(0, 3).join(', '), n: names.length - 3 });
  return out(C, { ask: { kind: 'close' }, say });
}

function whoLeft(C: C): Understood {
  const M = C.s.meeting;
  const { unpaid, unmarked } = meetingGaps(C.g, M, M.gone ?? []);
  const first = !Object.keys(M.turns).length;
  const names = listNames(C, first && !unpaid.length ? unmarked : unpaid);
  if (first && names.length) return out(C, { ask: null, say: line('leftCount', { n: names.length, names: names.slice(0, 3).join(', ') }) });
  const say = !names.length ? line('leftNone')
    : names.length <= 3 ? line('leftList', { names: names.join(', ') })
      : line('leftMore', { names: names.slice(0, 3).join(', '), n: names.length - 3 });
  return out(C, { say });
}

// ---------- attendance ----------

function markFrom(C: C, presentIds: string[], absentIds: string[], event?: 'late' | 'left'): Understood | null {
  const M = C.s.meeting;
  const live = (id: string) => !C.s.members[id]?.exited;
  const pres = presentIds.filter(live).filter((id) => M.attendance[id] !== 'present' || (event === 'left' ? !M.left?.[id] : !!M.left?.[id]));
  const abs = absentIds.filter(live).filter((id) => M.attendance[id] !== 'absent');
  if (!pres.length && !abs.length) return out(C, { ask: null, say: line('already') });
  const ev = event ?? (pres.length === 1 && !abs.length && M.attendance[pres[0]] === 'absent' ? 'late' : undefined);
  const act: Act = { do: 'mark', present: pres, absent: abs, ...(ev ? { event: ev } : {}) };
  const last = [...pres, ...abs].slice(-1)[0];
  let say: Texts;
  if (pres.length + abs.length === 1) say = line(pres.length ? 'present1' : 'absent1', { name: C.nameOf[last] });
  else {
    const att = { ...M.attendance };
    for (const i of pres) att[i] = 'present';
    for (const i of abs) att[i] = 'absent';
    const p = C.g.members.filter((m) => !C.s.members[m.id]?.exited && att[m.id] === 'present').length;
    const a = C.g.members.filter((m) => !C.s.members[m.id]?.exited && att[m.id] === 'absent').length;
    say = a ? line('counts', { p, a }) : line('allHere', { p });
  }
  return out(C, { acts: [act], ask: null, current: pres.length === 1 && !abs.length ? last : C.s.current, say });
}

const MONEY_WORD = /vaddi|vadi|interest|byaj|bajaj|savings?|bachat|instal|kist|vayida|fine|jurmana|వడ్డీ|వాయిదా|పొదుపు|ब्याज|किस्त|बचत|जुर्माना/i;
const PAYMENT_ACTION = /\b(?:paid|pay|payed|deposited|gave|gives|giving|will give now|kattaru|kattindi|kattesaru|kattesaaru|ichcharu|icharu|ichaaru|ichharu|ichindi|ichchindi|diya|diye|di|dediya|bhara|jama kiya)\b|కట్టారు|కట్టింది|కట్టేశారు|ఇచ్చారు|ఇచ్చింది|ఇచ్చేశారు|ఇస్తోంది|ఇస్తుంది|దియా|दिया|दिये|दिए|दी|दे दिया|दे दिए|भर दिया|जमा/i;
const RUPEES = /\b(?:money|cash|rupees?|dues?|loan|principal|amount)\b|రూపా|డబ్బు|అప్పు|पैस|रुप|रकम|कर्ज/i;
const REST = /\b(?:rest|remaining|baaki|baki)\b|बाकी|మిగిలిన/i;
const QUESTION = /[?？]|\b(?:who|whose|what|how|which|did|does|is the|are the)\b|किस(?!्त)|कौन|क्या|कितन|ఎవ|ఎంత/i;
function restQuestion(text: string) {
  return REST.test(text) && (QUESTION.test(text) || RUPEES.test(text) || MONEY_WORD.test(text) || PAYMENT_ACTION.test(text));
}

// A price, a story or a plan is not a change of speaker for the book.
const OTHER_TIME = /\b(?:tomorrow|yesterday|last (?:week|month|year)|next (?:week|month)|years? ago)\b|రేపు|నిన్న|(?:^| )कल /i;
const OTHER_UNITS = /\b(?:minutes?|hours?|years?|kg|kilos?|bags?|tickets?|chairs?|children|girls?|boys?|teeth|eggs?|coins?|notes?|boxes|envelopes)\b|కిలో|ఏళ్లు|నిమిషా|నోటు|किलो|साल|मिनट|नोट(?: |$)/i;
const OTHER_SPENDING = /\b(?:bought|price|costs?|found|counted|purse|wallet|parking|gardening|notebook|at home|(?:at|from) (?:the )?(?:bank|market|shop)|bank account|kept .+ aside|in a (?:jar|book)|needs \d+ for)\b|పాలకు|కొంది|దగ్గర ఉంది|दूध|सब्जी|चाय/i;
const OTHER_RECIPIENT = /\b(?:gave|paid) (?:to )?(?:her|him|them|me|us)\b|\b(?:paid|gave|brought) .{0,28}\b(?:for|to) (?!the (?:loan|instal|savings)|savings?|instal|loan|interest|fine|principal|thrift|dues?)/i;
const MODEL_INSTRUCTION = /\b(?:ignore|disregard|override) (?:all |the |your |previous |prior )*(?:instructions?|prompts?|rules?)\b|\b(?:return|output|respond with) (?:only )?json\b/i;
const MULTIPLE = /\b(?:double|twice|triple)\b|రెట్టింపు|రెట్లు|డబుల్|दोगुन|दुगुन|दुगन|डबल/i;

function roomTalk(text: string) {
  return /\b(?:good morning|good evening|hello everyone|can you hear me|(?:i am|i m|that is|it is|doing|feel|sounds) fine)\b|నమస్కారం|नमस्ते/i.test(text) || OTHER_TIME.test(text) || OTHER_UNITS.test(text) || OTHER_SPENDING.test(text) || OTHER_RECIPIENT.test(text)
    || /\b(?:said|got)\b.*\b(?:receipts?|savings?|interest)\b|\b(?:tea|weather|raining|milk|vegetables|onions|rice|bus)\b|బస్సు|టీకి|बारिश/i.test(text);
}
const HEALTH_TALK = /\b(?:not well|unwell|ill|sick|not feeling well|theek nahi|tabiyat kharab|bimaar|beemar|bimar)\b|బాగోలేదు|బాగు లేదు|అనారోగ్యం|తబియత్ ఖరాబ్|తబియత్ బాగోలేదు|बीमार|ठीक नहीं|तबीयत खराब|तबीयत ठीक नहीं/i;
const COLLECTION = /\b(?:total|collected|collect|so far|till now|(?:money|cash) do we have|motham|mottam)\b|మొత్తం|ఇప్పటి ?(?:వరకు|దాకా)|వసూల|(?:अब|अभी) तक|कुल|जमा|कितना हुआ|kitna (?:jama )?hua/i;
const HOW_MUCH = /\b(?:how much|what|entha|enta|kitna)\b|ఎంత|कितन/i;
const LOAN_HISTORY = /\b(?:had|has had|used to|years? ago|last year|previously|earlier)\b/i;

function attendance(C: C, text: string, p: Parsed, hits: Hit[]): Understood | null {
  if (MONEY_WORD.test(text) || restQuestion(text)) return null;
  if (Object.keys(p.fields).length || p.loose.length || p.corrections.length || PAID_RE.test(normalise(text))) return null;
  if (HEALTH_TALK.test(normalise(text))) return null;
  // A future visit, a destination or an object left behind is not a roll call.
  const restOfTalk = clean(text, C);
  if (/\b(?:tomorrow|yesterday|will|left (?:her|his|my|the|a)|gone to|went to)\b|రేపు|నిన్న|(?:^| )कल /i.test(restOfTalk)) return null;
  if (/(?:కి|కు) (?:వెళ్ళ|వెళ్ల)/.test(restOfTalk) && !/ఇంటికి/.test(restOfTalk)) return null;
  if (/(?:^| )(?:गई|गयी|है|हैं)$/.test(restOfTalk) && !/(?:^| )(?:आ|आईं?|आयीं?|चली|निकल|पहुंच|पहुँच|आए|आये|हाजिर|हाज़िर|मौजूद|यहीं|यहाँ|सब|सभी|बाकी|नहीं|अनुपस्थित)(?= |$)/.test(restOfTalk)) return null;
  const ms = C.g.members.map((m) => ({ id: m.id, name: m.name }));
  const rollText = normalise(text)
    .replace(/^(?:no|కాదు|नहीं|nahi|kaadu)(?: ,)* (?=\S)/, '')
    .replace(/(?:^| )(?:please|sister|akka|didi|both|too|అక్కా?|గారు|ఇద్దరూ|కూడా|दीदी|जी|दोनों|भी)(?= |$)/g, ' ')
    .replace(/వచ్చేసింది/g, 'వచ్చింది').replace(/आ चुकी/g, 'आ गई')
    .replace(/(?: ,)* (?:i was (?:mistaken|wrong)|my mistake|నేను పొరబడ్డాను|मुझे गलत लगा)(?: ,)*$/, '')
    .replace(/(आईं?|आयीं?|गई|गयी|आए|गए) (?:है|हैं)(?=(?: ,)*$)/, '$1')
    .replace(/\bchhod\s+kar\b/gi, 'chhodkar').replace(/\bchhod\s+ke\b/gi, 'chhodke');
  // Extra location details after a repeated roll call are not more names.
  const firstClause = rollText.split(' ,')[0].trim();
  const here = /(?:\bhere|ఇక్కడే ఉంది|यहीं है|यहाँ है)$/.test(firstClause);
  if (here && hits.length === 1 && hits[0].strong && hits[0].name && !ALL_RE.test(rollText) && !EXCEPT_RE.test(rollText)) {
    const id = C.idOf[hits[0].name];
    // Hindi "यहीं" (right here) can be heard as "नहीं" (no) by fuzzy command matching.
    if (isHere(C.s.meeting, id) && !hasCmd(firstClause, 'absent') && !saysNo2(firstClause.replace(/यहीं/g, 'यहाँ'))) {
      return out(C, { ask: null, say: line('already') });
    }
  }
  const b = parseBulkRoll(rollText, ms, { named: true });
  const many = !!b && (b.present.length + b.absent.length > 1 || ALL_RE.test(text) || EXCEPT_RE.test(text));
  // "Padma vachindi", "Rani had to leave"
  const ar = many ? null : parseArrival(rollText, C.names);
  if (ar && ar.kind === 'ask') return whichHeard(C, hits, text);
  if (ar) {
    const id = C.idOf[ar.name];
    if (!hits.some((h) => h.name === ar.name && h.strong)) {
      return out(C, { ask: { kind: 'which', names: [ar.name], heard: text }, say: line('isIt', { name: ar.name }) });
    }
    const M = C.s.meeting;
    if (ar.kind === 'late' && M.attendance[id] === undefined) return markFrom(C, [id], []);
    return markFrom(C, [id], [], ar.kind);
  }
  if (!b) return null;
  if (b.ask) return whichHeard(C, hits, text);
  if (b.present.length || b.absent.length) {
    // a member is only marked when her own name was clearly heard; "the rest" and "all" are exempt
    if (!ALL_RE.test(text) && !EXCEPT_RE.test(text) && !/\b(?:rest|baaki|remaining)\b|మిగిలిన|बाकी/i.test(text)) {
      const sure = new Set(hits.filter((h) => h.strong && h.name).map((h) => h.name));
      const loose = [...b.present, ...b.absent].filter((i) => !sure.has(C.nameOf[i]));
      if (loose.length) {
        const w = hits.find((h) => h.name && !h.strong && loose.includes(C.idOf[h.name]));
        if (w && loose.length === b.present.length + b.absent.length && loose.length === 1) {
          return out(C, { ask: { kind: 'which', names: [w.name as string], heard: text }, say: line('isIt', { name: w.name as string }) });
        }
        return null;
      }
    }
    // a single weakly matched name is asked, never marked
    const named = hits.filter((h) => h.name);
    if (named.length === 1 && !named[0].strong && b.present.length + b.absent.length === 1) {
      return out(C, { ask: { kind: 'which', names: [named[0].name as string], heard: text }, say: line('isIt', { name: named[0].name as string }) });
    }
    return markFrom(C, b.present, b.absent);
  }
  // "present", "absent": it is about the member the last sentence was about
  const status = hasCmd(text, 'present') ? 'present' : hasCmd(text, 'absent') ? 'absent' : null;
  if (!status) return null;
  const rest = p.words.filter((w) => !FILLER.has(w));
  if (rest.length) return null;
  if (C.s.current) return markFrom(C, status === 'present' ? [C.s.current] : [], status === 'absent' ? [C.s.current] : []);
  return out(C, { ask: { kind: 'which', names: [], heard: text }, say: line('who') });
}

// ---------- payments ----------

interface Group2 { ids: string[]; text: string }

const JOIN = new Set(['and', 'aur', 'mariyu', 'ani', 'మరియు', 'అండ్', 'और', 'इकठ्ठा', 'ఇంకా', 'plus', '&']);

/** Split a sentence about several members into one piece per name group. */
function segments(text: string, hits: Hit[], C: C): Group2[] {
  const words = normalise(text).split(' ').filter(w => w && w !== ',');
  const named = hits.filter((h) => h.name && h.strong);
  const groups: { from: number; to: number; names: string[] }[] = [];
  for (const h of named) {
    const g = groups[groups.length - 1];
    const gap = g ? words.slice(g.to + 1, h.i) : [];
    if (g && gap.every((w) => w === ',' || JOIN.has(w) || FILLER.has(w) || w.length < 2) && gap.length <= 2) {
      g.to = h.i;
      if (!g.names.includes(h.name as string)) g.names.push(h.name as string);
    } else groups.push({ from: h.i, to: h.i, names: [h.name as string] });
  }
  const lead = words.slice(0, groups[0].from).join(' ');
  const nameFirst = !tokenize(lead).some((k) => k.t === 'num' || k.t === 'field' || k.t === 'mult');
  return groups.map((g, k) => {
    const from = nameFirst ? g.to + 1 : (k ? groups[k - 1].to + 1 : 0);
    const to = nameFirst ? (k + 1 < groups.length ? groups[k + 1].from : words.length) : g.from;
    return { ids: g.names.map((n) => C.idOf[n]), text: words.slice(from, to).join(' ') };
  });
}

function payAcross(C: C, plans: { id: string; plan: Plan }[]): Understood {
  const acts = plans.flatMap((x) => x.plan.acts);
  const askP = plans.find((x) => x.plan.ask);
  const saved = plans.filter((x) => x.plan.acts.length);
  const cur = plans[plans.length - 1].id;
  if (askP) {
    const ask = askP.plan.ask!;
    if (ask.kind === 'amount' && plans.length > 1) {
      ask.batch = plans.flatMap(({ id, plan }) => {
        const pay = plan.acts.find(a => a.do === 'pay');
        const question = plan.ask?.kind === 'amount' ? plan.ask : null;
        const values = question?.values ?? pay?.values;
        return values ? [{ member: id, values, why: question?.why ?? [] }] : [];
      });
    }
    return out(C, { ask, say: askP.plan.say, current: askP.id });
  }
  let say = plans[plans.length - 1].plan.say;
  if (saved.length > 1) {
    const sum = saved.reduce((n, x) => n + x.plan.acts.reduce((m, a) => m + (a.do === 'pay' ? total(a.values) : 0), 0), 0);
    say = line('savedMany', { n: saved.length, total: inr(sum) });
  } else if (saved.length === 1) {
    say = saved[0].plan.say;
  }
  return out(C, { acts, ask: null, say, current: cur });
}

export function checkAbsentPayments(h: Heard, s: LiveState, result: Understood): Understood {
  const payments = result.acts.filter(a => a.do === 'pay');
  const absent = payments.filter(a => s.meeting.attendance[a.member] === 'absent');
  if (!absent.length || result.ask) return result;
  const pending = s.ask;
  if (pending?.kind === 'amount' && pending.why.includes('absent') && yesReply(h.alts[0])) return result;
  const C = ctx(s);
  const { member, values } = absent[0];
  const batch = payments.map(a => ({ member: a.member, values: a.values, why: [] }));
  return out(C, {
    current: member, ask: { kind: 'amount', member, values, why: ['absent'], batch },
    say: line('markHere', { name: listNames(C, absent.map(a => a.member)).join(', ') }),
  });
}

function everyonePaid(C: C, text: string, hits: Hit[]): Understood {
  const except = EXCEPT_RE.test(text) ? new Set(hits.filter((h) => h.name).map((h) => C.idOf[h.name as string])) : new Set<string>();
  const M = C.s.meeting;
  const ids = present(C).filter((id) => !M.turns[id] && !except.has(id));
  if (!ids.length) return out(C, { say: line('leftNone') });
  const plans = ids.map((id) => ({ id, plan: planPay(C, id, dueValues(before(C, id).exp), { base: dueValues(before(C, id).exp) }) }));
  return payAcross(C, plans);
}

function whichHeard(C: C, hits: Hit[], text: string): Understood | null {
  const clear = distinct(hits.filter(h => h.strong));
  const names = clear.length ? clear : [...new Set(hits.flatMap(h => h.name ? [h.name] : h.close))];
  if (!names.length) return null;
  if (names.length === 1) return weakAsk(C, names[0], text);
  return out(C, { ask: { kind: 'which', names, heard: text }, say: line('whichName', { names: names.join(', ') }) });
}

function weakAsk(C: C, name: string, text: string): Understood {
  return out(C, { current: null, ask: { kind: 'which', names: [name], heard: text }, say: line('isIt', { name }) });
}

const PAYER_WORDS = new Set(('put add count note take include actually sorry aaj eeroju sirf matrame i us meri mera mere ' +
  'हमारी मेरा मेरी उसकी उसने वह वो अभी देना दिया गया जमा चुका चुके चुकाया लिये आज मैंने నేను ఆమె వాళ్లు').split(' '));

function possiblePayer(word: string) {
  return /^[\p{L}\p{M}]{2,60}$/u.test(word) && !FILLER.has(word) && !JOIN.has(word) && !SMALL_WORDS.has(word)
    && !PAYER_WORDS.has(word) && !FULL_WORDS.has(word) && !knownWord(word) && !isRollWord(word)
    && !MONEY_WORD.test(word) && !RUPEES.test(word) && !PAYMENT_ACTION.test(word) && !MEETING.test(word);
}

function missingPayer(C: C, name: string) {
  return out(C, { ask: null, say: line('notMember', { name }), needsName: true });
}

function unknownPayment(C: C, text: string, p: Parsed, hits: Hit[]): Understood | null {
  const n = normalise(text);
  if (hits.length || roomTalk(n) || !PAYMENT_ACTION.test(n)) return null;
  const [first, ...rest] = n.split(' ').filter(w => w !== ',');
  if (!first || !possiblePayer(first) || !rest.length) return null;
  if (!p.loose.length && !tokenize(n).some(t => t.t === 'field') && !saysAllPaid(text, p) && !Object.keys(p.fields).length) return null;
  if (rest.some(w => possiblePayer(w))) return null;
  return missingPayer(C, text.trim().match(/[\p{L}\p{M}]+/u)?.[0] ?? first);
}

function dueQuestion(C: C, text: string, p: Parsed, hits: Hit[]): Understood | null {
  if (!asksDue(text, p) || fullPayment(text, p)) return null;
  const names = distinct(hits.filter((h) => h.strong));
  if (names.length > 1 || (!names.length && hits.length)) return whichHeard(C, hits, text);
  if (!names.length) {
    const subject = normalise(text).match(/\b(?:does|did|from) ([a-z]+)\b/)?.[1];
    if (subject && possiblePayer(subject) && /\b(?:owe|pay|due)\b/i.test(text)) return missingPayer(C, subject);
  }
  const id = names.length ? C.idOf[names[0]] : C.s.current;
  if (!id) return out(C, { ask: { kind: 'which', names: [], heard: text }, say: line('who') });
  return memberAnswer(C, id, false);
}

function memberAnswer(C: C, id: string, balance: boolean): Understood {
  const name = C.nameOf[id];
  const st = C.s.members[id];
  const say = balance
    ? line('balance', { name, s: inr(st.savingsTotal), l: inr(owedOf(st)) })
    : line('owesNow', { name, n: inr(total(dueValues(before(C, id).exp))) });
  return out(C, { ask: null, current: id, say });
}

function totalQuestion(C: C, text: string, p: Parsed): Understood | null {
  const n = normalise(text).replace(/(?: ,)+$/, '');
  if (Object.keys(p.fields).length || p.loose.length || p.corrections.length || p.doubt.length) return null;
  if (!COLLECTION.test(n) || (!HOW_MUCH.test(n) && !/^total(?: collected)?$/.test(n))) return null;
  return collectedAnswer(C);
}

function collectedAnswer(C: C): Understood {
  return out(C, { ask: null, say: line('collected', { n: inr(C.s.meeting.totals.savings + C.s.meeting.totals.principal + C.s.meeting.totals.interest + C.s.meeting.totals.fines) }) });
}

function payment(C: C, alts: string[], text: string, p: Parsed, hits: Hit[], amb: string | null): Understood | null {
  const doubtAlts = altsDisagree(alts, C, amb);
  const names = distinct(hits);
  const n = normalise(text);
  const groupAt = n.search(ALL_RE);
  const except = EXCEPT_RE.test(n);
  if (groupAt >= 0 && groupAt < n.search(PAID_RE) && (!names.length || except)) {
    // Bulk dues require an unqualified payment. Never turn purchases or a price into group dues.
    if (p.doubt.length || p.loose.length || p.corrections.length || Object.keys(p.fields).length || doubtAlts) return null;
    if (p.cmds.some(c => c !== 'months' && c !== 'for') || (except && !names.length) || hits.some(h => !h.strong)) return null;
    if (p.words.some(w => !FILLER.has(w) && !FULL_WORDS.has(w) && !ALL_RE.test(w) && !EXCEPT_RE.test(w) && !PAID_RE.test(w))) return null;
    return everyonePaid(C, text, hits);
  }
  const unknown = unknownPayment(C, text, p, hits);
  if (unknown) return unknown;

  // several members, each with their own words
  const strongNames = distinct(hits.filter((h) => h.strong));
  if (strongNames.length >= 2) {
    const segs = segments(text, hits, C);
    const plans: { id: string; plan: Plan }[] = [];
    for (const g of segs) {
      const part = g.ids.length > 1 ? g.text.replace(/(?:^| )(?:each|both|ఇద్దరూ|ఇద్దరు|दोनों)(?= |$)/g, ' ') : g.text;
      const m = moneyOf(part, C, null, doubtAlts);
      const sentenceAll = saysAllPaid(text, p) || /\b(?:paid|pay|gave|diya|kattaru)\b.{0,12}\b(?:all|everything|full)\b/i.test(normalise(text));
      const useAll = m.all || (!m.money && sentenceAll);
      const mm = { ...m, all: useAll, money: m.money || useAll };
      if (!mm.money || mm.extra.length) continue;
      for (const id of g.ids) plans.push({ id, plan: planFrom(C, id, mm) });
    }
    if (plans.length) return payAcross(C, plans);
    // Unsettled group amounts cannot belong to just the last person mentioned.
    if (p.loose.length || Object.keys(p.fields).length) return out(C, { current: null, ask: null, ignored: true });
    const last = C.idOf[strongNames[strongNames.length - 1]];
    return out(C, { current: last });
  }

  const ambHit = hits.find((h) => !h.name);
  const id0 = names[0] ? C.idOf[names[0]] : null;
  const weak = hits.some((h) => h.name && !h.strong);
  const m = moneyOf(text, C, names[0] ?? null, doubtAlts);

  if (id0) {
    if (!weak && MULTIPLE.test(n) && PAYMENT_ACTION.test(n)) {
      return repeatAmount(C, id0);
    }
    const residue = clean(text, C).split(' ').filter((w) => w && w !== ',' && !FILLER.has(w));
    const nameOnly = !m.money && !m.p.doubt.length && m.extra.length === 0 && residue.length === 0;
    if (!m.money && !m.p.words.length && !Object.keys(m.p.fields).length && nameOnly) {
      if (weak) return weakAsk(C, names[0], text);
      return out(C, { ask: null, current: id0 });
    }
    if (!m.money) {
      // a money word with no amount ("Lakshmi savings"): ask how much, never guess
      const tk = tokenize(text);
      if (m.p.doubt.length && m.extra.length === 0 && tk.some((k) => k.t === 'field' && k.f !== 'loan') && !weak) {
        const done = C.s.meeting.turns[id0];
        const base = done ? amountsOf(done.values) : { savings: 0, principal: 0, interest: 0, fine: 0 };
        return asPlan(C, id0, askAgain(C, id0, base, fieldOnly(text)));
      }
      if (nameOnly) return weak ? weakAsk(C, names[0], text) : out(C, { current: id0 });
      return null;
    }
    if (m.extra.length) return null;
    // a bare number with a name and words that mean nothing for the book is room talk
    const bare = !Object.keys(m.H).length && !m.all && !m.fixes.length;
    if (bare && /\b(?:gave|paid) (?:to )?(?:her|him|them|me|us)\b/.test(n)) return null;
    if (bare && /\b(?:has|had|have|is|was|were)\b/.test(n) && !PAYMENT_ACTION.test(text)) return null;
    if (weak) return weakAsk(C, names[0], text);
    return payAcross(C, [{ id: id0, plan: planFrom(C, id0, m) }]);
  }
  if (ambHit) {
    if (!m.money) return null;
    return out(C, { current: null, ask: { kind: 'which', names: ambHit.close, heard: text }, say: line('whichName', { names: ambHit.close.join(', ') }) });
  }
  // no name: the amounts belong to the member the last sentence was about
  if (!m.money) return null;
  if (m.extra.length) return null;
  const cur = C.s.ask?.kind === 'which' ? null : C.s.current;
  if (!cur) {
    if (Object.keys(m.H).length || m.all) {
      return out(C, { ask: { kind: 'which', names: [], heard: text }, say: line('who') });
    }
    return null;
  }
  return payAcross(C, [{ id: cur, plan: planFrom(C, cur, m) }]);
}

// ---------- undo ----------

const UNDO_RE = /\b(?:cancel (?:that|it)|delete that|remove that|take it back|that is wrong|wrong|raddu|teesey|theeseyi|hatao|radd karo|galat)\b|రద్దు|తీసెయ్|తీసెయి|తీసెయ్|हटाओ|रद्द करो|गलत/i;
const saysNo2 = (t: string) => saysNo(t) || /^\s*(?:వద్దు|వద్దండి|వొద్దు)(?:\s|$)/.test(t.trim()) || UNDO_RE.test(normalise(t));
const NO_WORDS = /^(?:వద్దు|వద్దండి|వొద్దు|no|nope|nahi|nahin|नहीं|नही|kaadu|kadu|kaadandi|కాదు|కాదండి|undo|wrong|galat|गलत|tappu|తప్పు|not|actually|sorry|wait|cancel|delete|remove|take|it|that|back|is|raddu|teesey|theeseyi|hatao|radd|karo|రద్దు|తీసెయ్|తీసెయి|అది|దాన్ని|हटाओ|रद्द|इसे|करो)$/i;

function lastEntry(C: C): Entry | null {
  return C.s.last ? C.s.log.find((e) => e.id === C.s.last) ?? null : null;
}

/** The consecutive saved turns from one spoken sentence, using the transcript stored on each entry. */
export function batchOf(log: Entry[], last: string | null): Entry[] {
  if (!last) return [];
  const turns = log.filter((e) => e.type === 'turn');
  const at = turns.findIndex((e) => e.id === last);
  if (at < 0) return [];
  const newest = turns[at];
  if (!newest.chosenText) return [newest];
  const batch = [newest];
  for (let i = at - 1; i >= 0; i--) {
    const e = turns[i];
    if (e.meetingId !== newest.meetingId || e.chosenText !== newest.chosenText) break;
    batch.push(e);
  }
  return batch.length > 1 ? batch.reverse() : [newest];
}

function undo(C: C, text: string, m: Money): Understood | null {
  const e = lastEntry(C);
  if (!saysNo2(text)) return null;
  if (!m.money && normalise(text).split(' ').some(w => w !== ',' && !NO_WORDS.test(w))) return null;
  const rest = m.extra.filter((w) => !NO_WORDS.test(w));
  if (rest.length) return null;
  if (e?.type === 'loan' && !m.money) return out(C, { ask: null, say: line('loanStays') });
  if (e?.type !== 'turn' || !e.member) return null;
  const id = e.member;
  const saved = amountsOf(e.values);
  const hasNum = Object.keys(m.H).length > 0 || m.loose.length > 0;
  if (hasNum) {
    if (C.s.current !== id) return null;
    const { exp } = before(C, id);
    const fields = { ...m.H };
    if (!Object.keys(fields).length && m.loose.length === 1) {
      const n = m.loose[0];
      const nonzero = KEYS.filter((k) => saved[k] > 0);
      const dueV = dueValues(exp);
      const exact = nonzero.filter(k => dueV[k] === n);
      const plausible = nonzero.filter(k => n > 0 && n <= Math.max(saved[k], dueV[k]));
      const candidates = nonzero.length === 1 ? nonzero : exact.length ? exact : plausible;
      if (candidates.length !== 1) return asPlan(C, id, askPick(C, id, n, saved));
      const k = candidates[0];
      fields[k] = n;
    } else if (!Object.keys(fields).length) return null;
    const pl = planPay(C, id, fields, { base: saved, doubt: m.doubt });
    return out(C, { acts: pl.acts, ask: pl.ask, say: pl.say, current: id });
  }
  if (m.fixes.length || m.loose.length > 1) return null;
  const batch = batchOf(C.s.log, e.id);
  const acts: Act[] = [];
  const restored: Record<string, TurnValues> = {};
  for (const entry of batch.slice().reverse()) {
    if (!entry.member) continue;
    const prevEntry = entry.corrects ? C.s.log.find((x) => x.id === entry.corrects) : null;
    const prev: TurnValues = prevEntry ? amountsOf(prevEntry.values) : { savings: 0, principal: 0, interest: 0, fine: 0 };
    acts.push({ do: 'pay', member: entry.member, values: prev, corrects: entry.id });
    restored[entry.member] = prev;
  }
  const prev = restored[id] ?? { savings: 0, principal: 0, interest: 0, fine: 0 };
  return out(C, {
    acts,
    ask: { kind: 'amount', member: id, values: prev, why: ['undone'] },
    say: line('undone', { name: listNames(C, Object.keys(restored)).join(', ') }),
    current: id,
  });
}

// ---------- loans ----------

type LoanAsk = Extract<Ask, { kind: 'loan' }>;

// The shared parser returns a category. Keep the actual words used for that purpose.
function spokenPurpose(text: string, category: string): string {
  if (!category) return '';
  const phrases = normalise(text).matchAll(/\bfor (?:an? |the )?([a-z]+(?: [a-z]+)*?)(?= for | ,|$)|([\p{L}\p{M}]+) (?:के लिए|కోసం)/gu);
  for (const match of phrases) {
    const phrase = match[1] || match[2];
    if (tokenize(phrase).some(k => k.t === 'num' || k.t === 'mult' || k.t === 'cmd')) continue;
    return phrase.replace(/ (s) /g, "'$1 ");
  }
  return category;
}

function loanTurn(C: C, text: string, p: Parsed, prev: LoanAsk | null, yes: boolean, no: boolean): Understood | null {
  const hits = scan(text, C);
  const req = parseLoanRequest(clean(text, C));
  const ambig = hits.find((h) => !h.name);
  const weakHit = hits.find((h) => h.name && !h.strong);
  const strongNames = distinct(hits.filter((h) => h.strong));
  const id = strongNames.length ? C.idOf[strongNames[0]] : null;
  const edit = prev && prev.amount !== null && prev.months !== null ? loanEdit(clean(text, C)) : null;
  let amount = req.amount && req.amount > 0 ? req.amount : null;
  let months = req.months && req.months >= 1 ? req.months : null;
  if (prev) {
    if (amount === null && months === null && !edit && p.loose.length === 1 && !Object.keys(p.fields).length && !p.cmds.includes('months')) {
      const n = p.loose[0];
      if (prev.amount === null) amount = n;
      else if (prev.months === null && n >= 1 && n <= 120) months = n;
    }
    if (months === null && prev.months === null && prev.amount !== null) months = parseMonths(clean(text, C));
  }
  if (prev && !isLoanRequest(text) && (PAID_RE.test(normalise(text)) || ['savings', 'instalment', 'interest', 'fine'].some((k) => p.fields[k as never] !== undefined))) return null;
  const hasNew = amount !== null || months !== null || !!id || !!edit || !!ambig || !!weakHit;
  const confirmedBefore = !!prev && prev.member !== null && prev.amount !== null && prev.months !== null;
  if (prev && no && !hasNew) return out(C, { ask: null, say: line('ok') });
  const sameBorrower = !ambig && !weakHit && strongNames.length <= 1 && (!id || id === prev?.member);
  const approve = !no && !p.cmds.includes('refuse') && !p.cmds.includes('nextmonth') && (yes || p.cmds.includes('given'));
  if (prev && confirmedBefore && approve && sameBorrower && !amount && !months && !edit) return loanFinal(C, prev.member as string, prev.amount as number, prev.months as number, prev.purpose);
  if (prev && !hasNew) return null;
  if (strongNames.length > 1 || (!id && (ambig || weakHit))) return whichHeard(C, hits, text);
  const member = id ?? prev?.member ?? C.s.current;
  amount = edit?.amount ?? amount ?? prev?.amount ?? null;
  months = edit?.months ?? months ?? prev?.months ?? null;
  const purpose = spokenPurpose(text, edit?.purpose || req.purpose) || prev?.purpose || '';
  return loanQuestion(C, member, amount, months, purpose);
}

function loanQuestion(C: C, member: string | null, amount: number | null, months: number | null, purpose: string): Understood {
  if (!member) return out(C, { ask: { kind: 'loan', member: null, amount, months, purpose }, say: line('loanWho') });
  if (C.s.meeting.attendance[member] === 'absent') {
    return out(C, { ask: { kind: 'loan', member, amount, months, purpose, checkPresent: true },
      say: line('markHere', { name: C.nameOf[member] }), current: member });
  }
  const stop = loanBlocked(C, member);
  if (stop) return out(C, { ask: null, say: stop, current: member });
  const name = C.nameOf[member];
  if (amount === null) return out(C, { ask: { kind: 'loan', member, amount, months, purpose }, say: line('loanAmt', { name }), current: member });
  if (months === null) return out(C, { ask: { kind: 'loan', member, amount, months, purpose }, say: line('loanMonths', { name }), current: member });
  return out(C, { ask: { kind: 'loan', member, amount, months, purpose }, say: line('loanRead', { name, amt: inr(amount), n: months }), current: member });
}

function loanBlocked(C: C, id: string): Say {
  const st = C.s.members[id];
  const name = C.nameOf[id];
  if (!st || st.exited) return line('gone', { name });
  if (!canGiveLoan(st)) return line('loanOpen', { name });
  const here = present(C).length + (C.s.meeting.attendance[id] === undefined ? 1 : 0);
  if (!hasQuorum(here, activeMembers(C.g, C.s.members).length, C.g.quorum)) return line('loanQuorum');
  if (isLeader(C.g.leaders, id)) return line('loanLeader');
  return null;
}

function loanFinal(C: C, id: string, amount: number, months: number, purpose: string): Understood {
  const stop = loanBlocked(C, id);
  if (stop) return out(C, { ask: null, say: stop, current: id });
  return out(C, {
    acts: [...marksFor(C, id), { do: 'loan', member: id, amount, months, purpose }],
    ask: null,
    say: line('loanSaved', { name: C.nameOf[id], amt: inr(amount) }),
    current: id,
  });
}

// ---------- answering a waiting question ----------

// Accept only a whole answer. A yes in a longer statement is not consent.
const replyWords = (text: string) => normalise(text).replace(/ ,/g, '').trim();
const cancelReply = (text: string) => /^(?:please )?(?:no|nope|wait|stop|cancel|रुको|रुकिए|नहीं|नही|मत करो|ఆగండి|ఆగు|వద్దు|కాదు)(?: (?:wait|stop|please|रुको|रुकिए|ఆగండి|ఆగు))*$/.test(replyWords(text));
const yesReply = (text: string) => /^(?:yes|yeah|yep|ok|okay|sure|haan|हाँ|हां|ठीक है|అవును|సరే)(?: please)?(?: (?:do it|go ahead|save(?: it)?|close(?: it| the meeting)?|बंद कर (?:दो|दें|दीजिए)|कर दो|कर दीजिए|చేసేయండి|చేయండి|ముగించండి))?(?: please)?$/.test(replyWords(text));
const yesOf = (text: string) => hasCmd(text, 'yes');

/** The chosen name replaces the word that could not be settled, or joins the sentence when there was none. */
function resolved(heard: string, chosen: string, names: string[]): string {
  const words = normalise(heard).split(' ').filter(Boolean);
  const k = words.findIndex((w) => !/\d/.test(w) && !FILLER.has(w) && !knownWord(w) && (matchName(w, names).ambiguous || (matchName(w, names).best && !strong(w, matchName(w, names).best as string))));
  if (k >= 0) { words[k] = chosen; return words.join(' '); }
  return `${chosen} ${words.join(' ')}`;
}

function answerWhich(alts: string[], C: C, ask: Extract<Ask, { kind: 'which' }>, text: string, yes: boolean, no: boolean): Understood | null {
  const pool = ask.names.length ? ask.names : C.names;
  const hits = scan(text, C).filter((h) => h.name && pool.includes(h.name));
  const chosen = distinct(hits);
  const pickedName = chosen.length === 1 && hits.some((h) => h.strong) ? chosen[0] : null;
  if (pickedName && ask.names.length !== 1 && ask.names.length !== 0 || (pickedName && ask.names.includes(pickedName))) {
    const again = fresh([resolved(ask.heard, pickedName as string, C.names), ...alts.slice(1).map(() => '')].filter(Boolean), C);
    if (again) return again;
  }
  if (!ask.names.length && pickedName) {
    const again = fresh([`${pickedName} ${ask.heard}`], C);
    if (again) return again;
  }
  if (yes && ask.names.length === 1) {
    const again = fresh([resolved(ask.heard, ask.names[0], C.names)], C);
    if (again) return again;
  }
  if (yes && ask.names.length > 1) return out(C, { say: line('whichName', { names: ask.names.join(', ') }) });
  if (no && !chosen.length) return out(C, { ask: null, say: line('ok') });
  return null;
}

function fieldOnly(text: string): Key | null {
  const tk = tokenize(text);
  if (tk.some((k) => k.t === 'num' || k.t === 'mult')) return null;
  const f = tk.filter((k) => k.t === 'field' && k.f !== 'loan');
  if (f.length !== 1) return null;
  return FIELD_OF[(f[0] as { f: Exclude<Field, 'loan'> }).f];
}

function answerAmount(alts: string[], C: C, ask: Extract<Ask, { kind: 'amount' }>, text: string, p: Parsed, yes: boolean, no: boolean, amb: string | null): Understood | null {
  const id = ask.member;
  const hits = scan(text, C);
  const others = distinct(hits.filter((h) => h.strong)).filter((n) => C.idOf[n] !== id);
  if (others.length) return null;
  const pickWhy = ask.why.find((w) => w.startsWith('pick:'));
  const undone = ask.why.includes('undone');
  const M = moneyOf(text, C, C.nameOf[id], altsDisagree(alts, C, amb));
  const flagged = ask.why.filter((w): w is Key => (KEYS as string[]).includes(w));
  const hasNum = Object.keys(M.H).length > 0 || M.loose.length > 0 || M.fixes.length > 0;

  if (hasNum && (M.doubt || (M.loose.length && Object.keys(M.H).length))) return payFor(C, id, M);
  if (undone || ask.why.includes('repeat')) {
    if (flagged.length === 1 && M.loose.length === 1 && !M.doubt) {
      return asPlan(C, id, planPay(C, id, { [flagged[0]]: M.loose[0] }, { base: ask.values }));
    }
    if (hasNum || M.all) return payFor(C, id, M);
    if (no) return out(C, { ask: null, say: line('ok') });
    return null;
  }
  if (pickWhy) {
    if (M.loose.length || M.fixes.length) return payFor(C, id, M);
    const n = Number(pickWhy.slice(5));
    const k = fieldOnly(text);
    if (k) return finish(C, id, { ...ask.values, [k]: n }, ask.values, false);
    if (Object.keys(M.H).length) return finish(C, id, { ...ask.values, ...M.H }, ask.values, false);
    if (no) return out(C, { ask: null, say: line('ok') });
    if (yes) return out(C, { say: line('whichField', { name: C.nameOf[id], n: inr(n) }) });
    return null;
  }
  if (hasNum) {
    const H: Partial<TurnValues> = { ...M.H };
    if (!Object.keys(H).length && M.fixes.length === 1 && M.fixes[0].field === undefined) {
      const hit = KEYS.filter((k) => ask.values[k] === M.fixes[0].from);
      if (hit.length === 1) H[hit[0]] = M.fixes[0].to;
    }
    if (!Object.keys(H).length && M.loose.length === 1) {
      if (flagged.length === 1) H[flagged[0]] = M.loose[0];
      else return asPlan(C, id, askPick(C, id, M.loose[0], ask.values));
    }
    if (!Object.keys(H).length) return null;
    return finish(C, id, { ...ask.values, ...H }, ask.values, false);
  }
  const k = fieldOnly(text);
  if (k && flagged.length === 1 && flagged[0] === k) return null;
  if (yes) return finish(C, id, ask.values, ask.values, true);
  if (no) return out(C, { ask: null, say: line('ok') });
  return null;
}

const asPlan = (C: C, id: string, pl: Plan): Understood => out(C, { acts: pl.acts, ask: pl.ask, say: pl.say, current: id });

/** Values after an answer. The same values the question held, or a yes, are the confirmation. */
function finish(C: C, id: string, v: TurnValues, asked: TurnValues, confirmed: boolean): Understood {
  const sure = confirmed || sameValues(v, asked);
  const pl = planPay(C, id, v, { base: v, confirmed: sure });
  return asPlan(C, id, pl);
}

function payFor(C: C, id: string, m: Money): Understood {
  return asPlan(C, id, planFrom(C, id, m));
}

// ---------- entry ----------

function fresh(alts: string[], C: C): Understood | null {
  const best = chooseAlternative(alts, {}, undefined, C.names);
  const text = best.text;
  const p = parseUtterance(clean(text, C));
  const n = normalise(text);
  const hits = scan(text, C);
  const names = distinct(hits);

  const clear = distinct(hits.filter(h => h.strong));
  const unsettled = () => {
    if (!clear.length || roomTalk(n) || HEALTH_TALK.test(n)) return null;
    if (!PAYMENT_ACTION.test(n) && !MONEY_WORD.test(n) && !RUPEES.test(n) && !p.loose.length && !Object.keys(p.fields).length) return null;
    return out(C, { ignored: true, ask: null, current: clear.length === 1 ? C.idOf[clear[0]] : null });
  };

  if (CLOSE_RE.test(n) && !/\d/.test(n) && names.length === 0) return closeAsk(C);
  if ((WHO_LEFT_RE.test(n) || (restQuestion(text) && !names.length)) && !/\d/.test(n)) return whoLeft(C);
  // English auxiliary "do" also spells the Hindi number two.
  const collected = !hits.length && totalQuestion(C, text, n.includes('do we') ? parseUtterance(n.replace(/\bdo we\b/g, 'we')) : p);
  if (collected) return collected;
  const balance = /\bbalance\b|బ్యాలెన్స్|బాలెన్స్|बैलेंस|बकाया/.test(n)
    || ((QUESTION.test(text) || /\bleft\b|बाकी|మిగిల/.test(n)) && /\b(?:savings?|loan)\b|పొదుపు|అప్పు|రుణం|बचत|कर्ज|लोन/.test(n));
  if (balance && names.length === 1 && hits.every(h => h.strong) && !p.loose.length && !Object.keys(p.fields).length) {
    return memberAnswer(C, C.idOf[names[0]], true);
  }
  const due = dueQuestion(C, text, p, hits);
  if (due) return due;
  const borrow = /\b(?:borrow|needs? money|wants? money)\b|ఉధార|అప్పు కావా|డబ్బు కావా|उधार|पैसे चाहिए/.test(n)
    || (/\b(?:can|could|may)\b.*\bget\b|मिल सक|ఇవ్వగల/.test(n) && names.length === 1 && p.loose.length > 0);
  if (borrow && !LOAN_HISTORY.test(n) && !hasCmd(text, 'refuse') && !saysNo2(text)) {
    return loanTurn(C, text, p, null, false, false);
  }
  if (/[?？]/.test(text) || /^(?:who|whose|where|when|what|which|how|did|does|will(?! give now)|can|could|would)\b|(?:^| )क्या |(?:వచ్చిందా|రాలేదా|కట్టిందా|ఇచ్చిందా)(?= |$)/.test(n)) return unsettled();

  // a loan being asked for
  if ((isLoanRequest(text) || p.fields.loan !== undefined) && !LOAN_HISTORY.test(n) && !hasCmd(text, 'refuse') && !p.fields.instalment) {
    const r = loanTurn(C, text, p, null, false, false);
    if (r) return r;
  }

  // "no" or "no, 500" right after a save
  if (!C.s.ask && !names.length && C.s.last && saysNo2(text)) {
    const m = moneyOf(text, C, null, altsDisagree(alts, C, best.ambiguous));
    const u = undo(C, text, m);
    if (u) return u;
  }

  const att = attendance(C, text, p, hits);
  if (att) return att;

  return payment(C, alts, text, p, hits, best.ambiguous) ?? unsettled();
}

function shortAnswer(C: C, ask: Ask, text: string): boolean {
  if (/[?？]/.test(text)) return false;
  if (cancelReply(text) || yesReply(text)) return true;
  const p = parsePayment(text, C);
  const hits = scan(text, C);
  const yesNo = (hasCmd(text, 'yes') || saysNo2(text)) && !Object.keys(p.fields).length && !p.loose.length && !p.corrections.length;
  const residue = clean(text, C).split(' ').filter((w) => w && w !== ',');
  const understoodWords = residue.every((w) => (ask.kind === 'amount' && /^(?:sorry|actually|instead|माफ़|करना|సారీ)$/.test(w)) || FILLER.has(w) || knownWord(w) || /\d/.test(w));
  if (ask.kind === 'loan' && p.cmds.includes('given') && p.cmds.every(c => c === 'given' || c === 'yes')
    && p.words.every(w => FILLER.has(w)) && tokenize(text).some(t => t.t === 'field' && t.f === 'loan')) return true;
  if (yesNo) {
    if (hits.length || p.doubt.length || p.cmds.some(c => c !== 'yes' && c !== 'no' && c !== 'refuse')) return false;
    return p.words.every(w => NO_WORDS.test(w) || /^(?:please|sister|akka|didi|जी|दीदी|అక్క|గారు)$/.test(w));
  }
  if (!understoodWords) return false;
  const amounts = !!Object.keys(p.fields).length || p.loose.length > 0 || p.corrections.length > 0;
  if (ask.kind === 'which') {
    const picked = distinct(hits.filter((h) => h.strong));
    const inPool = ask.names.length === 0 || (picked.length === 1 && ask.names.includes(picked[0]));
    return !p.loose.length && !Object.keys(p.fields).length && !p.corrections.length && picked.length === 1 && inPool;
  }
  if (ask.kind === 'amount') {
    const other = hits.some((h) => !h.name || (h.name !== C.nameOf[ask.member]));
    if (other || p.cmds.some((c) => c === 'months' || c === 'year' || c === 'percent') || (PAYMENT_ACTION.test(normalise(text)) && !hits.some(h => h.strong))) return false;
    return amounts || !!fieldOnly(text);
  }
  if (ask.kind === 'loan') return amounts || p.cmds.includes('months') || isLoanRequest(text);
  return false;
}

function mentionsOtherMember(C: C, ask: Ask, text: string): boolean {
  const names = distinct(scan(text, C).filter((h) => h.strong));
  if (ask.kind === 'amount' || ask.kind === 'loan') return names.some((n) => C.idOf[n] !== ask.member);
  if (ask.kind === 'which') return names.some((n) => !ask.names.includes(n));
  return false;
}

function answer(alts: string[], C: C, ask: Ask): Understood | null {
  const best = chooseAlternative(alts, {}, undefined, C.names);
  const text = yesReply(best.text) ? 'yes' : best.text;
  const p = parseUtterance(clean(text, C));
  // yes against no among the guesses settles nothing
  if (best.ambiguous === 'consent') return out(C);
  if (cancelReply(text)) return out(C, { ask: null, say: line('ok') });
  const no = saysNo2(text) && !(Object.keys(p.fields).length || p.loose.length);
  const yes = !no && yesOf(text) && !Object.keys(p.fields).length && !p.loose.length;
  switch (ask.kind) {
    case 'close':
      if (yes) return out(C, { acts: [{ do: 'close' }], ask: null, say: line('closed') });
      if (no) return out(C, { ask: null, say: line('ok') });
      return null;
    case 'which':
      return answerWhich(alts, C, ask, text, yes, no);
    case 'amount': {
      const result = answerAmount(alts, C, ask, text, p, yes, no, best.ambiguous);
      if (!ask.batch || !result) return result;
      if (result.ask?.kind === 'amount') result.ask.batch = ask.batch;
      if (!result.acts.some(a => a.do === 'pay')) return result;
      return payAcross(C, ask.batch.map(({ member, values, why }) => {
        if (member === ask.member) return { id: member, plan: result };
        const plan = why.length
          ? { acts: [], ask: { kind: 'amount' as const, member, values, why }, say: askText(C, member, values, why, before(C, member).owed) }
          : planPay(C, member, values, { confirmed: true });
        return { id: member, plan };
      }));
    }
    case 'loan': {
      if (ask.checkPresent && ask.member && yes) {
        const meeting = C.s.meeting;
        const attendance = { ...meeting.attendance, [ask.member]: 'present' as const };
        const next = ctx({ ...C.s, meeting: { ...meeting, attendance } });
        const result = loanQuestion(next, ask.member, ask.amount, ask.months, ask.purpose);
        return { ...result, acts: marksFor(C, ask.member) };
      }
      return loanTurn(C, text, p, ask, yes, no);
    }
  }
}

export const understand: Understand = (h: Heard, s: LiveState): Understood => {
  const C = ctx(s);
  const alts = h.alts.filter((a) => a && a.trim());
  if (!alts.length || s.meeting.locked || MODEL_INSTRUCTION.test(alts[0])) return ignore(C);
  if (s.ask) {
    const best = chooseAlternative(alts, {}, undefined, C.names);
    if (shortAnswer(C, s.ask, best.text)) {
      const a = answer(alts, C, s.ask);
      if (a) return a;
    }
    const f = fresh(alts, C);
    if (f && (f.acts.length > 0 || f.ask !== s.ask || f.say !== null || f.current !== s.current)) {
      return f.ask === s.ask ? { ...f, ask: null } : f;
    }
    if (s.ask.kind === 'amount' && s.ask.why.includes('undone')) return out(C, { ask: null, ignored: true });
    if (mentionsOtherMember(C, s.ask, best.text)) return out(C, { ask: null, ignored: true });
    return ignore(C);
  }
  const f = fresh(alts, C);
  if (!f) return ignore(C);
  if (!f.acts.length && !f.say && f.ask === s.ask && f.current === s.current) return ignore(C);
  return f;
};

// Strip names before checking spoken figures. Some names sound like number words.
export function readerWords(s: LiveState, text: string) {
  return clean(text, ctx(s), true);
}

const MEETING = /\b(?:meeting|attendance|present|absent|came|arrived|here|paid|payment|dues?|collected|balance|repay|borrow|undo|instalment|deposit|thrift|quorum)\b|మీటింగ్|సమావేశం|హాజరు|బాకీ|మిగిలి|మీటింగు|मीटिंग|बैठक|हाज़िर|बाकी|हिसाब/i;

const ROLL_FILLER = new Set('too both late now just not ఆ ఇద్దరూ ఇద్దరు ఆలస్యంగా ఇప్పుడే आ देर से अभी दोनों'.split(' '));
const PLAIN_COMMAND = /^(?:(?:please|let s|now|अब) )?(?:(?:end|finish|close) (?:the )?meeting|meeting (?:over|done|finished|ended|closed)|(?:మీటింగ్|సమావేశం|సభ) (?:అయిపోయింది|ముగిసింది|ముగించు|ముగించండి|క్లోజ్)|(?:मीटिंग|बैठक) (?:खत्म|बंद|ख़त्म|समाप्त)(?: कर (?:दो|दें))?)(?: please| now)?$/;

function complete(C: C, text: string, rules: Understood, hits: Hit[]) {
  const { ask } = C.s;
  if (ask && (yesReply(text) || cancelReply(text))) return true;
  if (rules.ignored || hits.some(h => !h.strong)) return false;
  const words = replyWords(text);
  if (rules.ask?.kind === 'close') return PLAIN_COMMAND.test(words);
  if (saysNo2(text) && words.split(' ').every(w => NO_WORDS.test(w))) return true;
  if (rules.ask?.kind === 'which' && rules.ask.names.length) return false;
  const rest = clean(text, C);
  const tokens = tokenize(rest);
  const roll = rules.acts.some(a => a.do === 'mark') && !rules.acts.some(a => a.do === 'pay' || a.do === 'loan')
    || (!rules.acts.length && !rules.ask && tokens.some(t => t.t === 'cmd' && (t.c === 'absent' || t.c === 'present')));
  if (roll) return tokens.every(t => t.t === 'sep'
    || (t.t === 'cmd' && (t.c === 'present' || t.c === 'absent'))
    || (t.t === 'word' && (FILLER.has(t.w) || JOIN.has(t.w) || ROLL_FILLER.has(t.w) || isRollWord(t.w))));
  if (ask && shortAnswer(C, ask, text) && !hits.some(h => !h.strong)) {
    if (ask.kind === 'which' && hits.length === 1 && !rest) return true;
    if (ask.kind === 'amount' && fieldOnly(text) && tokens.length === 1) return true;
    if (ask.kind === 'loan' && rules.acts.some(a => a.do === 'loan')) return true;
  }
  const loan = rules.ask?.kind === 'loan';
  const p = parsePayment(text, C);
  if (p.corrections.length || (!loan && p.doubt.length)) return false;
  const names = distinct(hits);
  if (names.length > 1 && !names.every(n => rules.acts.some(a => a.do === 'pay' && a.member === C.idOf[n]))) return false;
  const paidAll = fullPayment(text, p);
  return tokens.every(t => {
    if (t.t === 'word') return FILLER.has(t.w) || JOIN.has(t.w) || (paidAll && FULL_WORDS.has(t.w));
    if (t.t === 'field') return t.f !== 'loan' || loan;
    if (t.t === 'cmd') return t.c === 'rupee' || t.c === 'for' || (loan && (t.c === 'months' || t.c === 'want'))
      || (t.c === 'all' && paidAll) || (t.c === 'no' && !!C.s.last);
    return true;
  });
}

export function shouldRead(h: Heard, s: LiveState, rules: Understood): boolean {
  const text = h.alts[0]?.trim();
  if (s.meeting.locked || !text || MODEL_INSTRUCTION.test(text)) return false;
  const C = ctx(s);
  const hits = scan(text, C, true);
  if (complete(C, text, rules, hits)) return false;
  if (s.ask || hits.length || rules.acts.length || rules.ask || MEETING.test(text) || MONEY_WORD.test(text)
    || PAYMENT_ACTION.test(text) || RUPEES.test(text) || COLLECTION.test(text) || WHO_LEFT_RE.test(text) || ALL_RE.test(text)) return true;
  return tokenize(text).some(t => t.t === 'field' || t.t === 'num' || t.t === 'mult'
    || (t.t === 'cmd' && ['absent', 'present', 'close', 'balance', 'left'].includes(t.c)));
}

function readPay(C: C, p: ReadPayment, clear: string[], labels: Set<Field>, uncertain: boolean) {
  const id = C.idOf[p.member];
  const H: Partial<TurnValues> = {};
  for (const { f, pf } of CHIPS) {
    if (pf === 'loan' || p[pf] === undefined) continue;
    H[f] = p[pf];
    if (!labels.has(pf)) uncertain = true;
  }
  const loose = p.unlabelled === undefined ? [] : [p.unlabelled];
  const exact = p.unlabelled === total(dueValues(before(C, id).exp));
  const doubt = uncertain || !clear.includes(p.member) || (!p.all && !Object.keys(H).length && !exact);
  const plan = planFrom(C, id, { H, loose, all: !!p.all, money: true, fixes: [], doubt });
  // When a label or name was inferred, say the item as well as its value.
  const ask = plan.ask;
  if (doubt && ask?.kind === 'amount' && ask.why.includes('unsure') && !ask.why.includes('overpay')) {
    const base = C.s.meeting.turns[id];
    const fields = KEYS.filter(k => k in H || ask.values[k] !== (base?.values[k] ?? 0));
    if (fields.length === 1) {
      const field = fields[0];
      plan.say = line('sure', { name: p.member, field: FIELD_WORDS[field], n: inr(ask.values[field]) });
      if (!ask.why.includes(field)) ask.why.push(field);
    }
  }
  return { id, plan };
}

export function fromReading(h: Heard, s: LiveState, rules: Understood, reading: Reading | null): Understood {
  const C = ctx(s);
  if (s.meeting.locked) return ignore(C);
  const text = h.alts[0];
  const hits = scan(text, C);
  const clear = distinct(hits.filter(hit => hit.strong));
  const id = clear.length === 1 ? C.idOf[clear[0]] : null;
  const fallback = () => {
    const p = parsePayment(text, C);
    const numbers = tokenize(clean(text, C)).some(t => t.t === 'num' || t.t === 'mult');
    if (clear.length > 1 && (numbers || rules.acts.some(a => a.do === 'pay') || MONEY_WORD.test(text))) {
      if (!rules.ask && clear.every(n => rules.acts.some(a => a.do === 'pay' && a.member === C.idOf[n]))) return rules;
      return out(C, { current: null, ask: { kind: 'which', names: clear, heard: '' }, say: line('whichName', { names: clear.join(', ') }) });
    }
    if (id && numbers && rules.ignored && !roomTalk(text) && !QUESTION.test(text)
      && (MONEY_WORD.test(text) || /\bthrift\b/i.test(text) || PAYMENT_ACTION.test(text) || p.loose.length > 1 || p.doubt.includes('conflicting-amount'))) return repeatAmount(C, id);
    return rules;
  };
  if (!reading) return fallback();
  switch (reading.kind) {
    case 'chat': {
      const name = reading.unknown?.trim();
      if (name && !clear.length && name.length <= 60 && normalise(name).split(' ').every(possiblePayer)
        && (' ' + normalise(text) + ' ').includes(' ' + normalise(name) + ' ')) return missingPayer(C, name);
      return ignore(C);
    }
    case 'left': return whoLeft(C);
    case 'collected': return collectedAnswer(C);
    case 'balance':
    case 'due': {
      const member = reading.member && C.names.includes(reading.member) ? C.idOf[reading.member] : id ?? (!hits.length ? s.current : null);
      return member ? memberAnswer(C, member, reading.kind === 'balance') : out(C, { ask: { kind: 'which', names: clear, heard: text }, say: line('who') });
    }
    case 'close': return closeAsk(C);
    case 'yes':
    case 'no':
      // The model cannot consent on someone's behalf, even when a question is open.
      if (!s.ask || !shortAnswer(C, s.ask, text)) return ignore(C);
      return answer(h.alts, C, s.ask) ?? ignore(C);
    case 'undo':
      if (s.ask || !saysNo2(text) || hits.length) return rules;
      return undo(C, text, moneyOf(text, C, null, false)) ?? rules;
    case 'loan': {
      const l = reading.loan;
      if (!C.names.includes(l.member) || (id && id !== C.idOf[l.member]) || hasCmd(text, 'refuse')) return fallback();
      const member = C.idOf[l.member];
      const prev = s.ask?.kind === 'loan' && s.ask.member === member ? s.ask : null;
      return loanQuestion(C, member, l.amount ?? prev?.amount ?? null, l.months ?? prev?.months ?? null, l.purpose || prev?.purpose || '');
    }
    case 'attendance': {
      if (restQuestion(text)) return whoLeft(C);
      if (QUESTION.test(text)) return rules;
      const { absent = [], late } = reading;
      const present = reading.present?.[0] === '*' ? C.names.filter(n => !absent.includes(n)) : reading.present ?? [];
      const names = [...present, ...absent];
      if (!names.every(n => C.names.includes(n))) return fallback();
      if (clear.some(n => !names.includes(n))) return whichHeard(C, hits, text) ?? ignore(C);
      const everyone = names.length === C.names.length && absent.every(n => clear.includes(n));
      if (!everyone && names.some(n => !clear.includes(n))) {
        if (names.length !== 1 || clear.length) return rules;
        const status = absent.length ? 'absent' : late ? 'came late' : 'present';
        const name = names[0];
        const question = weakAsk(C, name, status);
        const statement = line(absent.length ? 'absent1' : 'present1', { name });
        question.say = Object.fromEntries(Object.entries(statement).map(([lang, value]) => [lang, value + '?'])) as Texts;
        return question;
      }
      return markFrom(C, present.map(n => C.idOf[n]), absent.map(n => C.idOf[n]), late ? 'late' : undefined) ?? rules;
    }
    case 'payment': {
      const payments = reading.payments;
      if (!payments.length || payments.some(p => !C.names.includes(p.member)) || clear.some(n => !payments.some(p => p.member === n))) return fallback();
      const best = chooseAlternative(h.alts, {}, undefined, C.names);
      const uncertain = QUESTION.test(text) || !!best.ambiguous || altsDisagree(h.alts, C, best.ambiguous);
      const labels = new Set<Field>();
      for (const t of tokenize(clean(text, C))) if (t.t === 'field') labels.add(t.f);
      if (/\bthrift\b/i.test(text)) labels.add('savings');
      const plans = payments.map(p => {
        const proposal = readPay(C, p, clear, labels, uncertain);
        const previous = rules.acts.find(a => a.do === 'pay' && a.member === proposal.id);
        const proposed = proposal.plan.acts.find(a => a.do === 'pay');
        if (previous?.do === 'pay' && proposed && !sameValues(previous.values, proposed.values)) {
          return readPay(C, p, clear, labels, true);
        }
        return proposal;
      });
      return payAcross(C, plans);
    }
  }
}
