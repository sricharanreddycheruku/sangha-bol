import { ROLL_MORE } from './lang/rollwords';
import { hasCmd, matchName, normalise, phon, transliterate } from './parser';

/** Sound-alike key for a word in any script, so spellings of the same word compare equal. */
const key = (w: string) => phon(/[a-z]/.test(w) ? w : transliterate(w));
const keys = (list: string[]) => new Set(list.map(key));

const ALL = keys(['all', 'everyone', 'everybody', 'andaru', 'andaruu', 'అందరూ', 'అందరు', 'అందరికీ', 'sab', 'सब', 'sabhi', 'सभी', 'saare', 'सारे'].concat(ROLL_MORE.all));
const REST = keys(['rest', 'others', 'remaining', 'baaki', 'बाकी', 'बाक़ी', 'migatha', 'migathaa', 'మిగతా', 'మిగిలిన', 'migilina', 'baki'].concat(ROLL_MORE.rest));
const EXCEPT = keys(['except', 'excluding', 'without', 'tappa', 'తప్ప', 'tappaa', 'chhodkar', 'chodkar', 'छोड़कर', 'छोड़के', 'chhodke', 'chhod', 'छोड़', 'sivay', 'sivaay', 'सिवाय', 'सिवा',
  'కాకుండా', 'kaakunda', 'kakunda', 'తప్పించి', 'tappinchi', 'thappinchi', 'తప్పితే', 'tappithe', 'thappithe', 'మినహా', 'minaha', 'వదిలి', 'vadili', 'లేకుండా', 'lekunda'].concat(ROLL_MORE.except));
const AND = keys(['and', 'aur', 'और', 'mariyu', 'మరియు', 'inka', 'ఇంకా', 'tatha', 'तथा'].concat(ROLL_MORE.and));
// small words that carry no name: particles and honorific tails
const FILLER = keys(['ko', 'को', 'ki', 'की', 'ke', 'के', 'ni', 'ని', 'ku', 'కు', 'కి', 'than', 'other', 'else', 'the', 'is', 'are', 'was', 'were', 'ho', 'గారు', 'garu',
  'aaj', 'आज', 'today', 'eeroju', 'ఈరోజు', 'aa', 'आ', 'did', 'has', 'have', 'meeting', 'to',
  'on', 'her', 'went', 'place', 's', 'lo', 'undi', 'ఉంది', 'par', 'पर', 'vellindi', 'వెళ్ళింది', 'vellaru', 'వెళ్ళారు'].concat(ROLL_MORE.filler));
// "came" words that the shared command list does not carry
const CAME = keys(['vachharu', 'vacharu', 'vachaaru', 'వచ్చారు', 'వచ్చాం', 'vachham', 'vachcharu', 'aaye', 'aae', 'आए', 'आये', 'aayi', 'आई', 'आईं', 'आयी', 'आयीं', 'aayin', 'aaya', 'आया', 'came', 'come', 'comes', 'attended', 'here', 'present',
  // "nahi aa payi" (could not come), "nahi aayegi" (will not come)
  'vachindi', 'vacchindi', 'వచ్చింది', 'payi', 'paayi', 'पाई', 'पायी', 'aayegi', 'aayengi', 'आएगी', 'आयेगी',
  // "baaki sab hain": in a roll call "is" or "are" means she is here
  'hain', 'हैं', 'hai', 'है',
  // "baaki sab aa gaye"
  'gaye', 'gayi', 'gai', 'गए', 'गये', 'गई', 'गयी', 'गईं'].concat(ROLL_MORE.came));
// "nahi aayi", "aaye nahi": a no next to a came word is absent
const NOT = keys(['nahi', 'nahin', 'नहीं', 'नही', 'not', 'didnt', 'dont', 'never', 'na', 'ना', 'ledu', 'ledhu', 'లేదు'].concat(ROLL_MORE.not));
// "bimaar hai" (she is sick): that "hai" is no came word
const REASON = keys(['bimaar', 'beemar', 'bimar', 'बीमार', 'sick', 'ill', 'unwell']);
const IS = keys(['hai', 'hain', 'है', 'हैं']);
// "evaru raaledu", "koi nahi aaya", "nobody came": every member is absent, whatever the came word says
const NONE = keys(['nobody', 'noone', 'none', 'evaru', 'evvaru', 'ఎవరూ', 'ఎవరు', 'koi', 'कोई']);
// on leave, at her mother's place or out of the village: away from the meeting
const NOT_CAME = keys(['raaledu', 'రాలేదు', 'రాలేరు', 'raaleru', 'absent', 'gairhaazir', 'गैरहाज़िर',
  'leave', 'selavu', 'సెలవు', 'selavulo', 'సెలవులో', 'chutti', 'chhutti', 'छुट्टी', 'puttintiki', 'పుట్టింటికి', 'mayke', 'maayke', 'मायके', 'mother', 'mothers',
  'ooriki', 'ఊరికి', 'gaon', 'गाँव', 'गांव', 'village'].concat(ROLL_MORE.notCame));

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
    // "didn't", "hasn't" come in as "didn t": the pair is a plain "not"
    if (w === 't' && prev && /^(didn|don|doesn|hasn|haven|hadn|isn|wasn|weren|aren|couldn|won)$/.test(prev)) { words[words.length - 1] = 'not'; continue; }
    if (prev && REASON.has(key(prev)) && IS.has(key(w))) continue;
    // "nahi aa payi": the "aa" between the not and the came word
    if (prev && NOT.has(key(prev)) && (w === 'aa' || w === 'आ')) continue;
    if (prev && ((NOT.has(key(prev)) && CAME.has(key(w))) || (CAME.has(key(prev)) && NOT.has(key(w))))) words[words.length - 1] = 'absent';
    else words.push(w);
  }
  // "andaru" or "andaru andaru" alone at the roll call: everyone is here
  if (words.length && words.every((w) => ALL.has(key(w)) && !hasCmd(w, 'yes'))) return { present: members.map((m) => m.id), absent: [], ask: null };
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
    // "all present except X": the names beside the except word get the other status. The status for
    // the rest is the one said with "all"; "Padma vachindi, Lakshmi kakunda andaru vachharu" keeps Padma present.
    const at = parts.findIndex((p) => p.t === 'all');
    const after = parts.slice(at + 1).find((p) => p.t === 'status');
    const before = parts.slice(0, Math.max(at, 0)).filter((p) => p.t === 'status').pop();
    const mainPart = after ?? before;
    const main = mainPart?.s ?? statuses[0];
    rest = main;
    const other: Status = main === 'present' ? 'absent' : 'present';
    const near = (i: number, step: number) => {
      for (let j = i + step; j >= 0 && j < parts.length; j += step) if (parts[j].t !== 'sep' || parts[j].w !== ',') return parts[j];
      return undefined;
    };
    let i = 0;
    while (i < parts.length) {
      if (parts[i].t !== 'name') { i++; continue; }
      // one run of names, joined by "and": "except Lakshmi and Padma"
      let j = i;
      while (j + 1 < parts.length && (parts[j + 1].t === 'name' || (parts[j + 1].t === 'sep' && parts[j + 1].w !== ','))) j++;
      while (parts[j].t !== 'name') j--;
      const prev = near(i, -1), next = near(j, 1);
      // "everyone except A, B and C is present": that last status is everyone's, not C's own
      const bySelf = prev?.t !== 'except' && next?.t === 'status' && next !== mainPart ? next.s! : other;
      for (const n of namesIn(parts.slice(i, j + 1))) named.push([n, bySelf]);
      i = j + 1;
    }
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

// a member coming in or going home in the middle of a meeting; the words are whole phrases, so they are matched on the text
const LATE_RE = /వచ్చింది|వచ్చేసింది|వచ్చారు|వచ్చేశారు|आ ?गई|आ ?गयी|आ ?गईं|पहुँच ?गई|पहुंच ?गई|पहुँच ?गयी|अभी आई|लेट आई|देर से आ(?:ई|यी|या)|\b(der se aa(?:yi|yee|ya)|late aa(?:yi|ya)|aayi|vach+indi|vacchindi|vachesindi|vach+eshindi|vach+aru|vachesaru|aa ?gayi|aa ?gai|aa ?gayee|aa ?gayin|pahunch ?gayi|pahunch ?gai|came in|came late|came(?=( (just|now|back|here|late))* *$)|arrived|has come|is here now|joined|walked in)\b/i;
const LEFT_RE = /వెళ్ళిపోయింది|వెళ్లిపోయింది|వెళ్ళిపోయారు|వెళ్లిపోయారు|వెళ్ళింది|వెళ్లింది|వెళ్తోంది|चली ?गई|चली ?गयी|चली ?गईं|निकल ?गई|निकल ?गयी|जाना पड़ा|\b(vel+i ?poyindi|vel+i ?poyaru|vel+indi|veltondi|velthondi|chali ?gayi|chali ?gai|chali ?gayee|nikal ?gayi|nikal ?gai|jaana pada|jana pada|had to leave|had to go|went home|gone home|has gone|went away|is leaving|left early|left)\b/i;
// "who is left", "nobody came", "Padma raaledu": questions and nots are never an arrival or a leaving; nor is leaving the group
const NOT_EVENT = /ఎవరు|ఎవరూ|రాలేదు|లేదు|कौन|कोई|नहीं|बाकी|बाक़ी|సంఘం|గ్రూప్|समूह|ग्रुप|\b(who|whos|kaun|kon|evaru|evvaru|nobody|noone|koi|not|nahi|nahin|didnt|ledu|raaledu|still|baaki|baki|migil\w*|remaining|group|sangham|sangh|samooh)\b|\b(is|are) left\b/i;
const EVENT_FILLER = /\b(just|abhi|ippude|ippudu|now|late|lateg?a|late ?ga|early|meeting|nunchi|se|from|ki|ko|garu|gaaru|ji|amma|akka|didi|she|her|has|had|to|the|is|was|home|ghar|intiki)\b|ఇప్పుడే|ఇప్పుడు|అభి|अभी|लेट|घर|ఇంటికి|గారు|అక్క|అమ్మ|जी|दीदी/gi;

// "how much loan left", "Padma balance left", "kitna loan baaki": a question about money, not a leaving. A bare money word
// asks by itself; a loan or savings word counts only beside a question word ("Padma took loan and left" is a leaving).
const ASKS = /ఎంత|कितना|कितनी|कितने|\b(what|whats|how much|how many|entha|enta|kitna|kitni|kitne)\b/i;
const MONEY_WORD = /ఎంత|कितना|कितनी|कितने|బ్యాలెన్స్|बैलेंस|बाकी|\b(how much|how many|entha|enta|kitna|kitni|kitne|balance|amount|owe|owes|owed|pending|baaki|bakaya)\b/i;
const LOAN_WORD = /అప్పు|పొదుపు|लोन|कर्ज|बचत|\b(loan|loans|savings|saving|appu|udhaar|pothupu)\b/i;
// "what does Padma have left", "whats left": asks what remains; "left her savings": what she left behind
const REMAINS = /\bwhat(?:s| is| are)? left\b|\bwhat(?: \w+){0,4} (?:have|has) left\b|\b(?:her|his|the|my) (?:loan|loans|savings|saving)\b/i;
const MONEY_Q = { test: (n: string) => MONEY_WORD.test(n) || REMAINS.test(n) || (LOAN_WORD.test(n) && ASKS.test(n)) };

export type Arrival = { kind: 'late' | 'left'; name: string } | { kind: 'ask'; event: 'late' | 'left'; names: string[] } | null;

/**
 * "Padma vachindi", "Padma aa gayi", "Padma just came": she came in after the roll call. "Rani velipoyindi", "Rani chali gayi",
 * "Rani had to leave": she went before the end. A member's name and the event, nothing else: any amount, question or not
 * gives null, and two close names come back to be asked, never guessed.
 */
export function parseArrival(text: string, names: string[]): Arrival {
  const n = normalise(text);
  if (/\d/.test(n) || NOT_EVENT.test(n)) return null;
  const left = LEFT_RE.test(n), late = !left && LATE_RE.test(n);
  if (!left && !late) return null;
  if (left && MONEY_Q.test(n)) return null;
  const event = left ? 'left' : 'late';
  const rest = n.replace(left ? LEFT_RE : LATE_RE, ' ').replace(EVENT_FILLER, ' ').replace(/\s+/g, ' ').trim();
  if (!rest) return null;
  const r = matchName(rest, names);
  if (r.ambiguous) return { kind: 'ask', event, names: r.close };
  return r.best ? { kind: event, name: r.best } : null;
}

const EXIT_RE = /సంఘం నుంచి|సంఘం నుండి|గ్రూప్ నుంచి|గ్రూప్ నుండి|ग्रुप छोड़|समूह छोड़|संघ छोड़|\b(leaving the group|leaves the group|left the group|leave the group|quit the group|quits the group|exit from the group|group (nunchi|nundi) vel\w*|sangham (nunchi|nundi) vel\w*|group chhod\w*|group chod\w*|group se nikal\w*|samooh chhod\w*)\b/i;
/** "Rani group nunchi velipotundi", "Rani group chhod rahi hai", "Rani is leaving the group": the member named leaves the group for good. */
export function parseExit(text: string, names: string[]): { name: string } | { ask: string[] } | null {
  const n = normalise(text);
  if (!EXIT_RE.test(n) || /\d/.test(n)) return null;
  const rest = n.replace(EXIT_RE, ' ').replace(EVENT_FILLER, ' ').replace(/\b(rahi|rahee|hai|है|रही|velipotundi|velli ?potundi|is|leaving)\b|వెళ్ళిపోతుంది|వెళ్లిపోతుంది|వెళ్తుంది/g, ' ').replace(/\s+/g, ' ').trim();
  if (!rest) return null;
  const r = matchName(rest, names);
  if (r.ambiguous) return { ask: r.close };
  return r.best ? { name: r.best } : null;
}
