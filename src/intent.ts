// Free-form speech the rules could not read: the server names one action from a fixed list, this file
// checks it again and hands it to the screen. The model never decides an amount, rule or answer; the
// screen reads every action back and waits for yes before anything is saved.
import { inr } from './i18n';
import { LANGS, type Texts } from './lang';
import { replay, type Entry, type Group, type Lang } from './ledger';
import { daysSinceClose, groupAnswer, groupSay } from './groupAsk';
import { balanceOf, monthSummary } from './features/summary';
import { fs } from './features/strings';
import { sarvamUp, setAiVia } from './sarvam';

export const MONEY = ['savings', 'instalment', 'interest', 'fine'] as const;
export const INTENT_CMDS = ['next', 'back', 'undo', 'repeat', 'skip', 'yes', 'no', 'done'] as const;
export const ASK_KINDS = ['unpaid', 'overdue', 'member_balance', 'total_savings', 'cash', 'last_meeting'] as const;
export const SCREENS = ['records', 'reports', 'loan', 'close', 'settings', 'home', 'groups', 'about', 'speechtest', 'setup', 'meeting'] as const;
export const TAB_NAMES = ['voice', 'group', 'words', 'help', 'today', 'loans', 'health', 'share', 'reg', 'minutes', 'restore'] as const;
export const LOAN_PURPOSES = ['goats', 'buffalo', 'cow', 'education', 'medical', 'wedding', 'business', 'farming'] as const;

export type Money = typeof MONEY[number];
export type IntentCmd = typeof INTENT_CMDS[number];
export type AskKind = typeof ASK_KINDS[number];
export type Screen = typeof SCREENS[number];
export type TabName = typeof TAB_NAMES[number];
export type NoneReason = 'off_topic' | 'unclear';

export type Intent =
  | { action: 'set_fields'; fields: Partial<Record<Money, number>> }
  | { action: 'cmd'; name: IntentCmd }
  | { action: 'pick_member'; name: string }
  | { action: 'loan_request'; amount: number; member?: string; months?: number; purpose?: string }
  | { action: 'ask'; kind: AskKind; member?: string }
  | { action: 'open'; screen: Screen }
  | { action: 'back' } | { action: 'start' }
  | { action: 'tab'; tab: TabName }
  | { action: 'scroll'; to: 'up' | 'down' }
  | { action: 'lang'; lang: Lang }
  | { action: 'none'; reason: NoneReason };

export interface IntentContext {
  screen: string;
  members: string[];
  lang: Lang;
  member?: string | null;
  due?: Partial<Record<Money, number>>;
}

const MAX = 10000000;
const MAX_MONTHS = 120;
const COOL_MS = 60000;
const CACHE_MAX = 100;
const NONE = (reason: NoneReason = 'unclear'): Intent => ({ action: 'none', reason });
const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

function whole(v: unknown, lo: number, hi: number): number | null {
  const n = typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : null;
}

const HONORIFICS = /\b(garu|gaaru|gari|ji|amma|akka|didi|behen|bai|tai|madam|smt|mrs)\b/g;
const key = (s: string) => s.toLowerCase().normalize('NFC').replace(HONORIFICS, ' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

function edits(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}

/** The one member the name means: exact first, then a single close spelling; null when none or several fit. */
export function matchMember(name: unknown, members: string[]): string | null {
  if (typeof name !== 'string' || !name.trim() || name.length > 60) return null;
  const k = key(name);
  if (!k) return null;
  const exact = members.filter((m) => key(m) === k);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const near = members.filter((m) => {
    const mk = key(m);
    return mk.length >= 3 && edits(mk, k) <= Math.max(1, Math.floor(mk.length / 4));
  });
  return near.length === 1 ? near[0] : null;
}

const filled = (v: unknown) => v !== null && v !== undefined && v !== '';

/** Same checks as the server: anything off the list, out of range or naming someone not in the group is none. */
export function checkIntent(obj: unknown, members: string[]): Intent {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return NONE();
  const o = obj as Record<string, unknown>;
  switch (o.action) {
    case 'set_fields': {
      const src = o.fields;
      if (!src || typeof src !== 'object' || Array.isArray(src)) return NONE();
      const fields: Partial<Record<Money, number>> = {};
      for (const [k, v] of Object.entries(src)) {
        if (v === null || v === undefined) continue;
        const n = whole(v, 0, MAX);
        if (!has(MONEY, k) || n === null) return NONE();
        fields[k] = n;
      }
      return Object.keys(fields).length ? { action: 'set_fields', fields } : NONE();
    }
    case 'cmd': return has(INTENT_CMDS, o.name) ? { action: 'cmd', name: o.name } : NONE();
    case 'pick_member': {
      const name = matchMember(o.name, members);
      return name ? { action: 'pick_member', name } : NONE();
    }
    case 'loan_request': {
      const amount = whole(o.amount, 1, MAX);
      if (amount === null) return NONE();
      const out: Intent & { action: 'loan_request' } = { action: 'loan_request', amount };
      if (filled(o.member)) {
        const m = matchMember(o.member, members);
        if (!m) return NONE();
        out.member = m;
      }
      if (filled(o.months)) {
        const n = whole(o.months, 1, MAX_MONTHS);
        if (n === null) return NONE();
        out.months = n;
      }
      const p = typeof o.purpose === 'string' ? o.purpose.trim().toLowerCase() : '';
      if (has(LOAN_PURPOSES, p)) out.purpose = p;
      return out;
    }
    case 'ask': {
      if (!has(ASK_KINDS, o.kind)) return NONE();
      const out: Intent & { action: 'ask' } = { action: 'ask', kind: o.kind };
      if (filled(o.member)) {
        const m = matchMember(o.member, members);
        if (!m) return NONE();
        out.member = m;
      }
      return out;
    }
    case 'open': return has(SCREENS, o.screen) ? { action: 'open', screen: o.screen } : NONE();
    case 'back': case 'start': return { action: o.action };
    case 'tab': return has(TAB_NAMES, o.tab) ? { action: 'tab', tab: o.tab } : NONE();
    case 'scroll': return o.to === 'up' || o.to === 'down' ? { action: 'scroll', to: o.to } : NONE();
    case 'lang': return has(LANGS, o.lang) ? { action: 'lang', lang: o.lang } : NONE();
    case 'none': return NONE(o.reason === 'off_topic' ? 'off_topic' : 'unclear');
    default: return NONE();
  }
}

const cache = new Map<string, Intent>();
let downAt = 0;

/** For tests and a new meeting: forget earlier answers. */
export function clearIntentCache() { cache.clear(); downAt = 0; }

/**
 * Asks the server what a sentence means. Always resolves: no server, no key, a slow or broken reply all
 * give none, and the screen keeps its rule-only behaviour. The same sentence on the same screen is asked once.
 */
export async function askIntent(text: string, c: IntentContext, ms = 6000): Promise<Intent> {
  const heard = text.trim().slice(0, 400);
  if (!heard || !sarvamUp('parse') || Date.now() - downAt < COOL_MS) return NONE();
  const k = [c.lang, c.screen, c.member ?? '', heard.toLowerCase()].join('|');
  const hit = cache.get(k);
  if (hit) return hit;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch('/api/intent', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal,
      body: JSON.stringify({ text: heard, lang: c.lang, screen: c.screen, member: c.member ?? null, members: c.members.slice(0, 80), due: c.due ?? {} }),
    });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    const out = checkIntent(j, c.members);
    setAiVia(j?.via);
    if (j?.off !== true) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
      cache.set(k, out);
    }
    return out;
  } catch {
    downAt = Date.now();
    return NONE();
  } finally {
    clearTimeout(timer);
  }
}

// plain words the rule parser reads, so the screen's own handlers do the work with what is on screen now
const CMD_SAY: Record<IntentCmd, string> = { next: 'next', back: 'previous', undo: 'correct that', repeat: 'repeat', skip: 'skip', yes: 'yes', no: 'no', done: 'close meeting' };

/**
 * The action as a sentence for the normal parse path; null for questions, pages and none.
 * While a read-back waits, a model "yes" or "close meeting" is dropped: only the secretary's own yes saves.
 */
export function intentSentence(a: Intent, stage?: 'confirm' | null): string | null {
  switch (a.action) {
    case 'set_fields': return MONEY.filter((f) => a.fields[f] !== undefined).map((f) => `${f} ${a.fields[f]}`).join(' ');
    case 'cmd': return stage === 'confirm' && (a.name === 'yes' || a.name === 'done') ? null : CMD_SAY[a.name];
    case 'pick_member': return a.name;
    case 'loan_request': return [a.member ?? '', 'loan', String(a.amount), a.purpose ? 'for ' + a.purpose : '', a.months ? a.months + ' months' : ''].filter(Boolean).join(' ');
    default: return null;
  }
}

/** What each screen can do; a screen leaves out what it cannot. */
export interface IntentHandlers {
  setFields?: (f: Partial<Record<Money, number>>) => void;
  cmd?: (name: IntentCmd) => void;
  pickMember?: (name: string) => void;
  loan?: (r: { amount: number; member?: string; months?: number; purpose?: string }) => void;
  ask?: (kind: AskKind, member?: string) => void;
  open?: (screen: Screen) => void;
  none?: (reason: NoneReason) => void;
}

/** Hands the action to the screen. False when the screen has no handler for it, so it can treat it as not understood. */
export function runIntent(a: Intent, h: IntentHandlers): boolean {
  switch (a.action) {
    case 'set_fields': return call(h.setFields, a.fields);
    case 'cmd': return call(h.cmd, a.name);
    case 'pick_member': return call(h.pickMember, a.name);
    case 'loan_request': {
      const { action: _, ...r } = a;
      return call(h.loan, r);
    }
    case 'ask': return h.ask ? (h.ask(a.kind, a.member), true) : false;
    case 'open': return call(h.open, a.screen);
    case 'none': return call(h.none, a.reason);
    // page commands are carried out by the app before a screen sees them
    default: return false;
  }
}
function call<T>(f: ((v: T) => void) | undefined, v: T): boolean {
  if (!f) return false;
  f(v);
  return true;
}

const HINT: Record<Lang, { off_topic: string; unclear: string; try: string }> = {
  te: { off_topic: 'ఇది మీటింగ్ విషయం కాదు.', unclear: 'అర్థం కాలేదు.', try: 'ఇలా చెప్పండి: "పొదుపు వంద" లేదా "ఎవరు ఇవ్వలేదు?"' },
  hi: { off_topic: 'यह मीटिंग की बात नहीं है।', unclear: 'समझ नहीं आया।', try: 'ऐसे बोलिए: "बचत सौ" या "किसने नहीं दिया?"' },
  en: { off_topic: 'That is not about the meeting.', unclear: 'Sorry, I did not get that.', try: 'Try "savings 100" or "who has not paid?"' },
  bn: { off_topic: 'এটা মিটিংয়ের কথা নয়।', unclear: 'বুঝতে পারিনি।', try: 'এভাবে বলুন: "সঞ্চয় একশো" বা "কে দেয়নি?"' },
  mr: { off_topic: 'हे बैठकीबद्दल नाही.', unclear: 'समजले नाही.', try: 'असे बोला: "बचत शंभर" किंवा "कोणी दिले नाही?"' },
  ta: { off_topic: 'இது கூட்டம் பற்றியது அல்ல.', unclear: 'புரியவில்லை.', try: 'இப்படிச் சொல்லுங்கள்: "சேமிப்பு நூறு" அல்லது "யார் கட்டவில்லை?"' },
  kn: { off_topic: 'ಇದು ಸಭೆಯ ವಿಷಯವಲ್ಲ.', unclear: 'ಅರ್ಥವಾಗಲಿಲ್ಲ.', try: 'ಹೀಗೆ ಹೇಳಿ: "ಉಳಿತಾಯ ನೂರು" ಅಥವಾ "ಯಾರು ಕಟ್ಟಿಲ್ಲ?"' },
  od: { off_topic: 'ଏହା ବୈଠକ କଥା ନୁହେଁ।', unclear: 'ବୁଝିପାରିଲି ନାହିଁ।', try: 'ଏମିତି କୁହନ୍ତୁ: "ସଞ୍ଚୟ ଶହେ" କିମ୍ବା "କିଏ ଦେଇନାହାନ୍ତି?"' },
  ml: { off_topic: 'ഇത് യോഗത്തെക്കുറിച്ചല്ല.', unclear: 'മനസ്സിലായില്ല.', try: 'ഇങ്ങനെ പറയൂ: "സമ്പാദ്യം നൂറ്" അല്ലെങ്കിൽ "ആരാണ് അടയ്ക്കാത്തത്?"' },
  gu: { off_topic: 'આ બેઠકની વાત નથી.', unclear: 'સમજાયું નહીં.', try: 'આમ બોલો: "બચત સો" અથવા "કોણે નથી આપ્યું?"' },
};

/** The short spoken hint for a sentence that meant nothing, with two example phrases. */
export function intentHint(reason: NoneReason): Record<Lang, string> {
  const out = {} as Record<Lang, string>;
  for (const l of Object.keys(HINT) as Lang[]) out[l] = `${HINT[l][reason]} ${HINT[l].try}`;
  return out;
}

const totalSaved = (sum: number): Texts => {
  const v = '₹' + inr(sum);
  return {
    te: `గ్రూప్ మొత్తం పొదుపు ${v}`, hi: `समूह की कुल बचत ${v}`, en: `Group savings in all: ${v}`, bn: `দলের মোট সঞ্চয় ${v}`,
    mr: `गटाची एकूण बचत ${v}`, ta: `குழுவின் மொத்த சேமிப்பு ${v}`, kn: `ಗುಂಪಿನ ಒಟ್ಟು ಉಳಿತಾಯ ${v}`, od: `ଗୋଷ୍ଠୀର ମୋଟ ସଞ୍ଚୟ ${v}`,
    ml: `ഗ്രൂപ്പിന്റെ ആകെ സമ്പാദ്യം ${v}`, gu: `જૂથની કુલ બચત ${v}`,
  };
};

/** The spoken answer to a question, worked out from the books by the existing code, never by the model. */
export function answerAsk(kind: AskKind, g: Group, log: Entry[], meetingId?: string, member?: string | null): Texts {
  if (kind === 'unpaid' || kind === 'overdue') return groupAnswer(kind, g, log, meetingId);
  if (kind === 'member_balance') {
    const m = member ? g.members.find((x) => x.name === member) : undefined;
    const b = m ? balanceOf(g, log, m.id) : null;
    return b ? fs.myBalance(b.name, b.savings, b.loanLeft, b.nextDue) : fs.noMember;
  }
  if (kind === 'total_savings') {
    const st = replay(g, log).members;
    return totalSaved(g.members.reduce((s, m) => s + (st[m.id]?.savingsTotal ?? 0), 0));
  }
  if (kind === 'cash') {
    const ms = replay(g, log).meetings;
    const id = ms.find((m) => m.id === meetingId)?.id ?? ms[ms.length - 1]?.id;
    const s = id ? monthSummary(g, log, id) : null;
    return s ? fs.month(s) : groupSay.booksAge(null);
  }
  return groupSay.booksAge(daysSinceClose(g, log));
}
