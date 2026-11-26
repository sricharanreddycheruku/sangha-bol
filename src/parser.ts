export type Field = 'savings' | 'instalment' | 'interest' | 'fine' | 'loan';
export type Cmd =
  | 'yes' | 'no' | 'present' | 'absent' | 'repeat' | 'next' | 'balance'
  | 'start' | 'close' | 'given' | 'nextmonth' | 'refuse' | 'sendfile'
  | 'passbook' | 'months' | 'want' | 'for' | 'rupee';

export type Kind = 'num' | 'mult' | 'field' | 'cmd';
export interface Syn { kind: Kind; key: string; words: string[] }

// One synonym table: Telugu script, romanised Telugu, Hindi, English.
export const DEFAULT_SYNONYMS: Syn[] = [
  { kind: 'num', key: '1', words: ['ఒకటి', 'ఒక', 'okati', 'oka', 'ek', 'एक', 'one'] },
  { kind: 'num', key: '2', words: ['రెండు', 'rendu', 'do', 'दो', 'two'] },
  { kind: 'num', key: '3', words: ['మూడు', 'moodu', 'mudu', 'teen', 'तीन', 'three'] },
  { kind: 'num', key: '4', words: ['నాలుగు', 'naalugu', 'nalugu', 'chaar', 'चार', 'four'] },
  { kind: 'num', key: '5', words: ['ఐదు', 'అయిదు', 'aidu', 'ayidu', 'paanch', 'पांच', 'पाँच', 'five'] },
  { kind: 'num', key: '6', words: ['ఆరు', 'aaru', 'chhe', 'छह', 'six'] },
  { kind: 'num', key: '7', words: ['ఏడు', 'edu', 'saat', 'सात', 'seven'] },
  { kind: 'num', key: '8', words: ['ఎనిమిది', 'enimidi', 'aath', 'आठ', 'eight'] },
  { kind: 'num', key: '9', words: ['తొమ్మిది', 'tommidi', 'nau', 'नौ', 'nine'] },
  { kind: 'num', key: '10', words: ['పది', 'padi', 'das', 'दस', 'ten'] },
  { kind: 'num', key: '20', words: ['ఇరవై', 'iravai', 'bees', 'बीस', 'twenty'] },
  { kind: 'num', key: '30', words: ['ముప్పై', 'muppai', 'tees', 'तीस', 'thirty'] },
  { kind: 'num', key: '40', words: ['నలభై', 'nalabhai', 'chaalis', 'चालीस', 'forty'] },
  { kind: 'num', key: '50', words: ['యాభై', 'yabhai', 'yaabhai', 'pachaas', 'पचास', 'fifty'] },
  { kind: 'num', key: '60', words: ['అరవై', 'aravai', 'saath', 'साठ', 'sixty'] },
  { kind: 'num', key: '70', words: ['డెబ్బై', 'debbai', 'sattar', 'सत्तर', 'seventy'] },
  { kind: 'num', key: '80', words: ['ఎనభై', 'enabhai', 'assi', 'अस्सी', 'eighty'] },
  { kind: 'num', key: '90', words: ['తొంభై', 'tombhai', 'nabbe', 'नब्बे', 'ninety'] },
  { kind: 'mult', key: '100', words: ['వంద', 'vanda', 'నూరు', 'nooru', 'sau', 'सौ', 'హండ్రెడ్', 'హండ్రేడ్', 'hundred'] },
  { kind: 'mult', key: '1000', words: ['వెయ్యి', 'veyyi', 'వేలు', 'velu', 'వేల', 'vela', 'hazaar', 'hazar', 'हज़ार', 'हजार', 'థౌజండ్', 'thousand'] },
  { kind: 'mult', key: '100000', words: ['లక్ష', 'laksha', 'lakh', 'लाख'] },
  { kind: 'field', key: 'savings', words: ['పొదుపు', 'podupu', 'bachat', 'बचत', 'savings', 'saving', 'సేవింగ్స్'] },
  { kind: 'field', key: 'instalment', words: ['వాయిదా', 'vaayida', 'vayida', 'కిస్తీ', 'kisthi', 'kisht', 'किस्त', 'emi', 'ఈఎంఐ', 'instalment', 'installment'] },
  { kind: 'field', key: 'interest', words: ['వడ్డీ', 'vaddi', 'byaaj', 'byaj', 'ब्याज', 'interest'] },
  { kind: 'field', key: 'loan', words: ['అప్పు', 'appu', 'karz', 'karza', 'कर्ज़', 'कर्ज', 'loan'] },
  { kind: 'field', key: 'fine', words: ['జరిమానా', 'jarimana', 'jurmana', 'जुर्माना', 'fine'] },
  { kind: 'cmd', key: 'yes', words: ['సరే', 'sare', 'haan', 'हाँ', 'हां', 'yes', 'అవును', 'avunu', 'సరేనండి', 'sarenandi', 'ok', 'okay'] },
  { kind: 'cmd', key: 'no', words: ['కాదు', 'kaadu', 'kadu', 'nahi', 'नहीं', 'no'] },
  { kind: 'cmd', key: 'present', words: ['ఉన్నాను', 'ఉన్నా', 'unnanu', 'unnaanu', 'unna', 'వచ్చాను', 'vachhanu', 'vachanu', 'హాజరు', 'hajaru', 'haazir', 'hazir', 'हाज़िर', 'हाजिर', 'उपस्थित', 'upasthit', 'present', 'here'] },
  { kind: 'cmd', key: 'absent', words: ['రాలేదు', 'రాలేదండి', 'raaledu', 'raledu', 'raaledandi', 'raledandi', 'absent', 'gairhaazir', 'gairhazir', 'गैरहाजिर', 'गैरहाज़िर', 'ग़ैरहाज़िर'] },
  { kind: 'cmd', key: 'repeat', words: ['malli cheppu', 'మళ్ళీ చెప్పు', 'మళ్లీ చెప్పు', 'phir se', 'repeat'] },
  { kind: 'cmd', key: 'next', words: ['తర్వాతి', 'tarvati', 'tarvaati', 'తర్వాత', 'తరువాత', 'tarvata', 'taruvata', 'agla', 'अगला', 'next'] },
  { kind: 'cmd', key: 'balance', words: ['naa balance entha', 'నా బ్యాలెన్స్ ఎంత', 'balance', 'బ్యాలెన్స్', 'बैलेंस'] },
  { kind: 'cmd', key: 'start', words: ['meeting modalu pettu', 'మీటింగ్ మొదలు పెట్టు', 'మీటింగ్ మొదలుపెట్టు', 'మొదలు పెట్టు', 'మొదలు పెట్టండి', 'మొదలుపెట్టు', 'మొదలుపెట్టండి', 'modalu pettandi', 'modalupettu', 'meeting shuru karo', 'मीटिंग शुरू करो', 'शुरू करो', 'शुरू करें', 'start meeting', 'begin meeting'] },
  { kind: 'cmd', key: 'close', words: ['meeting mugimpu', 'మీటింగ్ ముగింపు', 'ముగింపు', 'ముగించు', 'ముగించండి', 'ముగిద్దాం', 'mugiddam', 'mugimpu', 'meeting khatam', 'मीटिंग खत्म', 'खत्म करो', 'close meeting', 'end meeting'] },
  { kind: 'cmd', key: 'given', words: ['ivvandi', 'ఇవ్వండి', 'de do', 'दे दो', 'give'] },
  { kind: 'cmd', key: 'nextmonth', words: ['vachhe nela', 'vache nela', 'వచ్చే నెల', 'agle mahine', 'अगले महीने', 'next month'] },
  { kind: 'cmd', key: 'refuse', words: ['vaddu', 'వద్దు', 'mat do', 'मत दो'] },
  { kind: 'cmd', key: 'sendfile', words: ['file pampu', 'ఫైల్ పంపు', 'file bhejo', 'फ़ाइल भेजो', 'send file'] },
  { kind: 'cmd', key: 'passbook', words: ['passbook', 'పాస్బుక్', 'पासबुक'] },
  { kind: 'cmd', key: 'months', words: ['nelalu', 'నెలలు', 'nela', 'నెల', 'months', 'month', 'mahine', 'महीने'] },
  { kind: 'cmd', key: 'want', words: ['kavali', 'కావాలి', 'chahiye', 'चाहिए', 'want', 'need'] },
  { kind: 'cmd', key: 'for', words: ['kosam', 'కోసం', 'liye', 'लिए', 'for'] },
  { kind: 'cmd', key: 'rupee', words: ['rupaayi', 'rupayi', 'రూపాయి', 'rupayala', 'రూపాయల', 'rupee', 'rupaye', 'रुपये'] },
];

export const PURPOSES: Record<string, string> = {
  mekala: 'goats', మేకల: 'goats', mekalu: 'goats', బకరీ: 'goats', bakri: 'goats', बकरी: 'goats', goats: 'goats',
  gedelu: 'buffalo', గేదెలు: 'buffalo', bhains: 'buffalo',
  chaduvu: 'education', చదువు: 'education', padhai: 'education',
  vaidyam: 'medical', వైద్యం: 'medical', ilaaj: 'medical',
  pelli: 'wedding', పెళ్లి: 'wedding', shaadi: 'wedding',
  vyapaaram: 'business', వ్యాపారం: 'business', dukaan: 'business',
  vyavasayam: 'farming', వ్యవసాయం: 'farming', kheti: 'farming',
};

// ---------- normalisation & transliteration ----------
const TE_CONS: Record<string, string> = {
  క: 'k', ఖ: 'kh', గ: 'g', ఘ: 'gh', ఙ: 'n', చ: 'ch', ఛ: 'chh', జ: 'j', ఝ: 'jh', ఞ: 'n',
  ట: 't', ఠ: 'th', డ: 'd', ఢ: 'dh', ణ: 'n', త: 't', థ: 'th', ద: 'd', ధ: 'dh', న: 'n',
  ప: 'p', ఫ: 'ph', బ: 'b', భ: 'bh', మ: 'm', య: 'y', ర: 'r', ల: 'l', వ: 'v', శ: 'sh',
  ష: 'sh', స: 's', హ: 'h', ళ: 'l', ఱ: 'r',
};
const TE_VOW: Record<string, string> = {
  అ: 'a', ఆ: 'aa', ఇ: 'i', ఈ: 'ee', ఉ: 'u', ఊ: 'oo', ఋ: 'ru', ఎ: 'e', ఏ: 'e', ఐ: 'ai', ఒ: 'o', ఓ: 'o', ఔ: 'au',
};
const TE_SIGN: Record<string, string> = {
  'ా': 'aa', 'ి': 'i', 'ీ': 'ee', 'ు': 'u', 'ూ': 'oo', 'ృ': 'ru', 'ె': 'e', 'ే': 'e', 'ై': 'ai', 'ొ': 'o', 'ో': 'o', 'ౌ': 'au',
};
const TE_DIGITS = '౦౧౨౩౪౫౬౭౮౯';

export function transliterate(s: string): string {
  let out = '';
  const ch = [...s];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    const nx = ch[i + 1];
    if (TE_CONS[c]) {
      out += TE_CONS[c];
      if (nx === '్') { i++; continue; }
      if (nx && TE_SIGN[nx]) { out += TE_SIGN[nx]; i++; continue; }
      out += 'a';
    } else if (TE_VOW[c]) out += TE_VOW[c];
    else if (c === 'ం') out += 'm';
    else if (c === 'ః') out += 'h';
    else if (TE_SIGN[c] || c === '్') continue;
    else out += c;
  }
  return out;
}

export function normalise(text: string): string {
  let t = text.toLowerCase().replace(/[‌‍]/g, '');
  t = t.replace(/[౦-౯]/g, (d) => String(TE_DIGITS.indexOf(d)));
  t = t.replace(/(\d),(?=\d)/g, '$1');
  t = t.replace(/[₹]/g, ' ').replace(/rs\.?/g, ' ');
  t = t.replace(/[,;.!?।]/g, ' , ');
  t = t.replace(/[^\p{L}\p{M}\p{N}\s,]/gu, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

export function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// ---------- lexicon ----------
interface Lex { single: Map<string, Syn>; phrases: { toks: string[]; syn: Syn }[]; latin: [string, Syn][] }
let current: Lex | null = null;
let extra: Syn[] = [];

export function setExtraSynonyms(list: Syn[]) { extra = list; current = null; }

/** Parse editable lines like "lacchimi = Lakshmi" or "vandalu = 100". */
export function parseSynonymLines(text: string): Syn[] {
  const out: Syn[] = [];
  for (const line of text.split('\n')) {
    const [w, k] = line.split('=').map((x) => x?.trim());
    if (!w || !k) continue;
    const base = DEFAULT_SYNONYMS.find((s) => s.key === k || s.words.includes(k.toLowerCase()));
    if (base) out.push({ kind: base.kind, key: base.key, words: [w.toLowerCase()] });
  }
  return out;
}

function lex(): Lex {
  if (current) return current;
  const single = new Map<string, Syn>();
  const phrases: Lex['phrases'] = [];
  const latin: [string, Syn][] = [];
  for (const syn of [...extra, ...DEFAULT_SYNONYMS]) {
    for (const w of syn.words) {
      const nw = normalise(w);
      const toks = nw.split(' ');
      if (toks.length > 1) phrases.push({ toks, syn });
      else if (!single.has(nw)) single.set(nw, syn);
      const lat = /[a-z]/.test(nw) ? nw : transliterate(nw);
      latin.push([lat, syn]);
    }
  }
  phrases.sort((a, b) => b.toks.length - a.toks.length);
  current = { single, phrases, latin };
  return current;
}

const SUFFIXES = ['ల', 'లు', 'కి', 'కు', 'ని', 'ను', 'la', 'lu', 'ki', 'ku', 'ni', 'nu'];

/** Look up one token: exact, then suffix-stripped, then closest romanised match. */
export function lookup(tok: string): Syn | null {
  const L = lex();
  const hit = L.single.get(tok);
  if (hit) return hit;
  for (const s of SUFFIXES) {
    if (tok.length > s.length + 2 && tok.endsWith(s)) {
      const h = L.single.get(tok.slice(0, -s.length));
      if (h) return h;
    }
  }
  const lat = /[a-z]/.test(tok) ? tok : transliterate(tok);
  if (lat.length < 4) return null;
  if (splitNumbers(tok)) return null;
  let best: Syn | null = null, bestD = 99;
  for (const [w, syn] of L.latin) {
    if (w.includes(' ')) continue;
    const d = lev(lat, w);
    if (d < bestD) { bestD = d; best = syn; }
  }
  const limit = lat.length >= 8 ? 2 : 1;
  return bestD <= limit ? best : null;
}

/** Number word with an optional ending, no fuzzy matching. */
function numberWord(w: string): Syn | null {
  const L = lex();
  for (const cand of [w, ...SUFFIXES.filter((s) => w.length > s.length + 1 && w.endsWith(s)).map((s) => w.slice(0, -s.length))]) {
    const h = L.single.get(cand);
    if (h && (h.kind === 'num' || h.kind === 'mult')) return h;
  }
  return null;
}

/** "పదివేల" = padi + vela, "రెండువందలు" = rendu + vandalu. Null unless every piece is a number word. */
export function splitNumbers(w: string): Syn[] | null {
  const go = (rest: string): Syn[] | null => {
    if (!rest) return [];
    for (let i = rest.length; i >= 2; i--) {
      const h = numberWord(rest.slice(0, i));
      if (!h) continue;
      const tail = go(rest.slice(i));
      if (tail) return [h, ...tail];
    }
    return null;
  };
  const parts = go(w);
  return parts && parts.length > 1 ? parts : null;
}

export type Tok =
  | { t: 'num'; v: number } | { t: 'mult'; v: number } | { t: 'field'; f: Field }
  | { t: 'cmd'; c: Cmd } | { t: 'sep' } | { t: 'word'; w: string };

export function tokenize(text: string): Tok[] {
  const words = normalise(text).split(' ').filter(Boolean);
  const L = lex();
  const out: Tok[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === ',') { out.push({ t: 'sep' }); continue; }
    let matched = false;
    for (const p of L.phrases) {
      if (p.toks.every((pt, k) => words[i + k] && (words[i + k] === pt || (pt.length >= 4 && lev(words[i + k], pt) <= 1)))) {
        out.push(toTok(p.syn));
        i += p.toks.length - 1;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    if (/^\d+$/.test(w)) { out.push({ t: 'num', v: Number(w) }); continue; }
    const syn = lookup(w);
    if (syn) { out.push(toTok(syn)); continue; }
    const parts = splitNumbers(w);
    if (parts) out.push(...parts.map(toTok)); else out.push({ t: 'word', w });
  }
  return out;
}

function toTok(s: Syn): Tok {
  if (s.kind === 'num') return { t: 'num', v: Number(s.key) };
  if (s.kind === 'mult') return { t: 'mult', v: Number(s.key) };
  if (s.kind === 'field') return { t: 'field', f: s.key as Field };
  return { t: 'cmd', c: s.key as Cmd };
}

/** Sum a run of number tokens: "rendu vandala yabhai" = 250, "padi vela" = 10000. */
export function sumNumber(run: Tok[]): number {
  let total = 0, cur = 0;
  for (const k of run) {
    if (k.t === 'num') cur += k.v;
    else if (k.t === 'mult') {
      if (k.v === 100) cur = (cur || 1) * 100;
      else { total += (cur || 1) * k.v; cur = 0; }
    }
  }
  return total + cur;
}

export function parseNumber(text: string): number | null {
  const run = tokenize(text).filter((k) => k.t === 'num' || k.t === 'mult');
  return run.length ? sumNumber(run) : null;
}

export interface Parsed {
  fields: Partial<Record<Field, number>>;
  corrections: { from: number; to: number; field?: Field }[];
  loose: number[];
  cmds: Cmd[];
  words: string[];
}

/**
 * Fields from one utterance. A number counts only after a money word,
 * unless exactly one field was asked for.
 */
export function parseUtterance(text: string, asked?: Field): Parsed {
  const toks = tokenize(text);
  const res: Parsed = { fields: {}, corrections: [], loose: [], cmds: [], words: [] };
  let field: Field | null = null;
  let run: Tok[] = [];
  let pendingWrong: { v: number; f: Field | null } | null = null;
  let lastNum: { v: number; f: Field | null } | null = null;

  const flush = () => {
    if (!run.length) return;
    const v = sumNumber(run);
    run = [];
    lastNum = { v, f: field };
    if (pendingWrong) {
      const wrong = pendingWrong.v;
      const named = (Object.keys(res.fields) as Field[]).find((k) => res.fields[k] === wrong);
      res.corrections.push({ from: wrong, to: v, field: pendingWrong.f ?? named ?? field ?? undefined });
      if (named) delete res.fields[named];
      pendingWrong = null;
      return;
    }
    if (field) { res.fields[field] = v; field = null; }
    else res.loose.push(v);
  };

  for (const k of toks) {
    if (k.t === 'num' || k.t === 'mult') { run.push(k); continue; }
    flush();
    if (k.t === 'field') {
      field = k.f;
    } else if (k.t === 'cmd') {
      if (k.c === 'no' && lastNum) {
        // "vanda kaadu, rendu vandalu": the last number was wrong
        const ln: { v: number; f: Field | null } = lastNum;
        if (ln.f && res.fields[ln.f] === ln.v) delete res.fields[ln.f];
        else res.loose = res.loose.filter((x) => x !== ln.v);
        pendingWrong = ln;
        lastNum = null;
      } else res.cmds.push(k.c);
    } else if (k.t === 'word') res.words.push(k.w);
  }
  flush();
  if (pendingWrong) res.cmds.push('no');

  // one loose number and a field was asked for: the number belongs to that field
  if (asked && res.loose.length === 1 && Object.keys(res.fields).length === 0) {
    res.fields[asked] = res.loose[0];
    res.loose = [];
  }
  return res;
}

/** True if the text contains this command (any language, script or close variant). */
export function hasCmd(text: string, c: Cmd): boolean {
  return tokenize(text).some((k) => k.t === 'cmd' && k.c === c);
}

/** Of up to 5 recognizer guesses, pick one that parses fully and matches expected amounts. */
export function chooseAlternative(alts: string[], expected: Partial<Record<Field, number>>, asked?: Field) {
  let best = { text: alts[0] ?? '', parsed: parseUtterance(alts[0] ?? '', asked), score: -1 };
  for (const a of alts) {
    const p = parseUtterance(a, asked);
    const fs = Object.keys(p.fields) as Field[];
    let score = fs.length * 10 + p.cmds.length * 5 + p.corrections.length * 10 - p.loose.length * 5 - p.words.length;
    for (const f of fs) if (expected[f] !== undefined && expected[f] === p.fields[f]) score += 3;
    if (score > best.score) best = { text: a, parsed: p, score };
  }
  return best;
}

/** Loan request: "naaku padi vela appu kavali, mekala kosam" -> 10000, goats. */
export function parseLoanRequest(text: string) {
  const toks = tokenize(text);
  const run = toks.filter((k) => k.t === 'num' || k.t === 'mult');
  const norm = normalise(text).split(' ');
  let purpose = '';
  const idx = toks.findIndex((k) => k.t === 'cmd' && k.c === 'for');
  if (idx > 0) {
    const prev = toks[idx - 1];
    const raw = prev.t === 'word' ? prev.w : '';
    purpose = PURPOSES[raw] ?? PURPOSES[transliterate(raw)] ?? '';
    if (!purpose) for (const w of norm) if (PURPOSES[w]) purpose = PURPOSES[w];
    if (!purpose) purpose = raw;
  }
  if (!purpose) for (const w of norm) if (PURPOSES[w]) purpose = PURPOSES[w];
  return { amount: run.length ? sumNumber(run) : null, purpose };
}

/** Answer to "enni nelalu?": "padi nelalu" -> 10. */
export function parseMonths(text: string): number | null {
  return parseNumber(text);
}

/** "rupaayi vaddi" = 1% a month; "rendu rupayala vaddi" = 2%. */
export function parseRate(text: string): number | null {
  const toks = tokenize(text);
  if (!toks.some((k) => (k.t === 'cmd' && k.c === 'rupee') || (k.t === 'field' && k.f === 'interest'))) return null;
  const n = parseNumber(text);
  return (n ?? 1) / 100;
}

/** Closest member names to what was heard (any script). */
export function matchName(heard: string, names: string[]): { best: string | null; close: string[] } {
  const h = normalise(heard).split(' ').filter((w) => w !== ',');
  const scored = names.map((n) => {
    const nl = n.toLowerCase();
    let d = 99;
    for (const w of h) {
      const lat = /[a-z]/.test(w) ? w : transliterate(w);
      d = Math.min(d, lev(lat, nl) / Math.max(nl.length, 1));
    }
    return { n, d };
  }).sort((a, b) => a.d - b.d);
  const best = scored[0] && scored[0].d <= 0.34 ? scored[0].n : null;
  return { best, close: scored.slice(0, 3).map((s) => s.n) };
}
