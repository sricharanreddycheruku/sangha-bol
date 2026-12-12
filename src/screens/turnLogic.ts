import type { Expected, Lang, TurnValues } from '../ledger';
import { PURPOSES, chooseAlternative, harmlessYes, hasCmd, knownWord, matchName, normalise, parseLoanRequest, parseNumber, parseUtterance, phon, tokenize, transliterate, type Field, type Parsed } from '../parser';
import { MAX_MISSES } from '../app/auto';
import { t, inr, turnHint, type LabelKey } from '../i18n';
import { str, strT } from './strings';
import { LANGS } from '../lang';
import { ui } from '../app/uiStrings';

const everyLang = (one: (l: Lang) => string) => Object.fromEntries(LANGS.map((l) => [l, one(l)])) as Record<Lang, string>;

export interface ChipRef { f: keyof TurnValues; pf: Field }
export interface Fix { from: number; to: number; field?: Field }

export type Applied =
  | { kind: 'ok'; h: Partial<TurnValues>; touched: (keyof TurnValues)[] }
  | { kind: 'nomatch'; from: number }
  /** two or more fields hold the old amount: the secretary picks; rest starts with the correction that is waiting */
  | { kind: 'tie'; h: Partial<TurnValues>; touched: (keyof TurnValues)[]; options: ChipRef[]; rest: Fix[] };

/**
 * Apply one utterance to the amounts on screen: every named field first, then each correction
 * to the one field it names, or to the one field that holds the old amount. Nothing is guessed.
 */
export function applyUtterance(base: Partial<TurnValues>, fields: Partial<Record<Field, number>>, fixes: Fix[], chips: ChipRef[]): Applied {
  const h = { ...base };
  const touched: (keyof TurnValues)[] = [];
  for (const c of chips) {
    const v = fields[c.pf];
    if (v !== undefined) { h[c.f] = v; touched.push(c.f); }
  }
  for (let i = 0; i < fixes.length; i++) {
    const fx = fixes[i];
    const hits = fx.field ? chips.filter((c) => c.pf === fx.field) : chips.filter((c) => h[c.f] === fx.from);
    if (hits.length === 0) return { kind: 'nomatch', from: fx.from };
    if (hits.length > 1) return { kind: 'tie', h, touched, options: hits, rest: fixes.slice(i) };
    h[hits[0].f] = fx.to; touched.push(hits[0].f);
  }
  return { kind: 'ok', h, touched };
}

/** Only the four amounts of a saved turn, so a correction does not carry over flags, input source or the old expected values. */
export const amountsOf = (v: Record<string, unknown>): TurnValues =>
  ({ savings: Number(v.savings), principal: Number(v.principal), interest: Number(v.interest), fine: Number(v.fine) });

/** How much of the principal is more than the member still owes (0 when it fits). */
export const overpayOf = (principal: number, owed: number) => Math.max(0, principal - owed);

/**
 * The member a turn sentence names. Absent members are matched too, so "Lakshmi 150" on someone
 * else's turn is never given to the member on screen when Lakshmi is away today. Members who left the group
 * (gone) are matched for the same reason.
 */
export function namedIn(said: string, present: string[], absent: string[], gone: string[] = []):
  { kind: 'ask'; names: string[] } | { kind: 'absent' | 'present' | 'gone'; name: string } | null {
  const all = [...present, ...absent, ...gone];
  // a short word ("आज", today) is too little to move to another member unless it is a whole name word
  const key = (w: string) => phon(/[a-z]/.test(w) ? w : transliterate(w));
  const parts = new Set(all.flatMap((n) => normalise(n).split(' ').map(key)));
  const strong = normalise(said).split(' ').filter((w) => key(w).length >= 4 || parts.has(key(w))).join(' ');
  if (!strong) return null;
  const r = matchName(strong, all);
  if (r.ambiguous) return { kind: 'ask', names: r.close };
  if (!r.best) return null;
  return { kind: gone.includes(r.best) ? 'gone' : absent.includes(r.best) ? 'absent' : 'present', name: r.best };
}

/** Where a member is today: here, marked absent, gone home early, or out of the group. */
export const awayKind = (M: { attendance: Record<string, string>; left?: Record<string, string> }, id: string, exited: boolean): 'here' | 'absent' | 'left' | 'gone' =>
  exited ? 'gone' : M.attendance[id] !== 'present' ? 'absent' : M.left?.[id] ? 'left' : 'here';

/** The field that has an amount due when it is the only one, else undefined. */
export function onlyDue(exp: Partial<Record<Field, number>>): Field | undefined {
  const due = (Object.keys(exp) as Field[]).filter((f) => Number(exp[f]) > 0);
  return due.length === 1 ? due[0] : undefined;
}

/** "nenu vanda kattanu" with 100 due only as savings: the one field whose due is exactly that amount. */
export function sameAsDue(exp: Partial<Record<Field, number>>, loose: number[]): Field | undefined {
  if (loose.length !== 1) return undefined;
  const hit = (Object.keys(exp) as Field[]).filter((f) => Number(exp[f]) > 0 && exp[f] === loose[0]);
  return hit.length === 1 ? hit[0] : undefined;
}

/** "Saraswathi paid 200" when only savings is due: the lone amount goes there and is read back to confirm. */
export function loneToDue(p: Parsed, due?: Field): Parsed {
  if (!due || p.loose.length !== 1 || Object.keys(p.fields).length || p.corrections.length || p.doubt.length) return p;
  return { ...p, fields: { [due]: p.loose[0] }, loose: [] };
}

/**
 * A savings or instalment amount that is the amount due with a zero lost or added, or "hundred" or
 * "thousand" dropped or added (50 or 5,000 for 500), or an interest that is a rate said as rupees: returns the amount
 * due to ask about, else null.
 */
export function suspectOf(field: Field, heard: number, exp: Partial<Record<Field, number>>): number | null {
  const due = Number(exp[field]);
  // "vaddi okka rupayi" is how the rate is said (1 rupee per hundred), and "noota okka" is 101: when the interest due is
  // not that small, ask about the amount due instead of saving 1 or 101
  if (field === 'interest' && heard !== due && due >= 0 && (due === 0 || due >= 10) && ((heard > 0 && heard <= 5) || (heard > 100 && heard <= 105))) return due;
  if ((field !== 'savings' && field !== 'instalment') || !(due > 0) || !(heard > 0) || heard === due) return null;
  return [10, 100, 1000].some((k) => heard === due * k || heard * k === due) ? due : null;
}

/** How long after a save a correction word still goes back to the member just saved. */
export const FIX_MS = 10000;
const PREV = /ఇంతకు ముందు|ముందు వాళ్ళ|ముందుది|ముందు దాని|intaku mundu|\bmundudi\b|\bmundu daani\b|पिछल|पीछे|pichl|pichhl|\bpeeche\b|\bpichhe\b|వెనక్కి|\bvenakki\b|\bprevious\b|\blast one\b|\bundo\b|\blast entry\b/i;
const UNDO = /కాదు|తప్పు|సరిచేయ|नहीं|नही|गलत|सुधार|\b(kaadu|kadu|kaadandi|tappu|wrong|no|nahi|nahin|galat|sudharo|sudhaar)\b|\bcorrect (it|that)\b|\bsari ?cheyy?i?\b/i;
// the seven added languages: their "wrong" words anywhere, and a bare "no" as a whole word
const UNDO_MORE = /ভুল|ঠিক নয়|ঠিক না|चूक|बरोबर नाही|ખોટું|ખોટુ|બરાબર નથી|ଭୁଲ|ଠିକ୍ ନୁହେଁ|தவறு|சரியில்லை|ತಪ್ಪು|ಸರಿಯಿಲ್ಲ|തെറ്റ്|ശരിയല്ല|(?:^|\s)(?:না|नाही|ના|ନା|ନାହିଁ|இல்லை|ಇಲ್ಲ|ഇല്ല)(?=[\s,.!?।]|$)/;
/** "previous", "intaku mundudi", "pichla": the member before this one. */
export const saysPrevious = (text: string) => PREV.test(text);
/** "kaadu", "tappu", "wrong", "correct it" and the like: something just said or saved is wrong. */
export const saysUndo = (text: string) => !harmlessYes(text) && (UNDO.test(text) || UNDO_MORE.test(text));
/** Only a yes, no, wrong or other command word, no amount: such a short answer is dropped as an echo only by time. */
export const plainCmd = (text: string, p: Parsed) =>
  !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length && (p.cmds.length > 0 || saysNo(text) || saysUndo(text));
/** A no to the question on screen: the usual no words, and "wrong", "tappu" or "correct it" said instead. */
export const saysNo = (text: string) => hasCmd(text, 'no') || saysUndo(text);
/** "kaadu" or "vaddu" alone to "which one is ₹X?" or "which member?": that question is dropped. An amount with it is an answer. */
export const dropsAsk = (text: string, p: Parsed) =>
  (saysNo(text) || hasCmd(text, 'refuse')) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length;
/**
 * A no to "Which one is right?" over guesses that disagree: the question is dropped. Not when the guesses were a yes
 * against a no, where the no is one of the answers, and not for "nahi aayi", which says absent.
 */
export function dropsPick(text: string, p: Parsed, choices: string[]): boolean {
  const yes = (c: string) => hasCmd(c, 'yes') || hasCmd(c, 'given');
  const no = (c: string) => saysNo(c) || hasCmd(c, 'refuse');
  if (!choices.length || (choices.some(yes) && choices.some(no))) return false;
  return dropsAsk(text, p) && !hasCmd(text, 'present') && !hasCmd(text, 'absent');
}

const SKIP = /తర్వాత (చూద్దాం|చేద్దాం)|తరువాత (చూద్దాం|చేద్దాం)|बाद में|इसको छोड़|\b(isko chhod\w*|skip|come back later|baad me(i?n)?|ta(ru|r)vaa?ta (chuddam|cheddam))\b/i;
// a bare "tarvata" is "next", which at a read-back asks for a yes, so only the English word stands alone
const LATER = /^\s*(later|do it later)\s*[.!]?\s*$/i;
/** "tarvata chuddam", "baad mein", "skip": leave this member for later, as the Skip button does. */
export const saysSkip = (text: string) => SKIP.test(text) || LATER.test(text);
const LOAN_WORD = /అప్పు|లోన్|कर्ज|क़र्ज़|क़र्ज|लोन|\b(appu|loan|karza|karz|karj|qarz|qarza)\b/i;
const WHOLE = /మొత్తం|పూర్తిగా|తీర్చ|पूरा|पूरी|चुका दिया|\b(motham|mottham|moththam|purthiga|poorthiga|teerch\w*|tirch\w*|poora|pura|puri|full|whole|entire|close|closed|clear|cleared|settle|settled|chuka diya)\b/i;
const NOT_CLOSE = /కావాలి|ఇవ్వండి|चाहिए|दे दो|नहीं|లేదు|\b(kavali|kaavali|chahiye|want|need|give|new|not|nahi|ledu|didn.?t)\b/i;
/**
 * "appu motham kattesindi", "poora loan chuka diya", "close her loan": she pays off the whole loan today.
 * Only a loan word with a whole or close word, and no request or not; the amount is what the books say she owes, read back first.
 */
// "full loan instalment paid", "appu kisti motham kattindi": the whole instalment, not the whole loan
const INSTALMENT_WORD = /వాయిదా|కిస్తీ|किस्त|क़िस्त|\b(kisti|kishti|kist|kisth|instalment|instalments|installment|installments|emi|vayida|vaayidha|vaida)\b/i;
export const closesLoan = (text: string) => LOAN_WORD.test(text) && WHOLE.test(text) && !NOT_CLOSE.test(text) && !INSTALMENT_WORD.test(text);

/** "malli cheppu", "phir se bolo", "dobara", "repeat": say the last question or read-back again. A no is never a repeat. */
export const saysRepeat = (text: string, p: Parsed) => !saysNo(text) && (p.cmds.includes('repeat') || /दोबारा|\bdobara\b/i.test(text));

const NOTHING = /ఏమీ (కట్టలేదు|ఇవ్వలేదు|లేదు)|కట్టలేదు|कुछ नहीं|नहीं दिया|\b(kattaledu|kuch nahi?n?|nahi?n? diya|(paid|gave) nothing|did ?n.?t pay|not paid)\b|^\s*nothing( (this|today|this month|for now))?\s*$/i;
// "emi kattaledu" (paid nothing): the Telugu "emi" (anything) is not the English EMI
const NOTHING_EMI = /(?:^|\s)(?:emi|emee|yemi|ఏమీ|ఏమి) (?:kattaledu|ivvaledu|ledu|కట్టలేదు|ఇవ్వలేదు|లేదు)(?=\s|$)/i;
const NONE_WORD = /^(లేదు|ledu|ledhu|nahi|nahin|नहीं|नही|కట్టలేదు|kattaledu|nil|নেই|নাই|नाही|નથી|ନାହିଁ|இல்லை|ಇಲ್ಲ|ഇല്ല)$/i;
const FILLER = /^(ఈ|ee|is|this|month|इस|और|aur|and|కూడా|kuda|kooda|bhi|भी)$/i;
const ALL_FIELDS: Field[] = ['savings', 'instalment', 'interest', 'fine'];
/**
 * "podupu ledu", "vayida kattaledu", "bachat nahi": that field is 0; "emi kattaledu" or "paid nothing" with no money
 * word: all four are 0. Returns null when there is a number, a loan word or any other word, and for "kaadu", "no" or
 * "galat", which say an amount is wrong rather than nothing.
 */
export function noneOf(text: string): Partial<Record<Field, number>> | null {
  if (/కాదు|गलत|\b(kaadu|kadu|kaadandi|galat|no|not (the|this))\b/i.test(text)) return null;
  const words = text.toLowerCase().replace(/[,.;:!?।]/g, ' ').split(/\s+/).filter(Boolean);
  const toks = tokenize(text);
  if (toks.some((k) => k.t === 'num' || k.t === 'mult' || (k.t === 'field' && k.f === 'loan'))) return null;
  if (NOTHING_EMI.test(text)) return Object.fromEntries(ALL_FIELDS.map((f) => [f, 0]));
  if (!toks.some((k) => k.t === 'field')) return NOTHING.test(text) ? Object.fromEntries(ALL_FIELDS.map((f) => [f, 0])) : null;
  const out: Partial<Record<Field, number>> = {};
  for (let i = 0; i < words.length; i++) {
    const k = tokenize(words[i]);
    // a two-word money word ("appu vayida") is read as one
    const k2 = i + 1 < words.length ? tokenize(words[i] + ' ' + words[i + 1]) : [];
    const two = k2.length === 1 && k2[0].t === 'field' && !(k.length === 1 && k[0].t === 'field' && k[0].f !== 'loan');
    const f = two ? k2[0] : k.length === 1 && k[0].t === 'field' ? k[0] : null;
    if (f && f.t === 'field') {
      const j = i + (two ? 2 : 1);
      if (j >= words.length || !NONE_WORD.test(words[j])) return null;
      out[f.f] = 0; i = j;
      continue;
    }
    if (!FILLER.test(words[i]) && !(k.length === 1 && k[0].t === 'cmd' && k[0].c === 'months')) return null;
  }
  return Object.keys(out).length ? out : null;
}

/** The answer to "Switch to Lakshmi?": a no or a refusal keeps the loan on screen, a yes switches, anything else is neither. */
export const switchReply = (text: string): 'yes' | 'no' | null =>
  saysNo(text) || hasCmd(text, 'refuse') ? 'no' : hasCmd(text, 'yes') ? 'yes' : null;

/** "12 months" or "make it 6000" once a loan waits for its decision: the fields it changes, or null when
 *  the words decide the loan instead. */
export function loanEdit(text: string): { amount?: number; months?: number; purpose?: string } | null {
  if (hasCmd(text, 'given') || hasCmd(text, 'refuse') || hasCmd(text, 'nextmonth')) return null;
  const r = parseLoanRequest(text);
  const out: { amount?: number; months?: number; purpose?: string } = {};
  if (r.amount && r.amount > 0) out.amount = r.amount;
  if (r.months && r.months >= 1) out.months = r.months;
  if (r.purpose && out.amount) out.purpose = r.purpose;
  return out.amount || out.months ? out : null;
}

/** The member saved last, kept for the page's session so a reload right after a save keeps the correction window.
 *  at: wall clock; page and t: the page it was saved on (performance.timeOrigin) and performance.now() there. */
export interface LastSave { meetingId: string; id: string; entry: string; at: number; page?: number; t?: number; saved: number[]; line?: { text: string; flags: Partial<Record<Lang, string>> } }

/** How far the phone clock may step back (a time sync) between a save and the reload. */
const CLOCK_BACK_MS = 2000;

/** Time since the save: by the page's own clock while still on the page it was saved on, which never steps back;
 *  after a reload by the wall clock, where a step back of up to CLOCK_BACK_MS counts as no time. */
export function saveAge(k: LastSave, now: number, page?: number, t?: number): number {
  if (page !== undefined && t !== undefined && k.page === page && typeof k.t === 'number') return t - k.t;
  const d = now - k.at;
  return d < 0 && d >= -CLOCK_BACK_MS ? 0 : d;
}

/** The saved line with its Fix button for a kept save, shown for what is left of her correction window. */
export function savedLineOf(k: LastSave | null, lang: Lang, age = 0): { text: string; flags: string; id: string; left: number } | null {
  if (!k || typeof k.line?.text !== 'string') return null;
  const f = k.line.flags?.[lang];
  return { text: k.line.text, flags: typeof f === 'string' ? f : '', id: k.id, left: Math.min(FIX_MS, Math.max(0, FIX_MS - age)) };
}

/** The kept save while it is inside FIX_MS and still the newest turn of the meeting: her entry unchanged, no one saved after her.
 *  Newest is by place in the log, not by entry time, since the clock can step back between two saves. */
export function lastSaveKept(k: LastSave | null, meetingId: string, turns: Record<string, { id: string; seq: number }>, now: number, page?: number, t?: number): LastSave | null {
  if (!k || k.meetingId !== meetingId || !Array.isArray(k.saved)) return null;
  const age = saveAge(k, now, page, t);
  if (!(age >= 0 && age <= FIX_MS)) return null;
  const own = turns[k.id];
  if (!own || own.id !== k.entry) return null;
  return Object.values(turns).some((e) => e !== own && e.seq > own.seq) ? null : k;
}

/**
 * True when a sentence said on a new member's turn is really a correction of the member saved just before:
 * a "previous" word, or, within FIX_MS of that save and with nothing heard yet on this turn, a correction word or a
 * correction whose old amount is one of her saved amounts. A correction of an amount she did not save stays here.
 */
export function toLast(text: string, p: Parsed, s: { age: number; saved: number[]; empty: boolean }): boolean {
  if (!s.empty) return false;
  if (saysPrevious(text)) return true;
  if (s.age > FIX_MS) return false;
  if (p.corrections.length) return p.corrections.every((c) => s.saved.includes(c.from));
  return saysUndo(withoutNone(text));
}

/** The sentence without "kist nahi", "no fine" or "kuch nahi diya", which say an amount is nothing, not that the last save was wrong. */
function withoutNone(text: string): string {
  const words = text.replace(new RegExp(NOTHING.source, 'gi'), ' ').replace(/[,.;:!?।]/g, ' ').split(/\s+/).filter(Boolean);
  const field = (w?: string) => { const k = w ? tokenize(w) : []; return k.length === 1 && k[0].t === 'field'; };
  return words.filter((w, i) => !((NONE_WORD.test(w) && field(words[i - 1])) || (/^no$/i.test(w) && field(words[i + 1])))).join(' ');
}

/**
 * A yes or "next" with no amount on a turn that is already saved: the meeting moves on and nothing new is saved.
 * This holds for a saved turn reopened by "pichla" or "kaadu" that has not been changed yet, so "sare" keeps it.
 */
export function movesOn(p: Parsed, s: { stage: 'idle' | 'confirm' | 'saved'; done: boolean; correcting: boolean }): boolean {
  if (p.corrections.length || Object.keys(p.fields).length || !(p.cmds.includes('yes') || p.cmds.includes('next'))) return false;
  return s.stage === 'saved' || (s.done && (!s.correcting || s.stage === 'idle'));
}

/**
 * An amount far above what is due, so a plain yes to the whole read-back never saves it: savings or fine five times
 * the due or more, instalment or interest more than ten times, and, in a field with nothing due, more than ten times
 * the group's monthly savings (at least ₹1,000). A lost or added zero (1,000 for 100) is asked as a slip instead.
 */
export function bigOf(field: Field, heard: number, exp: Partial<Record<Field, number>>): boolean {
  if (field === 'loan' || !(heard > 0) || suspectOf(field, heard, exp) !== null) return false;
  const due = Number(exp[field]) || 0;
  if (due > 0) return field === 'savings' || field === 'fine' ? heard >= 5 * due : heard > 10 * due;
  return heard > 10 * Math.max(Number(exp.savings) || 0, 100);
}

/** A line the roll call leaves for the first turn to say before her name ("12 present"), so the two are one sentence. */
export const turnLead: { t: Record<Lang, string> | null } = { t: null };

const WAIT = /\b(wait|hold on|aagu|aapu|aagandi|ruko|ruk jao)\b|ఆగు|ఆగండి|ఆపు|रुको|रुक जाओ/giu;
/** "aagu", "wait" or "ruko" inside a sentence: the words without it, and whether it was there. */
export function withoutWait(text: string): { text: string; wait: boolean } {
  const rest = text.replace(WAIT, ' ').replace(/\s+/g, ' ').trim();
  return { text: rest, wait: rest !== text.replace(/\s+/g, ' ').trim() };
}

/** A sound-alike amount kept from two guesses ("70, not 90"), said in the read-back instead of asked on its own. */
export interface Alike { field: Field | null; a: number; b: number }

const FOLD: { f: keyof TurnValues; pf: Exclude<Field, 'loan'>; ex: keyof Expected }[] = [
  { f: 'savings', pf: 'savings', ex: 'savings' }, { f: 'principal', pf: 'instalment', ex: 'instalment' },
  { f: 'interest', pf: 'interest', ex: 'interest' }, { f: 'fine', pf: 'fine', ex: 'fine' },
];

/**
 * Every doubt about a turn, folded into its one read-back so a plain yes accepts all of it: an amount that looks like
 * the due with a zero lost or added, an amount far above the due, a sound-alike number, and more instalment than she
 * owes (cut to what she owes, 0 with no loan). Returns the values to read back and save, the lines said before the
 * read-back, and the far-above fields the read-back has now put to her.
 */
export function foldDoubts(v: TurnValues, exp: Expected, owed: number, alike?: Alike | null): { v: TurnValues; notes: Record<Lang, string>[]; big: (keyof TurnValues)[] } {
  const out = { ...v };
  const notes: Record<Lang, string>[] = [];
  const big: (keyof TurnValues)[] = [];
  if (out.principal > owed) {
    notes.push(owed > 0 ? everyLang((l) => ui('noteOwed', l, { owed: inr(owed) })) : everyLang((l) => ui('noteNoLoan', l)));
    out.principal = owed;
  }
  const due = exp as unknown as Partial<Record<Field, number>>;
  for (const c of FOLD) {
    const heard = out[c.f];
    if (alike && alike.field === c.pf && alike.a === heard) {
      notes.push(everyLang((l) => ui('noteAlike', l, { field: t(LABEL[c.pf], l), a: inr(alike.a), b: inr(alike.b) })));
      continue;
    }
    const slip = suspectOf(c.pf, heard, due) !== null;
    const far = bigOf(c.pf, heard, due);
    if (far) big.push(c.f);
    if (slip || far) notes.push(everyLang((l) => ui('noteUsual', l, { field: t(LABEL[c.pf], l), heard: inr(heard), due: inr(exp[c.ex]) })));
  }
  return { v: out, notes, big };
}

/** "Savings ₹2,00,000? Usually ₹100. Say yes to keep it", and after a no "OK. How much savings?", with the field in each language. */
export function bigText(k: 'bigAsk' | 'bigNo', field: Exclude<Field, 'loan'>, heard = 0, due = 0): Record<Lang, string> {
  const one = (l: Lang) => { const f = t(LABEL[field], l); return str(k, l, { field: k === 'bigNo' && l === 'en' ? f.toLowerCase() : f, heard: inr(heard), due: inr(due) }); };
  return everyLang(one);
}

/** The answer to "who is left?": how many and their names, or that no one is left. */
export const leftLine = (names: string[]): Record<Lang, string> =>
  names.length ? strT('leftList', { n: names.length, names: names.join(', ') }) : strT('leftNone');

/**
 * How likely the heard turn is wrong, 0 to 1: the recognizer's guesses that read differently, words not
 * understood, or a doubt or correction in the parse. Below SURE_RISK the short read-back is enough.
 */
export function turnRisk(alts: string[], p: Parsed): number {
  if (p.doubt.length || p.corrections.length) return 1;
  const key = (x: Parsed) => JSON.stringify([Object.entries(x.fields).sort(), x.loose, x.cmds.includes('yes')]);
  const k = key(p);
  const agree = alts.length ? alts.filter((a) => key(chooseAlternative([a], {}).parsed) === k).length / alts.length : 1;
  return Math.max(1 - agree, p.words.length ? 0.3 : 0);
}
export const SURE_RISK = 0.2;

/** Every field is exactly what is due and something is due. */
export const allAsDue = (v: TurnValues, due: TurnValues): boolean =>
  (Object.keys(due) as (keyof TurnValues)[]).every((f) => v[f] === due[f]) && Object.values(due).some((x) => x > 0);

/** "All as due, Lakshmi, 100, 1,000, 70. Correct?" for a sure turn that matches the dues. */
export const shortReadBack = (name: string, v: TurnValues): Record<Lang, string> =>
  strT('readShort', { name, amounts: [v.savings, v.principal, v.interest, v.fine].filter((x) => x > 0).map(inr).join(', ') });

export interface Span { from: number; to: number; field: Field }
const JOIN = new Set(['and', 'aur']);

/**
 * Where in the heard text each amount came from, so the heard line can mark those words. A run of number words
 * is tried longest first and kept only when it equals an amount on screen that is not marked yet; a money word right
 * before it ("podupu 200") is marked with it and decides the field when two fields hold the same amount.
 */
export function spansOf(text: string, fields: Partial<Record<Field, number>>): Span[] {
  const words = [...text.matchAll(/\S+/g)].map((m) => {
    const w = m[0].replace(/[,.;:!?।"“”']+$/u, '');
    return { w, from: m.index!, to: m.index! + w.length };
  }).filter((x) => x.w);
  const toks = words.map((x) => tokenize(x.w));
  const isNum = (i: number) => toks[i].length > 0 && toks[i].every((k) => k.t === 'num' || k.t === 'mult');
  const isJoin = (i: number) => JOIN.has(words[i].w.toLowerCase());
  // the money word before word i, one word or two ("appu vayida"): its field and where it starts
  const before = (i: number): { f: Field; at: number } | undefined => {
    for (const n of [2, 1]) {
      if (i - n < 0) continue;
      const k = tokenize(words.slice(i - n, i).map((x) => x.w).join(' '));
      if (k.length === 1 && k[0].t === 'field') return { f: k[0].f, at: i - n };
    }
  };
  const used = new Set<Field>();
  const out: Span[] = [];
  for (let i = 0; i < words.length; i++) {
    if (!isNum(i)) continue;
    let end = i;
    while (end + 1 < words.length && end - i < 5 && (isNum(end + 1) || (isJoin(end + 1) && end + 2 < words.length && isNum(end + 2)))) end++;
    for (let j = end; j >= i; j--) {
      if (!isNum(j)) continue;
      const v = parseNumber(words.slice(i, j + 1).map((x) => x.w).join(' '));
      const named = before(i);
      const field = named && !used.has(named.f) && fields[named.f] === v ? named.f
        : (Object.keys(fields) as Field[]).find((f) => !used.has(f) && fields[f] === v);
      if (!field) continue;
      used.add(field);
      // the money word is marked only when it is not already inside the span before
      const at = named?.f === field && (!out.length || out[out.length - 1].to <= words[named.at].from) ? named.at : i;
      out.push({ from: words[at].from, to: words[j].to, field });
      i = j;
      break;
    }
  }
  return out;
}

/**
 * Misses in a row on a voice screen. An answer that was understood starts the count again; from MAX_MISSES on
 * the screen stops asking to repeat and points to the keypad or the buttons instead (steer).
 */
export function missCount(prev: number, understood: boolean): { n: number; steer: boolean } {
  const n = understood ? 0 : prev + 1;
  return { n, steer: n >= MAX_MISSES };
}

const LABEL: Record<Exclude<Field, 'loan'>, LabelKey> = { savings: 'savings', instalment: 'instalment', interest: 'interest', fine: 'fine' };
/** The heard words for a reply, cut short so the reply stays quick to say. */
export const shortSaid = (s: string) => { const w = s.trim().split(/\s+/); return w.length > 6 ? w.slice(0, 6).join(' ') + '…' : s.trim(); };

/**
 * What to say when words were heard but not understood: the words heard, then the piece that is missing
 * ("podupu" with no amount: how much savings?), a whole amount when the amount was a range, a sign or paise,
 * else the usual answer as the guess (all as due? say yes, or save the read-back when one is waiting).
 * ask: the field whose amount is missing.
 */
export function missReply(said: string, p: Parsed, due: Partial<Record<Field, number>>, confirming = false): { texts: Record<Lang, string>; heard: Record<Lang, string>; ask?: Exclude<Field, 'loan'> } {
  const s = shortSaid(said);
  const heard = strT('missHeard', { said: s });
  const toks = tokenize(said);
  const noNum = !toks.some((k) => k.t === 'num' || k.t === 'mult');
  const money = toks.find((k) => k.t === 'field' && k.f !== 'loan');
  const f = money?.t === 'field' && money.f !== 'loan' ? money.f : undefined;
  if (f && (noNum || p.doubt.includes('unresolved'))) {
    const one = (l: Lang) => str('missField', l, { said: s, field: t(LABEL[f], l) });
    return { texts: everyLang(one), heard, ask: f };
  }
  // a read-back is waiting: a yes saves what is shown, so the guess is to save it
  if (confirming) return { texts: strT('missSave', { said: s }), heard };
  if (p.doubt.length) return { texts: strT('missWhole', { said: s, sav: inr(Number(due.savings) || 100) }), heard };
  return { texts: strT('missGuess', { said: s }), heard };
}

// "how much should she pay", "entha kattali", "kitna dena hai": a question about this month's dues, with no amount in it
const DUE_Q = /ఎంత|कितना|कितनी|कितने|\b(how much|what(?:'s| is)? (?:due|owed|her dues?)|owe|owes|dues?|should (?:she|i|we) pay|to pay|entha|enta|kitna|kitni|kitne)\b/i;
export const asksDue = (text: string, p: Parsed) =>
  DUE_Q.test(normalise(text)) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length;
// "all paid", "paid in full", "same as usual", "sab de diya", "anni kattindi": she paid everything due, read back before a yes
const ALL_PAID = /అన్నీ కట్టింది|అన్నీ కట్టారు|అన్ని కట్టింది|सब दे दिया|सब दिया|पूरा दे दिया|पूरा दिया|हमेशा की तरह|\b(all paid|all dues paid|dues paid|paid all|paid everything|everything paid|paid in full|paid full|full paid|full payment|same as usual|as usual|like always|like every month|sab de diya|sab diya|poora de diya|pura de diya|poora diya|pura diya|anni kattindi|anni kattaru|anni kattesindi|anni ichindi)\b/i;
export const saysAllPaid = (text: string, p: Parsed) =>
  ALL_PAID.test(normalise(text)) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length && !hasCmd(text, 'no');
/** The dues of the member on screen, said back to a question, then the usual "all as due? say yes" ending of each language. */
export function dueAnswer(name: string, e: { savings: number; instalment: number; interest: number }): Record<Lang, string> {
  return everyLang((l) => {
    const g = str('missGuess', l), i = g.indexOf('"{said}"');
    const rest = i < 0 ? '' : g.slice(i + 8);
    const stop = /^\s*([.।])/.exec(rest)?.[1] ?? '.';
    return `${name}: ${turnHint(l, e).slice(1, -1)}${stop} ${rest.replace(/^[\s.।]+/, '')}`.trim();
  });
}

/** The words inside a hint, which may be plain text or a small element, for a button's spoken label. */
export function textOf(x: unknown): string {
  if (x === null || x === undefined || typeof x === 'boolean') return '';
  if (typeof x === 'string' || typeof x === 'number') return String(x);
  if (Array.isArray(x)) return x.map(textOf).join('');
  if (typeof x === 'object' && 'props' in x) return textOf((x as { props: { children?: unknown } }).props.children);
  return '';
}

/** The tapped button that had focus is gone (saved, moved on): focus sits on the page itself. */
export const focusLost = (active: Element | null, body: Element | null) => !active || active === body;

/** A late answer (the AI backup) is used only while the same member is still on screen. */
export const whileOn = <T,>(cur: { current: T }, id: T, f: (x: string[]) => void) => (x: string[]) => { if (cur.current === id) f(x); };

/** Heard word -> member id, learned on this phone when the secretary picked the member a spoken word did not match. */
export type Aliases = Record<string, string>;
export const ALIAS_MAX = 50;
const HONOUR = new Set(['garu', 'gaaru', 'gari', 'akka', 'akkaa', 'amma', 'ama', 'madam', 'mam', 'ji', 'jee', 'didi', 'deedee', 'behen', 'bahan', 'sister', 'aunty', 'bhabhi']);
// joining words ("Lakshmi ko", "for buffalo") that are never part of a name
const LINK = new Set(['को', 'के', 'का', 'की', 'लिए', 'ने', 'से', 'ko', 'ke', 'ka', 'ki', 'liye', 'ne', 'se', 'to', 'for', 'of', 'the', 'kosam', 'కోసం', 'కి', 'కు']);
const TO_END = /(గారికి|గారికీ|కి|కు|కీ|gaariki|gariki|ki|ku|kee)$/;
// "లచ్చికి" and "లచ్చి" are the same word heard: the word for "to" is not kept
const stemWord = (w: string) => { const b = w.replace(TO_END, ''); return b.length >= 2 ? b : w; };
const wordsOf = (s: string) => normalise(s).split(' ').filter((w) => w && w !== ',');

/**
 * The word to remember for `chosen` after the secretary picked her for what was said, or null. Never a number,
 * command, money or purpose word, an honorific, a word of any member's name, or anything when a word in the
 * sentence already matches a member; with several unknown words, only the one that sounds closest to her.
 */
export function aliasWord(said: string, names: string[], chosen: string): string | null {
  const parts = new Set(names.flatMap(wordsOf));
  const words = wordsOf(said).filter((w) => w.length >= 2 && parseNumber(w) === null && !knownWord(w) && !HONOUR.has(transliterate(w)) && !LINK.has(w)
    && !Object.hasOwn(PURPOSES, w) && !parts.has(w) && !parts.has(stemWord(w)));
  const hits = words.map((w) => ({ w, r: matchName(w, names) }));
  if (!hits.length || hits.some((h) => h.r.best && !h.r.ambiguous)) return null;
  const near = hits.length === 1 ? hits : hits.filter((h) => (h.r.ambiguous ? h.r.close.includes(chosen) : h.r.close[0] === chosen));
  return near.length === 1 ? stemWord(near[0].w) : null;
}

/** The map with word -> id added as the newest; the oldest go past ALIAS_MAX. */
export function learnAlias(map: Aliases, word: string, id: string): Aliases {
  const next = Object.fromEntries(Object.entries(map).filter(([w]) => w !== word));
  next[word] = id;
  const keys = Object.keys(next);
  return Object.fromEntries(keys.slice(Math.max(0, keys.length - ALIAS_MAX)).map((k) => [k, next[k]]));
}

/**
 * What was said with a learned word swapped for her name, so the usual name match finds her. A name already heard
 * clearly (said in full or close enough) is kept as it is, and so is a sentence with no learned word.
 */
export function withAlias(said: string, members: { id: string; name: string }[], map: Aliases): string {
  const r = matchName(said, members.map((m) => m.name));
  if (r.best && !r.ambiguous) return said;
  const words = wordsOf(said);
  for (const w of words) {
    const id = Object.hasOwn(map, stemWord(w)) ? map[stemWord(w)] : undefined;
    const m = members.find((x) => x.id === id);
    if (m) return words.map((x) => (x === w ? m.name : x)).join(' ');
  }
  return said;
}

const aliasKey = (group: string) => 'sb-names-' + group;
/** The words learned for this group on this phone; empty when storage is blocked or holds something else. */
export function loadAliases(group: string): Aliases {
  try {
    const v = JSON.parse(localStorage.getItem(aliasKey(group)) ?? '{}');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, id]) => typeof id === 'string')) as Aliases;
  } catch { return {}; }
}
/** Learns the word in `said` for the member picked and keeps it; returns the word, or null when nothing was kept. */
export function rememberAlias(group: string, said: string, members: { id: string; name: string }[], id: string): string | null {
  const chosen = members.find((m) => m.id === id);
  const w = chosen ? aliasWord(said, members.map((m) => m.name), chosen.name) : null;
  if (!w) return null;
  try { localStorage.setItem(aliasKey(group), JSON.stringify(learnAlias(loadAliases(group), w, id))); return w; } catch { return null; }
}

export interface AmountChoice { field: Field | null; a: number; b: number; texts: [string, string] }
/**
 * Two guesses that are the same sentence but for one amount ("nalabhai" heard as 40 and as 140): the field and both
 * amounts, first guess first, so the phone can ask "40 aa, 140 aa?". Names, corrections and doubtful amounts never
 * qualify; those keep the full pick list.
 */
export function amountChoice(choices: string[], asked?: Field): AmountChoice | null {
  if (choices.length !== 2) return null;
  const [x, y] = choices.map((c) => parseUtterance(c, asked));
  const bare = (p: Parsed) => !p.corrections.length && !p.doubt.length && p.loose.length <= 1;
  if (!bare(x) || !bare(y) || x.words.join(' ') !== y.words.join(' ') || x.cmds.join() !== y.cmds.join() || x.loose.length !== y.loose.length) return null;
  const keys = Object.keys(x.fields).sort() as Field[];
  if (keys.join() !== Object.keys(y.fields).sort().join()) return null;
  const diff: [Field | null, number, number][] = keys.filter((k) => x.fields[k] !== y.fields[k]).map((k) => [k, x.fields[k]!, y.fields[k]!]);
  if (x.loose.length && x.loose[0] !== y.loose[0]) diff.push([null, x.loose[0], y.loose[0]]);
  if (diff.length !== 1) return null;
  const [field, a, b] = diff[0];
  return { field, a, b, texts: [choices[0], choices[1]] };
}

/** The answer to "A aa, B aa?": either amount picks that guess, a plain yes picks the first; anything else is null. */
export function choiceAnswer(c: AmountChoice, text: string): string | null {
  const n = parseNumber(text);
  if (n === c.a) return c.texts[0];
  if (n === c.b) return c.texts[1];
  return n === null && hasCmd(text, 'yes') && !hasCmd(text, 'no') ? c.texts[0] : null;
}

/** "Savings: 40 or 140?" in each language. */
export const choiceSay = (c: AmountChoice) =>
  everyLang((l) => (c.field ? t(c.field as LabelKey, l) + ': ' : '') + ui('amountOr', l, { a: inr(c.a), b: inr(c.b) }));

/**
 * When each sentence of a spoken text starts, in ms from the start, after a lead of leadChars: one time per sentence,
 * from its share of the characters at about 60 ms a character at normal speed (slower speech stretches it).
 */
export function litTimes(text: string, leadChars = 0, rate = 0.9): number[] {
  const parts = text.split(/(?<=[.।])\s+/).filter(Boolean);
  const ms = 60 * (0.9 / rate);
  let at = leadChars + (leadChars ? 1 : 0);
  return parts.map((p) => { const t = Math.round(at * ms); at += p.length + 1; return t; });
}

// number words a recogniser often hears for another amount: each word with the amount it may really have been
const SOUND_ALIKE: [string[], number, number][] = [
  [['fifteen'], 15, 50], [['fifty'], 50, 15], [['thirteen'], 13, 30], [['thirty'], 30, 13], [['fourteen'], 14, 40], [['forty'], 40, 14],
  [['sixteen'], 16, 60], [['sixty'], 60, 16], [['seventeen'], 17, 70], [['seventy'], 70, 17], [['eighteen'], 18, 80], [['eighty'], 80, 18],
  [['nineteen'], 19, 90], [['ninety'], 90, 19],
  [['pachees', 'pachchees', 'पच्चीस'], 25, 50], [['pachaas', 'pachas', 'पचास'], 50, 25],
  [['saath', 'साठ'], 60, 7], [['saat', 'सात'], 7, 60], [['sattar', 'सत्तर'], 70, 17], [['satrah', 'sattrah', 'सत्रह'], 17, 70],
  [['debbai', 'డెబ్బై', 'డెబ్బది'], 70, 90], [['tombhai', 'thombhai', 'తొంభై', 'తొంబై'], 90, 70],
  [['padihenu', 'పదిహేను'], 15, 16], [['padahaaru', 'padaharu', 'పదహారు'], 16, 15],
];

/**
 * A lone amount said with a word that is often misheard ("fifty" for "fifteen", "pachaas" for "pachees"), when it is
 * not the amount due for that field: the same "A or B?" question as two disagreeing guesses. The guesses carry digits,
 * so the answer is never asked about again.
 */
export function soundAlike(text: string, asked: Field | undefined, due: (f: Field) => number | undefined): AmountChoice | null {
  const words = normalise(text).split(' ');
  const hit = SOUND_ALIKE.find(([w]) => w.some((x) => words.includes(x)));
  if (!hit) return null;
  const [w, a, b] = hit;
  const p = parseUtterance(text, asked);
  if (p.corrections.length || p.doubt.length) return null;
  const fs = (Object.keys(p.fields) as Field[]).filter((f) => p.fields[f] === a);
  const field = fs.length === 1 ? fs[0] : !fs.length && p.loose.length === 1 && p.loose[0] === a ? asked ?? null : undefined;
  if (field === undefined || (field && due(field) === a)) return null;
  const word = w.find((x) => words.includes(x))!;
  const swap = (n: number) => words.map((x) => (x === word ? String(n) : x)).join(' ');
  return { field, a, b, texts: [swap(a), swap(b)] };
}

export type HeardRule = 'ruleNone' | 'ruleFix' | 'ruleWords' | 'ruleDue' | 'ruleCmd' | 'ruleNothing';
/** Which rule turned the heard words into amounts, for the "what did it hear" panel. */
export function heardRule(raw: Parsed, used: Parsed, none: boolean): HeardRule {
  if (none) return 'ruleNone';
  if (used.corrections.length) return 'ruleFix';
  if (Object.keys(raw.fields).length) return 'ruleWords';
  if (Object.keys(used.fields).length) return 'ruleDue';
  return used.cmds.length ? 'ruleCmd' : 'ruleNothing';
}

// "as due", "as usual", "full", "maamuluga", "jitna banta": the member paid what she owes this month
const DUE_WORDS = ['as due', 'due', 'dues', 'as usual', 'usual', 'full', 'fully', 'in full', 'same as usual', 'regular', 'all paid', 'paid', 'paid up', 'gave', 'given',
  'maamulu', 'maamule', 'maamuluga', 'mamulu', 'mamule', 'mamuluga', 'ravalsinantha', 'ravalsinanta', 'raavalsinantha', 'raavalsinanta', 'purthiga', 'poortiga', 'kattaru', 'kattesaru', 'icharu', 'ichaaru', 'ichesaru',
  'మామూలు', 'మామూలే', 'మామూలుగా', 'రావాల్సినంత', 'రావలసినంత', 'పూర్తిగా', 'కట్టారు', 'కట్టేశారు', 'ఇచ్చారు', 'ఇచ్చేశారు',
  'jitna banta', 'banta', 'bantaa', 'poora', 'pura', 'poore', 'pure', 'hamesha ki tarah', 'hamesha jaisa', 'roz ki tarah', 'de diya', 'de diye', 'diya', 'diye', 'jama', 'jama kiya', 'jama kar diya',
  'जितना बनता', 'बनता', 'पूरा', 'पूरे', 'हमेशा की तरह', 'दे दिया', 'दे दिए', 'दिया', 'दिए', 'जमा'];
const DUE_SET = new Set(DUE_WORDS.map((w) => normalise(w)));
const NOT_PAID = /\b(not|didnt|didn t|no|nahi|nahin|na|ledu|ledhu|kattaledu|ivvaledu|baaki|baki|kaadu|kadu)\b|నహీ|లేదు|కాదు|నహి|नहीं|नही|बाकी|बाक़ी/i;
// "all except Padma" names who did not pay: the normal turn handles it
const EXCEPT_WORD = /\b(except|excluding|without|tappa|tappaa|chhodkar|chodkar|chhodke|sivay|sivaay)\b|తప్ప|छोड़कर|छोड़के|सिवाय|सिवा/i;
const MANY_ALL = new Set(['all', 'everyone', 'everybody', 'andaru', 'andaruu', 'అందరూ', 'అందరు', 'sab', 'सब', 'sabhi', 'सभी', 'saare', 'सारे'].map((w) => normalise(w)));

/**
 * "Anjamma, Rani and Fathima are all as due": two or more members who paid exactly what is due, said in one sentence
 * with no amount. Returns the names heard (in the order said), or null when the sentence is not that. A word that is
 * one of two close names is never guessed: the sentence is left to the normal turn.
 */
export function manyDue(text: string, names: string[]): string[] | null {
  if (NOT_PAID.test(text) || EXCEPT_WORD.test(text)) return null;
  const toks = tokenize(text);
  if (toks.some((k) => k.t === 'num' || k.t === 'mult' || k.t === 'field')) return null;
  const words = normalise(text).split(' ').filter((w) => w && w !== ',');
  let due = false;
  const free: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const three = words.slice(i, i + 3).join(' '), two = words.slice(i, i + 2).join(' ');
    if (DUE_SET.has(three)) { due = true; i += 2; continue; }
    if (DUE_SET.has(two)) { due = true; i += 1; continue; }
    if (DUE_SET.has(words[i]) || hasCmd(words[i], 'yes')) { due = true; continue; }
    free.push(words[i]);
  }
  if (!due) return null;
  const out: string[] = [];
  for (let i = 0; i < free.length; i++) {
    if (MANY_ALL.has(free[i]) || knownWord(free[i])) continue;
    // a two-word name ("Mary Fathima") before each word alone
    const pair = i + 1 < free.length ? names.find((n) => normalise(n) === free[i] + ' ' + free[i + 1]) : undefined;
    if (pair) { if (!out.includes(pair)) out.push(pair); i++; continue; }
    const exact = names.find((n) => normalise(n) === free[i]);
    if (exact) { if (!out.includes(exact)) out.push(exact); continue; }
    const r = matchName(free[i], names);
    if (r.ambiguous) return null;
    if (r.best && !out.includes(r.best)) out.push(r.best);
  }
  return out.length >= 2 ? out : null;
}

/** "next", "tarvati", "agla": only a word to move on, with no amount, yes or no in it. */
export const isNextOnly = (p: Parsed): boolean =>
  p.cmds.includes('next') && !p.cmds.includes('yes') && !p.cmds.includes('no') && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length;
