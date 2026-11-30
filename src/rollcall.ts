import { ROLL_MORE } from './lang/rollwords';
import { hasCmd, matchName, normalise, phon, transliterate } from './parser';

/** Sound-alike key for a word in any script, so spellings of the same word compare equal. */
const key = (w: string) => phon(/[a-z]/.test(w) ? w : transliterate(w));
const keys = (list: string[]) => new Set(list.map(key));

const ALL = keys(['all', 'everyone', 'everybody', 'andaru', 'andaruu', 'అందరూ', 'అందరు', 'అందరికీ', 'sab', 'सब', 'sabhi', 'सभी', 'saare', 'सारे'].concat(ROLL_MORE.all));
const REST = keys(['rest', 'others', 'remaining', 'baaki', 'बाकी', 'बाक़ी', 'migatha', 'migathaa', 'మిగతా', 'మిగిలిన', 'migilina', 'baki'].concat(ROLL_MORE.rest));
const EXCEPT = keys(['except', 'excluding', 'without', 'tappa', 'తప్ప', 'tappaa', 'chhodkar', 'chodkar', 'छोड़कर', 'छोड़के', 'chhodke', 'chhod', 'छोड़', 'sivay', 'sivaay', 'सिवाय', 'सिवा'].concat(ROLL_MORE.except));
const AND = keys(['and', 'aur', 'और', 'mariyu', 'మరియు', 'inka', 'ఇంకా', 'tatha', 'तथा'].concat(ROLL_MORE.and));
// small words that carry no name: particles and honorific tails
const FILLER = keys(['ko', 'को', 'ki', 'की', 'ni', 'ని', 'ku', 'కు', 'కి', 'than', 'other', 'else', 'the', 'is', 'are', 'was', 'were', 'ho', 'గారు', 'garu',
  'aaj', 'आज', 'today', 'eeroju', 'ఈరోజు', 'aa', 'आ'].concat(ROLL_MORE.filler));
// "came" words that the shared command list does not carry
const CAME = keys(['vachharu', 'vacharu', 'vachaaru', 'వచ్చారు', 'వచ్చాం', 'vachham', 'vachcharu', 'aaye', 'aae', 'आए', 'आये', 'aayi', 'आई', 'आईं', 'आयी', 'आयीं', 'aayin', 'aaya', 'आया', 'came', 'here', 'present',
  // "nahi aa payi" (could not come), "nahi aayegi" (will not come)
  'vachindi', 'vacchindi', 'వచ్చింది', 'payi', 'paayi', 'पाई', 'पायी', 'aayegi', 'aayengi', 'आएगी', 'आयेगी',
  // "baaki sab hain": in a roll call "is" or "are" means she is here
  'hain', 'हैं', 'hai', 'है'].concat(ROLL_MORE.came));
// "nahi aayi", "aaye nahi": a no next to a came word is absent
const NOT = keys(['nahi', 'nahin', 'नहीं', 'नही', 'not', 'na', 'ना', 'ledu', 'ledhu', 'లేదు'].concat(ROLL_MORE.not));
// "bimaar hai" (she is sick): that "hai" is no came word
const REASON = keys(['bimaar', 'beemar', 'bimar', 'बीमार', 'sick', 'ill', 'unwell']);
const IS = keys(['hai', 'hain', 'है', 'हैं']);
// "evaru raaledu", "koi nahi aaya", "nobody came": every member is absent, whatever the came word says
const NONE = keys(['nobody', 'noone', 'none', 'evaru', 'evvaru', 'ఎవరూ', 'ఎవరు', 'koi', 'कोई']);
const NOT_CAME = keys(['raaledu', 'రాలేదు', 'రాలేరు', 'raaleru', 'absent', 'gairhaazir', 'गैरहाज़िर'].concat(ROLL_MORE.notCame));

/** A roll call word ("all", "came", "except"), never part of a member's name. */
export const isRollWord = (w: string) => [ALL, REST, EXCEPT, CAME, NOT_CAME].some((set) => set.has(key(w)));

export type Status = 'present' | 'absent';
export interface Member { id: string; name: string }
export interface Bulk {
  /** members to mark, by id; a member never appears in both lists */
  present: string[];
  absent: string[];
  /** a name that could not be settled: ask which one, never guess */
  ask: { heard: string; close: string[] } | null;
}

/**
 * Many marks from one sentence: "all present", "all present except Lakshmi and Padma",
 * "Lakshmi absent, rest present", "అందరూ వచ్చారు లక్ష్మి తప్ప". With named = true a sentence that only
 * names members ("Padma absent") counts too. Returns null when the sentence is not a bulk mark.
 * `chosen` settles a name the secretary picked, by the words heard.
 */
export function parseBulkRoll(text: string, members: Member[], opts: { named?: boolean; chosen?: Record<string, string> } = {}): Bulk | null {
  const words: string[] = [];
  for (const w of normalise(text).replace(/\bno one\b/g, 'noone').split(' ').filter(Boolean)) {
    const prev = words[words.length - 1];
    if (prev && REASON.has(key(prev)) && IS.has(key(w))) continue;
    // "nahi aa payi": the "aa" between the not and the came word
    if (prev && NOT.has(key(prev)) && (w === 'aa' || w === 'आ')) continue;
    if (prev && ((NOT.has(key(prev)) && CAME.has(key(w))) || (CAME.has(key(prev)) && NOT.has(key(w))))) words[words.length - 1] = 'absent';
    else words.push(w);
  }
  type Part = { t: 'all' | 'status' | 'except' | 'sep' | 'name'; w: string; s?: Status };
  const none = words.some((w) => NONE.has(key(w)));
  const parts: Part[] = words.map((w): Part => {
    if (w === ',' || AND.has(key(w))) return { t: 'sep', w };
    const k = key(w);
    if (ALL.has(k) || REST.has(k) || NONE.has(k)) return { t: 'all', w };
    if (none && (NOT_CAME.has(k) || CAME.has(k) || hasCmd(w, 'absent') || hasCmd(w, 'present'))) return { t: 'status', w, s: 'absent' };
    if (EXCEPT.has(k)) return { t: 'except', w };
    // a word that sounds like a member's name is a name, even when it is close to a command word
    const nm = matchName(w, members.map((m) => m.name));
    if (nm.best || nm.ambiguous) return { t: 'name', w };
    if (NOT_CAME.has(k) || hasCmd(w, 'absent')) return { t: 'status', w, s: 'absent' };
    if (CAME.has(k) || hasCmd(w, 'present')) return { t: 'status', w, s: 'present' };
    if (FILLER.has(k)) return { t: 'sep', w: ',' };
    return { t: 'name', w };
  });
  const everyone = parts.some((p) => p.t === 'all');
  if (!everyone && !opts.named) return null;
  const statuses = parts.filter((p) => p.t === 'status').map((p) => p.s!);
  // "everyone except Rani": no came word, the except says the rest are here
  if (!statuses.length && everyone && parts.some((p) => p.t === 'except')) statuses.push('present');
  if (!statuses.length) return null;
  const all = members.map((m) => m.name);
  // "మేరీ ఫాతిమా": two members said with no "and" between them, unless the words are one member's full name
  const split = (cur: string[]): string[] => {
    if (cur.length < 2) return [cur.join(' ')];
    const whole = matchName(cur.join(' '), all);
    if (whole.best && whole.best.trim().split(/\s+/).length > 1) return [cur.join(' ')];
    const each = cur.map((w) => matchName(w, all));
    const one = (r: ReturnType<typeof matchName>) => !!r.best && !r.ambiguous;
    const ok = each.every(one) && new Set(each.map((r) => r.best)).size === cur.length;
    if (ok) return cur;
    // a long list said with no pauses: each word that is one member stands alone, and the words
    // between them stay together as one name to ask about
    if (each.filter(one).length < 2) return [cur.join(' ')];
    const out: string[] = [];
    let rest: string[] = [];
    cur.forEach((w, i) => {
      if (!one(each[i])) { rest.push(w); return; }
      if (rest.length) out.push(rest.join(' '));
      rest = [];
      out.push(w);
    });
    if (rest.length) out.push(rest.join(' '));
    return out;
  };
  const namesIn = (ps: Part[]) => {
    const out: string[] = [];
    let cur: string[] = [];
    for (const p of [...ps, { t: 'sep', w: ',' } as Part]) {
      if (p.t === 'name') cur.push(p.w); else if (cur.length) { out.push(...split(cur)); cur = []; }
    }
    return out;
  };

  // who gets which status: [names heard, status], and the status for everyone not named
  const named: [string, Status][] = [];
  let rest: Status | null = null;
  if (parts.some((p) => p.t === 'except')) {
    // "all present except X": the named members get the other status
    const main = statuses[0];
    rest = main;
    const other: Status = main === 'present' ? 'absent' : 'present';
    for (const n of namesIn(parts)) named.push([n, other]);
  } else {
    // each status word closes the group before it: "Lakshmi absent, rest present"
    let group: Part[] = [];
    for (const p of parts) {
      if (p.t !== 'status') { group.push(p); continue; }
      if (group.some((g) => g.t === 'all')) rest = p.s!;
      else for (const n of namesIn(group)) named.push([n, p.s!]);
      group = [];
    }
    // "all, present" with the word order flipped, or "present everyone"
    if (everyone && rest === null) rest = statuses[statuses.length - 1];
    for (const n of namesIn(group)) named.push([n, statuses[statuses.length - 1]]);
  }

  const by = new Map<string, Status>();
  let ask: Bulk['ask'] = null;
  for (const [heard, st] of named) {
    const pick = opts.chosen?.[heard];
    const id = pick ? members.find((m) => m.name === pick)?.id : undefined;
    if (id) { by.set(id, st); continue; }
    const r = matchName(heard, members.map((m) => m.name));
    const hit = !r.ambiguous && r.best ? members.find((m) => m.name === r.best) : undefined;
    if (hit) by.set(hit.id, st);
    else if (!ask) ask = { heard, close: r.close };
  }
  const present: string[] = [], absent: string[] = [];
  for (const m of members) {
    const st = by.get(m.id) ?? rest;
    if (st === 'present') present.push(m.id); else if (st === 'absent') absent.push(m.id);
  }
  return { present, absent, ask };
}

/**
 * "Mary absent" while another name is being called: the members the sentence names, so the named
 * member is marked and not the one on screen. Null when no member is clearly named ("she is absent"),
 * so the answer is for the name on screen; a word that sounds like two members comes back as ask.
 */
export function namedRoll(text: string, members: Member[], chosen?: Record<string, string>): Bulk | null {
  const b = parseBulkRoll(text, members, { named: true, chosen });
  if (!b) return null;
  const r = b.ask ? matchName(b.ask.heard, members.map((m) => m.name)) : null;
  if (b.ask && r?.ambiguous) return { present: [], absent: [], ask: { heard: b.ask.heard, close: r.close } };
  if (!b.present.length && !b.absent.length) return null;
  return { ...b, ask: null };
}
