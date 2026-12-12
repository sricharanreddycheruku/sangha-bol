import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { aloud, privateOn } from '../app/prefs';
import { privacyAnswer, privacyAsk, privacyDeclined, privateBalanceText } from '../features/privateBalance';
import { LANGS, pickText } from '../lang';
import { type TurnValues, type Flag, type Lang, appliedOf, expectedFor, sourceOf, SOURCE_KEY, flagsFor, withoutTodayLoans, outOfRange, dueValues, owedOf, loanLeftTurn } from '../ledger';
import { backAsk, backToWho, cancelAsk, withoutName, chooseAlternative, heardAsk, correctAtConfirm, hasCmd, isLoanRequest, matchName, type Field, type Parsed } from '../parser';
import { applyUtterance, amountsOf, overpayOf, namedIn, onlyDue, loneToDue, sameAsDue, bigOf, foldDoubts, movesOn, toLast, saysUndo, saysNo, saysPrevious, saysSkip, saysRepeat, dropsAsk, dropsPick, amountChoice, soundAlike, heardRule, type HeardRule, noneOf, plainCmd, lastSaveKept, savedLineOf, saveAge, missCount, missReply, asksDue, saysAllPaid, dueAnswer, isNextOnly, leftLine, turnRisk, SURE_RISK, allAsDue, shortReadBack, manyDue, focusLost, closesLoan, withAlias, loadAliases, rememberAlias, turnLead, type Applied, type Fix, type LastSave, type Alike } from './turnLogic';
import StopSpeak from './StopSpeak';
import { clearHeard, speechIn, type TakeLevel } from '../speech';
import { t, say, inr, quoted, turnHint, shortfalls, type LabelKey } from '../i18n';
import { params, useDev, type Ctx, type Texts } from '../app/ctx';
import { Bi, Dock, Keypad, Empty, buzz, showAboveDock } from '../app/ui';
import { str, strT, type StrKey } from './strings';
import { examples } from '../app/samples';
import { oneShot } from '../app/auto';
import { Icon } from '../app/icons';
import { correctionMiss, lastAiVia, type AiContext } from '../sarvam';
import { ENGINE_KEY, vs } from '../features/voiceStrings';
import { groupAnswer, groupAsk } from '../groupAsk';
import { answerAsk, intentHint } from '../intent';
import { ui } from '../app/uiStrings';
import { needsReask } from '../features/reask';
import { fs } from '../features/strings';
import { ev, evT, hhmm } from '../features/eventStrings';
import { parseArrival } from '../rollcall';

const fmtMs = (v: number) => (v < 1 ? '<1 ms' : Math.round(v) + ' ms');
const joinT = (a: Texts, b: Texts): Record<Lang, string> => Object.fromEntries(LANGS.map((l) => [l, pickText(a, l) + ' ' + pickText(b, l)])) as Record<Lang, string>;

const CHIPS: { f: keyof TurnValues; pf: Field; label: LabelKey; ex: 'savings' | 'instalment' | 'interest' | 'fine' }[] = [
  { f: 'savings', pf: 'savings', label: 'savings', ex: 'savings' },
  { f: 'principal', pf: 'instalment', label: 'instalment', ex: 'instalment' },
  { f: 'interest', pf: 'interest', label: 'interest', ex: 'interest' },
  { f: 'fine', pf: 'fine', label: 'fine', ex: 'fine' },
];

// a reload a moment after a save keeps the correction window; never fails when storage is blocked
const FIX_KEY = 'sangha-bol-lastsave';
const readLast = (): LastSave | null => { try { return JSON.parse(sessionStorage.getItem(FIX_KEY) ?? 'null'); } catch { return null; } };
const keepLast = (v: LastSave | null) => { try { if (v) sessionStorage.setItem(FIX_KEY, JSON.stringify(v)); else sessionStorage.removeItem(FIX_KEY); } catch { /* memory only */ } };
// time since the save, by the page's own clock while on the same page, so a wall clock step does not move the window
const ageOf = (k: LastSave) => saveAge(k, Date.now(), performance.timeOrigin, performance.now());

// the members opened in this meeting, newest last
const visited: { meeting: string; ids: string[] } = { meeting: '', ids: [] };

/** A bare "next" this soon after a member's screen opens is the one that left the screen before, so it does not skip her. */
const NEXT_GRACE_MS = 2500;

export default function Turn({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang, members } = ctx;
  // members who left the group are out; one who went home early keeps her place, so the order does not shift
  const queue = group.members.filter((m) => meeting!.attendance[m.id] === 'present' && !members[m.id]?.exited);
  const forced = params.get('member');
  const idx = ctx.session?.step === 'turns' ? ctx.session.index : 0;
  const m = (forced && queue.find((x) => x.name.toLowerCase() === forced.toLowerCase())) || queue[idx];
  const st = members[m?.id];
  const done = m ? meeting!.turns[m.id] : undefined;
  // expected is from the balance before this meeting's entry
  const before0 = done ? { ...st, savingsTotal: st.savingsTotal - Number(done.values.savings), loanOutstanding: st.loanOutstanding + appliedOf(done.values) } : st;
  const before = m && before0 ? withoutTodayLoans(before0, meeting!.loans, m.id) : before0;
  const exp = m ? expectedFor(group, before) : null;
  // what she still owes before this turn; paying more than this is an error to correct
  const owed = m ? owedOf(before) : 0;
  const [heard, setHeard] = useState<Partial<TurnValues>>({});
  const [typed, setTyped] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState<'idle' | 'confirm' | 'saved'>('idle');
  // kept in all three languages, so a language switch mid-meeting shows the line in the new one
  const [readBackT, setReadBack] = useState<Texts | null>(null);
  const readBack = readBackT ? pickText(readBackT, lang) : '';
  const [guesses, setGuesses] = useState<string[]>([]);
  // misses in a row; steer: the keypad is open because of them
  const misses = useRef(0);
  // the too-noisy note was said aloud for this member
  const noiseSaid = useRef(false);
  const [steer, setSteer] = useState(false);
  // a missed take that the recorder measured as soft or noisy
  const [soft, setSoft] = useState<TakeLevel>('ok');
  const [kpField, setKpField] = useState<keyof TurnValues | null>(null);
  const [kpVal, setKpVal] = useState('');
  const [alts, setAlts] = useState<string[]>([]);
  // another member who spoke or paid for her; '' when she said it herself
  const [saidBy, setSaidBy] = useState('');
  // the last take as the app understood it, shown in the "what did it hear" panel
  const [take, setTake] = useState<{ text: string; others: string[]; fields: Parsed['fields']; rule: HeardRule } | null>(null);
  const [chosen, setChosen] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [spokenFlags, setSpokenFlags] = useState('');
  const [showAll, setShowAll] = useState(false);
  // fields the member said, as opposed to filled from the amount due
  const [said, setSaid] = useState<Set<keyof TurnValues>>(new Set());
  const [tracked, setTracked] = useState(false);
  const [paused, setPaused] = useState(false);
  // guesses that disagree on money or yes/no (pick), and a correction whose old amount sits in two fields (tie)
  const [pick, setPick] = useState<string[]>([]);
  const [tie, setTie] = useState<(Extract<Applied, { kind: 'tie' }> & { pre: (keyof TurnValues)[] }) | null>(null);
  const [notice, setNotice] = useState('');
  // amounts said without a field word ("dabbalo nuta yabhai"): asked one at a time, never filled from dues
  const [looseAsk, setLooseAsk] = useState<{ vals: number[]; fields: Partial<Record<Field, number>>; fixes: Fix[] } | null>(null);
  // a sound-alike amount kept from two guesses: said in the read-back, not asked on its own
  const alike = useRef<Alike | null>(null);
  const alikeNext = useRef<Alike | null>(null);
  // the last answer was heard but not understood
  const [retry, setRetry] = useState(false);
  // big amounts read back to her, by field: only these may be saved
  const bigOk = useRef<Partial<TurnValues>>({});
  // the last answer was heard the same in every guess and fully understood, or was typed
  const sure = useRef(false);
  // the member saved last and when, so "kaadu" said right after the move goes back to her
  const lastSaved = useRef<LastSave | null>(null);
  const restored = useRef(false);
  if (!restored.current) { restored.current = true; lastSaved.current = lastSaveKept(readLast(), meeting!.id, meeting!.turns, Date.now(), performance.timeOrigin, performance.now()); }
  // the last question or read-back spoken on this turn, for "malli cheppu"
  const lastSaid = useRef<Texts | null>(null);
  const speak = (x: Texts, onStart?: () => void) => { lastSaid.current = x; ctx.speakT(x, onStart); };
  // measured on this phone for the last utterance, in ms
  const [lat, setLat] = useState<{ listen?: number; understand?: number; speak?: number; engine?: keyof typeof ENGINE_KEY }>({});
  // one save per read-back, even when a stale mic result or a double tap arrives
  const saveOnce = useRef(oneShot()).current;
  const manyRef = useRef<{ items: { id: string; name: string; v: TurnValues; exp: NonNullable<typeof exp>; owed: number }[] } | null>(null);
  // a sentence that names another member: it is applied once that member's turn is open
  const carry = useRef<{ id: string; alts: string[] } | null>(null);
  // two members sound like the name that was said: the secretary picks, the sentence then goes to that member
  // set when the secretary has picked the member, so the name is not matched again
  const nameOk = useRef(false);
  // a balance was asked for in front of the group: whose, until she says yes or no to "this will be read aloud"
  const privFor = useRef<string | null>(null);
  const onResultRef = useRef<(a: string[], ms?: number) => void>(() => {});
  // the member on screen now, so an AI answer that comes back late never goes to the next member
  const curId = useRef(m?.id);
  curId.current = m?.id;
  // when this member's screen opened: a bare "next" right after it was meant for the screen before (roll call), not to skip her
  const shownAt = useRef({ id: m?.id, at: Date.now() });
  if (shownAt.current.id !== m?.id) shownAt.current = { id: m?.id, at: Date.now() };
  const [whoAsk, setWhoAsk] = useState<{ names: string[]; alts: string[]; said: string } | null>(null);
  // "Padma vachindi" or "Rani velipoyindi" read back, waiting for a yes before the attendance line is written
  const [evAsk, setEvAsk] = useState<{ kind: 'late' | 'left'; id: string; name: string; alts: string[]; text: string; prev: Texts | null } | null>(null);
  // "Will remember: 'Ranamma' = Ramanamma" after a name was picked for a word that matched no one for sure
  const [learnt, setLearnt] = useState('');
  const learntNew = useRef(false);
  const dev = useDev();
  // a warning can sit below the fold on a laptop with the type box open: bring it into view once
  const noticeRef = useRef<HTMLDivElement>(null);
  const choiceRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (notice) showAboveDock(choiceRef.current ?? noticeRef.current); }, [notice]);
  const pickRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pick.length) showAboveDock(pickRef.current); }, [pick]);
  // the loan-left line sits under the read-back, below the fold on a laptop
  const leftRef = useRef<HTMLDivElement>(null);
  // the read-back itself is below the fold on a laptop with the type box open
  const readRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (stage === 'confirm' || readBack) showAboveDock(leftRef.current ?? readRef.current); }, [stage, readBack]);

  // layout effect: reset before any new event can reach the previous member's handler
  useLayoutEffect(() => { setHeard({}); setTake(null); setSaidBy(''); setStage('idle'); setReadBack(null); misses.current = 0; setSteer(false); setSoft('ok'); setKpField(null); setKpVal(''); setTyped(new Set()); setGuesses([]); setCorrecting(false);
    setSpokenFlags(''); setChosen(''); setAlts([]); setShowAll(false); setSaid(new Set()); setTracked(false); setPaused(false); setLat({}); setPick([]); setTie(null); setNotice(''); setWhoAsk(null); setLooseAsk(null); alike.current = null; alikeNext.current = null; setRetry(false); saveOnce.reset(); bigOk.current = {}; sure.current = false; lastSaid.current = null; noiseSaid.current = false; manyRef.current = null; }, [m?.id]);
  useEffect(() => {
    const lead = turnLead.t; turnLead.t = null;
    if (m && !done) speak(lead ? joinT(lead, say.rollName(m.name)) : say.rollName(m.name));
  }, [m?.id]);
  // leaving this member closes her mic and stops her read-back, so later words never reach her
  useEffect(() => () => { ctx.stopMic(); window.speechSynthesis?.cancel(); }, [m?.id]);
  // the tapped "all as due" button went away when the read-back opened: focus goes to the save button
  const yesRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (stage !== 'confirm') return;
    const t = setTimeout(() => { if (focusLost(document.activeElement, document.body)) yesRef.current?.focus({ preventScroll: true }); });
    return () => clearTimeout(t);
  }, [stage]);
  // the tapped button went away with the last member: the screen reader starts again at this member's name
  const nameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => { if (focusLost(document.activeElement, document.body)) nameRef.current?.focus({ preventScroll: true }); });
    return () => clearTimeout(t);
  }, [m?.id]);
  // the members opened this meeting, in order, so "go back" returns to the one before even when the list went round
  useEffect(() => {
    if (!m) return;
    if (visited.meeting !== meeting!.id) { visited.meeting = meeting!.id; visited.ids = []; }
    if (visited.ids[visited.ids.length - 1] !== m.id) visited.ids.push(m.id);
  }, [m?.id]);
  // run after the reset above has re-rendered, so the sentence sees this member's state, not the previous one's
  useEffect(() => {
    const c = carry.current;
    if (!c || c.id !== m?.id) return;
    carry.current = null;
    const id = setTimeout(() => { nameOk.current = true; onResultRef.current(c.alts); }, 0);
    return () => clearTimeout(id);
  }, [m?.id]);
  // a saved turn moves straight on to the next member, so nothing said next is lost; the saved line stays up a few seconds,
  // and comes back after a reload inside that time
  // one more try is asked for in plain words the first time a member's take is unclear
  const reasked = useRef(0);
  useEffect(() => { reasked.current = 0; setCorrNote(''); }, [m?.id]);
  // "was ₹600, now ₹500" after a saved turn is corrected; both entries stay in the chain
  const [corrNote, setCorrNote] = useState('');
  const [savedNote, setSavedNote] = useState(() => lastSaved.current && savedLineOf(lastSaved.current, lang, ageOf(lastSaved.current)));
  useEffect(() => {
    if (!savedNote) return;
    window.scrollTo(0, 0);
    // up for as long as a spoken "kaadu" still goes back to her
    const id = setTimeout(() => setSavedNote(null), savedNote.left);
    return () => clearTimeout(id);
  }, [savedNote]);
  // after the last member, go straight to loans
  useEffect(() => {
    if (!m) { ctx.setSession({ meetingId: meeting!.id, step: 'loans', index: 0 }); ctx.go('loan'); }
  }, [m]);

  if (!m || !exp) {
    if (!queue.length) return <section><Empty icon="users" text={str('emptyQueue', lang)} /></section>;
    return <section><div className="bigname"><Icon name="check" size={48} /></div><button className="primary" onClick={() => { ctx.setSession({ meetingId: meeting!.id, step: 'loans', index: 0 });
      ctx.go('loan'); }}><Icon name="book" /> {t('loans', lang)}</button></section>;
  }

  // anything the member did not say is the amount due
  const full = (h: Partial<TurnValues>): TurnValues => ({ ...dueValues(exp), ...h });
  // every doubt (a slip of a zero, far above due, a sound-alike, more than she owes) is one line in the one read-back
  const doReadBack = (h0: Partial<TurnValues>) => {
    const fd = foldDoubts(full(h0), exp, owed, alike.current);
    alike.current = null;
    const h: Partial<TurnValues> = fd.v.principal !== full(h0).principal ? { ...h0, principal: fd.v.principal } : h0;
    if (h !== h0) setHeard(h);
    fd.big.forEach((f) => { bigOk.current = { ...bigOk.current, [f]: fd.v[f] }; });
    const big = CHIPS.some((c) => outOfRange(fd.v[c.f], exp[c.ex]));
    // a sure answer that is exactly what is due gets the short line; anything else is read out field by field
    const tx = sure.current && !big && !fd.notes.length && allAsDue(fd.v, dueValues(exp)) ? shortReadBack(m.name, fd.v) : say.readBack(m.name, fd.v, exp);
    const warn = (l: Lang) => (big && !fd.notes.length ? ' ' + t('confirmBig', l) : '');
    const rb = Object.fromEntries(LANGS.map((l) => [l, [...fd.notes.map((n) => n[l]), pickText(tx, l) + warn(l)].join(' ')])) as Record<Lang, string>;
    setReadBack(rb);
    const t0 = performance.now();
    const onStart = () => setLat((x) => ({ ...x, speak: performance.now() - t0 }));
    speak(rb, onStart);
    setStage('confirm');
    saveOnce.reset();
  };
  const unsureBig = (v: TurnValues) => CHIPS.find((c) => bigOf(c.pf, v[c.f], exp) && bigOk.current[c.f] !== v[c.f]);
  const firstEmpty = () => CHIPS.find((c) => heard[c.f] === undefined)?.f ?? 'savings';

  // line: what to say for words heard but not understood; without it the screen's own retry was already said
  // heard: only the words heard, said with the keypad line when the mic stops, so no spoken question is left open
  const fail = (prev = misses.current, line?: Record<Lang, string>, heard?: Record<Lang, string>) => {
    const r = missCount(prev, false);
    const lv = ctx.take();
    misses.current = r.n; setSteer(r.steer); setSoft(lv);
    buzz();
    // the too-noisy or too-soft note is said once for each member, not on every miss
    let tx = r.steer && heard ? heard : line;
    if (tx && lv !== 'ok' && !noiseSaid.current) { noiseSaid.current = true; tx = joinT(tx, strT(lv === 'noisy' ? 'tooNoisy' : 'tooQuiet')); }
    if (r.steer) { ctx.stopAuto(); setKpField(firstEmpty()); ctx.speakT(tx ? joinT(tx, say.keypad()) : say.keypad()); }
    else if (tx) speak(tx);
  };
  // words heard but not understood: say what was heard and the best guess or the missing piece, never a bare "say again"
  const missed = (text: string, p: Parsed, a: string[], prior: number, again = false) => {
    const r = missReply(text, p, exp, stage === 'confirm');
    setGuesses(a.slice(0, 3)); setNotice(pickText(r.texts, lang) + (again ? ' ' + pickText(fs.reask, lang) : '')); setRetry(true);
    if (r.ask) { const c = CHIPS.find((x) => x.pf === r.ask); if (c) { setKpField(c.f); setKpVal(''); } }
    fail(prior, r.texts, r.heard);
  };

  const showDone = done && !correcting;
  // named fields first, then each correction on the one field it names or the one that holds the old amount
  const applyAndRead = (base: Partial<TurnValues>, fields: Partial<Record<Field, number>>, fixes: Fix[], pre: (keyof TurnValues)[]) => {
    const r = applyUtterance(base, fields, fixes, CHIPS);
    if (r.kind === 'nomatch') { const v = { from: inr(r.from) }; setNotice(str('noMatch', lang, v)); speak(strT('noMatch', v)); return; }
    if (r.kind === 'tie') {
      const v = { from: inr(r.rest[0].from) };
      setTie({ ...r, pre: [...pre, ...r.touched] }); setNotice(str('whichField', lang, v)); speak(strT('whichField', v)); return;
    }
    const sd = new Set(said);
    [...pre, ...r.touched].forEach((f) => sd.add(f));
    if (showDone) setCorrecting(true);
    // what was said replaces any half-typed keypad entry, so the screen shows one thing
    setKpField(null); setKpVal('');
    setSaid(sd); if (!showDone) setTracked(true); setHeard(r.h); doReadBack(r.h);
  };
  // the one field the member gave, so "kaadu, 400" at the read-back fixes that field
  const onlySaid = stage === 'confirm' && said.size === 1 ? CHIPS.find((c) => said.has(c.f))?.pf : undefined;
  // the screen as the AI backup should see it: who is on screen, what is due and what was just read back
  const amts = (x: TurnValues) => ({ savings: x.savings, instalment: x.principal, interest: x.interest, fine: x.fine });
  const tryAi = (a: string[], listenMs?: number) => {
    const c: AiContext = { mode: 'turn', member: m.name, due: amts(dueValues(exp)), shown: stage === 'confirm' ? amts(full(heard)) : undefined, stage: stage === 'confirm' ? 'confirm' : null };
    const id = m.id;
    return ctx.rescue(a, c, (x) => { if (curId.current === id) onResultRef.current(x, listenMs); });
  };
  const onResult = (a: string[], listenMs?: number) => {
    const skipName = nameOk.current; nameOk.current = false;
    alike.current = alikeNext.current; alikeNext.current = null;
    // a miss here counts on from the misses before it; anything understood starts the count again
    const prior = misses.current; misses.current = 0;
    const asked = kpField ? CHIPS.find((c) => c.f === kpField)!.pf : undefined;
    const t0 = performance.now();
    const best = chooseAlternative(a, {}, asked);
    sure.current = turnRisk(a, best.parsed) < SURE_RISK;
    const p0 = loneToDue(correctAtConfirm(best.parsed, onlySaid), asked ? undefined : onlyDue(exp!) ?? sameAsDue(exp!, best.parsed.loose));
    // "vayida ledu" or "emi kattaledu": those amounts are 0 and are read back like any other
    // her own name in the sentence ("Padma podupu kattaledu") is left out first
    const none = best.ambiguous ? null : noneOf(withoutName(best.text, m.name));
    const p1 = none ? { ...p0, fields: none, loose: [], corrections: [], cmds: [], doubt: [], words: [] } : p0;
    // "appu motham kattesindi": the instalment is all she owes by the books, with this month's interest, and it is read back first
    const payOff = owed > 0 && !best.ambiguous && closesLoan(best.text) && p1.fields.instalment === undefined && !p1.loose.length && !p1.corrections.length;
    const p = payOff ? { ...p1, fields: { ...p1.fields, instalment: owed, interest: p1.fields.interest ?? exp!.interest }, doubt: p1.doubt.filter((d) => d !== 'unresolved') } : p1;
    // the phone heard its own read-back: nothing changes and the mic listens again
    if (speechIn.echoOf(best.text, plainCmd(best.text, p))) { nameOk.current = skipName; misses.current = prior; setTimeout(() => ctx.talkRef.current?.(), 0); return; }
    if (privFor.current) {
      const who = privFor.current; privFor.current = null;
      const ans = privacyAnswer(best.text);
      const tx = ans === 'yes' ? privateBalanceText(group, ctx.log, who) : ans === 'no' ? privacyDeclined() : null;
      if (tx) { setPaused(false); setReadBack(tx); speak(tx); return; }
    }
    if (evAsk) {
      setEvAsk(null);
      if (hasCmd(best.text, 'yes') && !saysNo(best.text)) { void saveEvent(evAsk); return; }
      if (saysNo(best.text) && !Object.keys(p.fields).length && !p.loose.length) { setReadBack(evAsk.prev); speak(evAsk.prev ?? say.rollName(m.name)); return; }
    }
    // "Padma vachindi", "Rani had to leave": a name and an event only, read back and saved after a yes
    const arr = !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length
      ? parseArrival(best.text, group.members.filter((x) => !members[x.id]?.exited).map((x) => x.name)) : null;
    if (arr?.kind === 'ask') { const tx = evT('whichMember', { names: arr.names.join(', ') }); setReadBack(tx); speak(tx); return; }
    const am = arr ? group.members.find((x) => x.name === arr.name) : undefined;
    if (arr && am && (arr.kind === 'left' || meeting!.attendance[am.id] !== 'present')) {
      if (arr.kind === 'left' && (meeting!.attendance[am.id] !== 'present' || meeting!.left?.[am.id])) { const tx = evT('leftNotHere', { name: am.name }); setReadBack(tx); speak(tx); return; }
      const tx = evT(arr.kind === 'late' ? 'lateAsk' : 'leftAsk', { name: am.name });
      setEvAsk({ kind: arr.kind, id: am.id, name: am.name, alts: a, text: best.text, prev: readBackT }); setReadBack(tx); speak(tx); return;
    }
    // "what did you hear": the words heard last are said back; nothing changes
    if (heardAsk(best.text)) { const tx = take ? strT('missHeard', { said: take.text }) : say.rollName(m.name); setReadBack(tx); speak(tx); return; }
    // which engine read this sentence: the rules, or the AI backup whose answer came back as a plain sentence
    const via = ctx.fromAi(a) ? lastAiVia() : 'rules';
    setLat({ listen: listenMs, understand: performance.now() - t0, ...(via ? { engine: via } : {}) });
    setTake({ text: ctx.heardOf(best.text), others: a.filter((x) => x !== best.text).slice(0, 3), fields: p.fields, rule: heardRule(best.parsed, p, !!none) });
    if (learntNew.current) learntNew.current = false; else setLearnt('');
    // "evaru ivvaledu" and the like are answered for the whole group before any amount, "no" or name is read; nothing is saved
    const q = !p0.corrections.length && !Object.keys(p0.fields).length && !p0.loose.length ? groupAsk(best.text) : null;
    if (q) { setPaused(false); const tx = groupAnswer(q, group, ctx.log, meeting!.id); setReadBack(tx); speak(q === 'overdue' ? aloud(tx) : tx); return; }
    // "malli cheppu": the question or read-back on screen is said again and stays as it is
    if (saysRepeat(best.text, p) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) { setPaused(false); speak(lastSaid.current ?? say.rollName(m.name)); return; }
    // "inka evaru migilaru": the members with no saved turn yet, said and shown; nothing else changes
    if (hasCmd(best.text, 'left') && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) { const tx = leftLine(queue.filter((x) => !meeting!.turns[x.id] && !meeting!.left?.[x.id]).map((x) => x.name)); setReadBack(tx); speak(tx); return; }
    // "meeting mugimpu" in the middle of the turns: the Close step lists who is not done and asks a second yes
    if (hasCmd(best.text, 'close') && !hasCmd(best.text, 'no') && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) {
      ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); return;
    }
    // "kaadu" to "which one is ₹X?" or to two close names: the question goes, what was heard before stays
    if ((tie || looseAsk || whoAsk) && dropsAsk(best.text, p)) {
      const k = whoAsk ? 'askWhoNo' : 'askFieldNo';
      setPaused(false); setTie(null); setLooseAsk(null); setWhoAsk(null); setSoft('ok'); setRetry(false); setSteer(false);
      setNotice(str(k, lang)); speak(strT(k)); return;
    }
    if (dropsPick(best.text, p, pick)) {
      setPaused(false); setPick([]); setSoft('ok'); setRetry(false); setSteer(false);
      setNotice(str('pickNo', lang)); speak(strT('pickNo')); return;
    }
    setPaused(false); setPick([]); setTie(null); setNotice(''); setLooseAsk(null); setSoft('ok'); setRetry(false); setSteer(false);
    // "aagu": stop the read-back and the mic; nothing is saved and nothing changes. "savings 100, no wait, 200" is not a pause
    if (p.cmds.includes('pause') && !Object.keys(p.fields).length && !p.loose.length && !p.corrections.length) {
      window.speechSynthesis?.cancel(); speechIn.stop();
      setPaused(true); setLat({ listen: listenMs, understand: performance.now() - t0 });
      return;
    }
    setGuesses([]);
    // "naa balance entha" or "Lakshmi passbook": said for the member named, else the one on screen; nothing is drafted
    // never with an amount: "kist 500 hi diya baaki agle mahine" is a part payment, not a balance question
    if ((p.cmds.includes('balance') || p.cmds.includes('passbook')) && !Object.keys(p.fields).length && !p.loose.length && !p.corrections.length) {
      const nm = p.words.length ? matchName(p.words.join(' '), group.members.map((x) => x.name)).best : null;
      const bm = group.members.find((x) => x.name === nm) ?? m, bs = members[bm.id];
      // out loud only after she agrees; in private mode it is shown and not said, so there is nothing to ask
      if (!privateOn()) { privFor.current = bm.id; const ask = privacyAsk(); setReadBack(ask); speak(ask); return; }
      const tx = say.balance(bm.name, bs.savingsTotal, bs.loanOutstanding); setReadBack(tx); speak(aloud(tx)); return;
    }
    // guesses that disagree on money or yes/no are never settled by the phone: the secretary picks
    // guesses that differ in one amount only, or one number word often heard for another ("fifty" or "fifteen") that
    // is not the amount due: the first is taken and the other is said in the read-back, so one yes settles it
    const c2 = best.ambiguous === 'amount' ? amountChoice(best.choices, asked) : null;
    const c3 = c2 ?? (!best.ambiguous && exp ? soundAlike(best.text, asked, (f) => (f === 'loan' ? undefined : exp[f])) : null);
    if (c3) { alikeNext.current = { field: c3.field ?? asked ?? null, a: c3.a, b: c3.b }; onResult([c3.texts[0]], listenMs); return; }
    if (best.ambiguous === 'amount' && tryAi(a, listenMs)) return;
    if (best.ambiguous === 'amount' || best.ambiguous === 'consent') { setPick(best.choices); speak(strT('whichOne')); return; }
    // a sign, a unit or a money word without an amount: ask again, fill nothing from dues
    if (best.ambiguous || p.doubt.length) {
      if (tryAi(a, listenMs)) return;
      const again = needsReask({ ambiguous: true, asked: reasked.current }); reasked.current++;
      missed(best.text, p, a, prior, again); return;
    }
    // a read-back of several members at once: a plain yes saves each of them, a no or anything else drops it
    if (stage === 'confirm' && manyRef.current) {
      if (p.cmds.includes('yes') && !saysNo(best.text) && !Object.keys(p.fields).length && !p.loose.length && !p.corrections.length) { void saveMany(); return; }
      manyRef.current = null;
      if (saysNo(best.text)) { refuse(); return; }
    }
    // "Anjamma, Rani and Fathima are all as due": one read-back for all of them, one yes saves each one's own entry
    const many = !showDone && !correcting ? manyDue(best.text, group.members.map((x) => x.name)) : null;
    if (many) { startMany(many, a, best.text); return; }
    // "naaku padi vela appu kavali": a loan for the member on screen; her turn waits until it is decided
    if (isLoanRequest(best.text)) { ctx.openLoan(best.text, m.id); return; }
    // "absent", "she is not here" on her own turn, with no other member named: written as leaving, only after a yes
    if (stage === 'idle' && !showDone && !correcting && !Object.keys(heard).length && hasCmd(best.text, 'absent') && !hasCmd(best.text, 'present') && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length
      && meeting!.attendance[m.id] === 'present' && !meeting!.left?.[m.id]) {
      const other = p.words.length ? matchName(p.words.join(' '), group.members.map((x) => x.name)).best : null;
      if (!other || other === m.name) {
        const tx = evT('leftAsk', { name: m.name });
        setEvAsk({ kind: 'left', id: m.id, name: m.name, alts: a, text: best.text, prev: readBackT }); setReadBack(tx); speak(tx); return;
      }
    }
    // "all paid", "same as usual": everything as due, read back and saved only after a yes
    if (stage === 'idle' && !showDone && !correcting && saysAllPaid(best.text, p)) {
      const h = full(heard);
      setAlts(a); setChosen(best.text); setTracked(true);
      setHeard(h); doReadBack(h); return;
    }
    // "how much should she pay": this month's dues are said, and a yes then reads them back to save
    if (stage === 'idle' && !showDone && !correcting && asksDue(best.text, p)) {
      const tx = dueAnswer(m.name, exp!); setReadBack(tx); speak(tx); return;
    }
    // "go back", "venakki vellu", "vapas jao": the member before this one, her saved turn open for correcting;
    // "go back to Lakshmi": that member; "undo that" on a saved turn opens it, elsewhere it is the last save
    const bk = backAsk(best.text);
    const backName = bk ? null : backToWho(best.text);
    const backHit = backName ? matchName(backName, queue.map((x) => x.name)) : null;
    if (bk || (backHit?.best && !backHit.ambiguous)) {
      if (bk === 'undo' && showDone) { openFix(); return; }
      const ls = lastSaved.current;
      const named = backHit?.best ? queue.find((x) => x.name === backHit.best) : undefined;
      const savedLast = ls && ls.id !== m.id ? queue.find((x) => x.id === ls.id) : undefined;
      while (visited.ids.length && visited.ids[visited.ids.length - 1] === m.id) visited.ids.pop();
      const seen = named ? undefined : queue.find((x) => x.id === visited.ids.pop());
      const before = queue.indexOf(m) > 0 ? queue[queue.indexOf(m) - 1] : undefined;
      const to = named ?? (bk === 'undo' ? savedLast ?? seen : seen ?? savedLast) ?? before;
      if (!to) { ctx.back(); return; }
      if (to === m) { if (done) openFix(); else speak(readBackT ?? say.rollName(m.name)); return; }
      lastSaved.current = null; keepLast(null);
      if (meeting!.turns[to.id]) carry.current = { id: to.id, alts: ['kaadu'] };
      goTo(queue.indexOf(to)); return;
    }
    // "cancel", "vaddu": what was heard is dropped and her amounts are asked again; on a saved turn it opens for correcting
    if (cancelAsk(best.text)) { if (showDone && stage !== 'saved') openFix(); else refuse(); return; }
    // "next", "tarvati" on her turn with nothing heard yet: the same as the Next button, she stays on the list
    if (stage === 'idle' && !showDone && !correcting && Object.keys(heard).length === 0 && isNextOnly(p) && pendingAfter() >= 0) { if (Date.now() - shownAt.current.at >= NEXT_GRACE_MS) skip(); return; }
    // "tarvata chuddam" or "skip": the same as the Skip button; on a saved turn the meeting just moves on
    if (saysSkip(best.text) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) {
      if (done) { next(); return; }
      if (pendingAfter() < 0) { const v = { name: m.name }; setNotice(str('skipNone', lang, v)); speak(strT('skipNone', v)); return; }
      skip(); return;
    }
    // "Padma savings 100, instalment 500": the member named first takes the sentence; two close names are never guessed
    const said = p.words.join(' ');
    if (said && !skipName && (Object.keys(p.fields).length || p.loose.length || p.corrections.length || !p.cmds.length)) {
      const away = group.members.filter((x) => meeting!.attendance[x.id] !== 'present' && !members[x.id]?.exited).map((x) => x.name);
      const gone = group.members.filter((x) => members[x.id]?.exited).map((x) => x.name);
      // a word the secretary has matched to a member before on this phone finds her straight away
      const r = namedIn(withAlias(said, group.members, loadAliases(group.name)), queue.map((x) => x.name), away, gone);
      if (r?.kind === 'ask') { setWhoAsk({ names: r.names, alts: a, said }); speak(strT('whichOne')); return; }
      // a member who is not here is never given the amounts, and they do not go to the member on screen either
      if (r?.kind === 'absent' || r?.kind === 'gone') { notHere(r.name, a, best.text); return; }
      const hit = r ? queue.find((x) => x.name === r.name) : undefined;
      if (hit && hit !== m) { carry.current = { id: hit.id, alts: a }; goTo(queue.indexOf(hit)); return; }
    }
    // "kaadu" or "debbai kaadu enabhai" right after the move: it is about the member saved just before
    const ls = lastSaved.current;
    const prev = ls ? queue.find((x) => x.id === ls.id) : undefined;
    if (ls && prev && prev !== m && meeting!.turns[prev.id] && !skipName
      && toLast(best.text, p, { age: ageOf(ls), saved: ls.saved, empty: stage === 'idle' && !showDone && !correcting && Object.keys(heard).length === 0 })) {
      lastSaved.current = null; keepLast(null);
      carry.current = { id: prev.id, alts: a }; goTo(queue.indexOf(prev)); return;
    }
    // a correction word alone on a saved turn opens it for correcting
    if (showDone && (saysUndo(best.text) || saysPrevious(best.text)) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) { openFix(); return; }
    if (movesOn(p, { stage, done: !!done, correcting })) { next(); return; }
    // a saved turn can still be corrected by voice: the new entry points to the old one
    const base: Partial<TurnValues> = showDone ? amountsOf(done!.values) : full(heard);
    // an amount with no field word, or under "appu", is asked about instead of being dropped
    const extra = [...(asked ? [] : p.loose), ...(p.fields.loan !== undefined ? [p.fields.loan] : [])];
    // a correction word with an amount at the read-back that the rules made no correction of
    if (stage === 'confirm' && correctionMiss(best.text, p.corrections.length) && tryAi(a, listenMs)) return;
    if (extra.length) {
      if (tryAi(a, listenMs)) return;
      const named = { ...p.fields }; delete named.loan;
      setAlts(a); setChosen(best.text);
      askLoose({ vals: extra, fields: named, fixes: p.corrections });
      return;
    }
    if (p.corrections.length || Object.keys(p.fields).length) {
      setAlts(a); setChosen(best.text);
      applyAndRead(base, p.fields, p.corrections, []);
      return;
    }
    if (stage === 'confirm' && p.cmds.includes('yes')) { save(heard); return; }
    // "sare" after the more-than-owed warning takes the fix it offered
    if (over && p.cmds.includes('yes')) { fixOver(); return; }
    if (over && saysNo(best.text)) { refuse(); return; }
    if (stage === 'idle' && !correcting && p.cmds.includes('yes')) {
      // "sare" alone means everything as due; the read-back still asks to confirm
      const h = full(heard);
      setAlts(a); setChosen(best.text);
      if (!showDone) setTracked(true);
      setHeard(h); doReadBack(h); return;
    }
    // "next" at the read-back is not a miss: the turn is saved only on a yes
    if (stage === 'confirm' && p.cmds.includes('next')) { setNotice(str('sayYesToSave', lang)); speak(strT('sayYesToSave')); return; }
    // a bare "ledu" to the read-back is a no, not "she is not here"
    if (stage === 'confirm' && (saysNo(best.text) || /^(?:ledu|ledhu|లేదు|లేదండి|లేదమ్మా)$/.test(best.text.trim().toLowerCase()))) { refuse(); return; }
    if (tryAi(a, listenMs)) return;
    if (tryIntent(best.text, a, prior)) return;
    missed(best.text, p, a, prior);
  };
  // nothing above read the words: the server names one action and this screen's own steps carry it out
  const tryIntent = (text: string, a: string[], prior: number) => {
    const id = m.id;
    // a read-back, a big-amount check or the more-than-owed fix waits for the secretary's own yes
    const waits = stage === 'confirm' || over;
    return ctx.understand(text, { screen: 'turn', member: m.name, due: amts(dueValues(exp)), stage: waits ? 'confirm' : null }, (x, s) => {
      if (curId.current !== id) return;
      if (x.action === 'loan_request') { ctx.openLoan(s!, (group.members.find((g) => g.name === x.member) ?? m).id); return; }
      if (s) { onResultRef.current([s]); return; }
      if (x.action === 'ask') { const tx = answerAsk(x.kind, group, ctx.log, meeting!.id, x.member ?? m.name); setReadBack(tx); speak(tx); return; }
      if (x.action === 'open') {
        if (x.screen === 'close') { ctx.setSession({ meetingId: meeting!.id, step: 'close', index: 0 }); ctx.go('close'); }
        else if (x.screen === 'loan') ctx.openLoan('', m.id);
        else ctx.go(x.screen === 'settings' ? 'home' : x.screen);
        return;
      }
      const hint = intentHint(x.action === 'none' ? x.reason : 'unclear');
      setGuesses(a.slice(0, 3)); setNotice(hint[lang]); setRetry(true);
      fail(prior, hint);
    });
  };

  onResultRef.current = onResult;

  // a member marked absent: said, and a yes marks her present as a late arrival; one who left the group is only said
  const notHere = (name: string, a: string[], text: string) => {
    const x = group.members.find((y) => y.name === name)!;
    if (members[x.id]?.exited) { const tx = evT('goneAsk', { name }); setNotice(pickText(tx, lang)); speak(tx); return; }
    const tx = evT('absentAsk', { name });
    setEvAsk({ kind: 'late', id: x.id, name, alts: a, text, prev: readBackT }); setReadBack(tx); speak(tx);
  };
  const sumOf = (v: TurnValues) => v.savings + v.principal + v.interest + v.fine;
  const startMany = (names: string[], a: string[], text: string) => {
    const picked = names.map((n) => group.members.find((x) => x.name === n)!).filter(Boolean);
    const away = picked.find((x) => meeting!.attendance[x.id] !== 'present' || members[x.id]?.exited);
    if (away) { notHere(away.name, a, text); return; }
    const items = picked.filter((x) => !meeting!.turns[x.id]).map((x) => {
      const b = withoutTodayLoans(members[x.id], meeting!.loans, x.id);
      const e = expectedFor(group, b);
      return { id: x.id, name: x.name, v: dueValues(e), exp: e, owed: owedOf(b) };
    });
    if (!items.length) { const tx = leftLine(queue.filter((x) => !meeting!.turns[x.id]).map((x) => x.name)); setReadBack(tx); speak(tx); return; }
    const vals = { list: items.map((i) => i.name + ' ₹' + inr(sumOf(i.v))).join(', '), total: inr(items.reduce((s, i) => s + sumOf(i.v), 0)), n: items.length };
    const tx = strT('readMany', vals);
    manyRef.current = { items };
    setHeard({}); setAlts(a); setChosen(text);
    setReadBack(tx); speak(tx);
    setStage('confirm');
    saveOnce.reset();
  };
  const saveMany = async () => {
    const job = manyRef.current;
    if (!job || curId.current !== m.id || !saveOnce.take()) return;
    ctx.stopMic();
    const ids = new Set(job.items.map((i) => i.id));
    // the first member from here on (this one included) who is still waiting after these saves
    let j = -1;
    for (let k = 0; k < queue.length; k++) { const x = queue[(qi + k) % queue.length]; if (!meeting!.turns[x.id] && !ids.has(x.id)) { j = (qi + k) % queue.length; break; } }
    const nextS = { meetingId: meeting!.id, step: j < 0 ? 'loans' : 'turns', index: Math.max(0, j) } as const;
    try {
      for (let k = 0; k < job.items.length; k++) {
        const it = job.items[k];
        await ctx.append({
          meetingId: meeting!.id, type: 'turn', member: it.id, values: { ...it.v, applied: Math.min(it.v.principal, it.owed), flags: flagsFor(it.exp, it.v, it.owed), expected: it.exp },
          alternatives: alts, chosenText: chosen, mode: 'voice', corrects: null,
        }, k === job.items.length - 1 ? nextS : undefined);
      }
    } catch { saveOnce.reset(); return; } // the save-failed banner explains; what was saved stays saved and is shown
    manyRef.current = null;
    setReadBack(null);
    const tx = strT('savedMany', { n: job.items.length, names: job.items.map((i) => i.name).join(', ') });
    setNotice(pickText(tx, lang));
    buzz();
    if (j < 0) { speak(tx); ctx.go('loan'); return; }
    if (queue[j] !== m) turnLead.t = tx; else { setStage('idle'); speak(tx); }
  };

  const save = async (h: Partial<TurnValues>) => {
    if (stage === 'saved' || curId.current !== m.id || !saveOnce.take()) return;
    const v = full(h);
    // a big amount never saves without its own yes
    if (unsureBig(v)) { saveOnce.reset(); doReadBack(h); return; }
    ctx.stopMic();
    if (overpayOf(v.principal, owed) > 0) { saveOnce.reset(); return; }
    const flags: Flag[] = flagsFor(exp, v, owed);
    if (typed.size) flags.push('typed');
    if (CHIPS.some((c) => outOfRange(v[c.f], exp[c.ex]))) flags.push('out_of_range');
    const j = pendingAfter();
    let e;
    try {
      e = await ctx.append({
        meetingId: meeting!.id, type: 'turn', member: m.id, values: { ...v, applied: Math.min(v.principal, owed), flags, expected: exp,
          ...(correcting && done ? { disputed: { was: amountsOf(done.values), wasId: done.id } } : {}), ...(saidBy ? { saidBy } : {}) },
        alternatives: alts, chosenText: chosen, mode: typed.size ? 'keypad' : 'voice', corrects: correcting && done ? done.id : null,
      }, { meetingId: meeting!.id, step: j < 0 ? 'loans' : 'turns', index: Math.max(0, j) });
    } catch { saveOnce.reset(); return; } // the save-failed banner explains; the secretary can try again
    setTyped(new Set());
    if (correcting && done) {
      const sum = (x: Partial<TurnValues>) => (x.savings ?? 0) + (x.principal ?? 0) + (x.interest ?? 0) + (x.fine ?? 0);
      setCorrNote(ui('corrected', lang, { was: '₹' + inr(sum(amountsOf(done.values))), now: '₹' + inr(sum(v)) }));
    }
    const ft = shortfalls(exp, v);
    setReadBack(null);
    lastSaved.current = { meetingId: meeting!.id, id: m.id, entry: e.id, at: Date.now(), page: performance.timeOrigin, t: performance.now(), saved: [v.savings, v.principal, v.interest, v.fine],
      line: { text: m.name + ' ₹' + inr(v.savings + v.principal + v.interest + v.fine), flags: ft } };
    keepLast(lastSaved.current);
    setSavedNote(savedLineOf(lastSaved.current, lang));
    buzz();
    if (j < 0) ctx.go('loan');
  };

  // the next member after this one (wrapping round) who has no saved turn yet
  const qi = queue.indexOf(m);
  const pendingAfter = () => { for (let k = 1; k < queue.length; k++) { const j = (qi + k) % queue.length; if (!meeting!.turns[queue[j].id] && !meeting!.left?.[queue[j].id]) return j; } return -1; };
  // the late member joins the queue and her turn opens now; one who leaves is not waited for
  const saveEvent = async (x: NonNullable<typeof evAsk>) => {
    const time = hhmm(new Date().toISOString());
    let nextS: { meetingId: string; step: 'turns' | 'loans'; index: number } | undefined;
    if (x.kind === 'late') {
      // she joins the queue in her place; the turn on screen stays open and the order comes round to her
      const q = group.members.filter((y) => (meeting!.attendance[y.id] === 'present' || y.id === x.id) && !members[y.id]?.exited);
      nextS = { meetingId: meeting!.id, step: 'turns', index: q.findIndex((y) => y.id === m.id) };
    } else if (x.id === m.id && !done) {
      const j = pendingAfter();
      nextS = { meetingId: meeting!.id, step: j < 0 ? 'loans' : 'turns', index: Math.max(0, j) };
    }
    try {
      await ctx.append({ meetingId: meeting!.id, type: 'attendance', member: x.id, values: { status: 'present', event: x.kind },
        alternatives: x.alts, chosenText: x.text, mode: 'voice', corrects: null }, nextS);
    } catch { return; }
    const tx = evT(x.kind === 'late' ? 'lateDone' : 'leftDone', { name: x.name, time });
    setNotice(pickText(tx, lang)); buzz();
    if (nextS?.step === 'loans') { speak(tx); ctx.go('loan'); return; }
    // the question is answered: what was on screen before it comes back
    setReadBack(x.prev);
    speak(tx);
  };
  const goTo = (i: number) => ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: i });
  const next = () => {
    const j = pendingAfter();
    if (j < 0) { ctx.setSession({ meetingId: meeting!.id, step: 'loans', index: 0 }); ctx.go('loan'); }
    else goTo(j);
  };
  const skip = () => { const j = pendingAfter(); if (j >= 0) goTo(j); };
  const mark = (x: typeof m) => (x === m ? <Icon name="play" size={14} /> : meeting!.turns[x.id] ? <Icon name="check" size={16} /> : queue.indexOf(x) < qi ? <Icon name="skip" size={14} /> : '•');
  const stateText = (x: typeof m) => (x === m ? '' : meeting!.turns[x.id] ? str('stateDone', lang) : queue.indexOf(x) < qi ? str('stateSkipped', lang) : str('stateWait', lang));
  const nextUp = queue[pendingAfter()];

  // the heard sentence with the words behind each spoken amount marked in that amount's colour
  const vals: Partial<TurnValues> = showDone ? (done.values as unknown as TurnValues) : heard;
  const over = stage === 'idle' && !showDone && overpayOf(heard.principal ?? 0, owed) > 0;
  const keypadMode = ctx.mode === 'keypad';
  ctx.talkRef.current = () => ctx.listen(onResult, fail);
  // one tap for "everything as due", the same as saying "sare"; the fields not said are marked as entered by hand
  const allDue = () => {
    ctx.stopAuto(true);
    const h = full(heard);
    setTyped(new Set([...typed, ...CHIPS.map((c) => c.f).filter((f) => heard[f] === undefined)]));
    if (!showDone) setTracked(true);
    setKpField(null); setKpVal(''); setHeard(h); sure.current = true; doReadBack(h);
  };
  const askLoose = (q: NonNullable<typeof looseAsk>) => {
    const v = { from: inr(q.vals[0]) };
    setLooseAsk(q); setNotice(str('whichField', lang, v)); speak(strT('whichField', v));
  };
  const pickLoose = (pf: Field) => {
    const q = looseAsk!;
    const fields = { ...q.fields, [pf]: q.vals[0] };
    setNotice('');
    if (q.vals.length > 1) { askLoose({ ...q, vals: q.vals.slice(1), fields }); return; }
    setLooseAsk(null);
    applyAndRead(showDone ? amountsOf(done!.values) : full(heard), fields, q.fixes, []);
  };
  // one tap out of the more-than-owed warning: the instalment becomes what she owes, then the usual read-back
  const fixOver = () => {
    ctx.stopAuto(true);
    const h = { ...heard, principal: owed };
    setTyped(new Set([...typed, 'principal'])); setNotice('');
    if (!showDone) setTracked(true);
    setKpField(null); setKpVal(''); setHeard(h); doReadBack(h);
  };
  // a no at the read-back: everything heard is cleared and the next step is said and shown
  const refuse = () => {
    const v = { name: m.name };
    bigOk.current = {};
    clearHeard(); setHeard({}); setSaid(new Set()); setTyped(new Set()); setTracked(false); setStage('idle'); setReadBack(null); setChosen(''); setAlts([]); setKpField(null); setKpVal(''); setSoft('ok'); setPick([]); setTie(null); setLooseAsk(null); setNotice(str('sayAgainNo', lang, v)); speak(strT('sayAgainNo', v));
  };
  // the saved turn on screen is opened for a correction; the new entry will point to the old one
  const openFix = () => {
    setCorrecting(true); setStage('idle'); setHeard(amountsOf(done!.values)); setReadBack(null);
    const v = { name: m.name }; setNotice(''); speak(strT('fixPrev', v));
  };
  // the "Fix" button on the saved line: back to her saved turn, ready to correct
  const fixLast = (id: string) => {
    const x = queue.find((q) => q.id === id);
    if (!x) return;
    ctx.stopAuto(true); setSavedNote(null); lastSaved.current = null; keepLast(null);
    carry.current = { id, alts: ['kaadu'] }; goTo(queue.indexOf(x));
  };
  const doneN = queue.filter((x) => meeting!.turns[x.id]).length;
  const tot = meeting!.totals;
  const step = stage === 'confirm' ? 'turn-confirm' : stage === 'saved' || showDone ? 'turn-saved' : 'turn-idle';

  return (
    <section className="screen two turn">
      <div className="pane">
        {savedNote && savedNote.id !== m.id && <div className="savedok" role="status"><Icon name="check" size={16} /> {str('savedOk', lang)}: {savedNote.text}{savedNote.flags && <small> · {savedNote.flags}</small>}
          <button className="mini" onClick={() => fixLast(savedNote.id)}><Icon name="edit" /> {t('correct', lang)}</button>
          <i key={savedNote.id + ':' + savedNote.left} className="undobar" aria-hidden="true" style={{ animationDuration: savedNote.left + 'ms' }} /></div>}
        {corrNote && <div className="readback corrected" role="status">{corrNote}</div>}
        {correcting && <div className="note" role="status"><Icon name="edit" size={16} /> {str('fixing', lang, { name: m.name })}</div>}
        <div className="who">
          <div className="whotop">
            <span>{str('turnOf', lang, { n: qi + 1, total: queue.length })}</span>
            <button className="mini phone" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}><Icon name="users" /> {str('allMembers', lang)}</button>
          </div>
          <div className="pbar" role="progressbar" aria-label={ui('turnsDone', lang)} aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={doneN}><i style={{ width: (doneN / queue.length) * 100 + '%' }} /></div>
          <div className="bigname" ref={nameRef} tabIndex={-1}>{m.name}</div>
          <div className="pnext">{nextUp ? <>{str('upNext', lang)}: <b>{nextUp.name}</b></> : <b>{str('lastOne', lang)}</b>}</div>
        </div>
        {showDone && stage !== 'saved' && <div className="note"><Icon name="check" size={16} /> {t('done1', lang)} <button className="mini" onClick={() => { setCorrecting(true); setStage('idle'); setHeard(amountsOf(done.values));
          }}><Icon name="edit" /> {t('correct', lang)}</button></div>}
        {chosen && stage !== 'saved' && !showDone && (
          <button className="heard" aria-live="polite" onClick={() => { ctx.stopAuto(true); setKpField(firstEmpty()); setKpVal(''); }}><Icon name="edit" /> <span>{str('tapFix', lang)}</span></button>
        )}
        <div className="chips">
          {CHIPS.map((c) => {
            const v = vals[c.f];
            const over = c.f === 'principal' && v !== undefined && v > owed;
            const red = over || (v !== undefined && outOfRange(v, exp[c.ex]));
            const short = v !== undefined && v < exp[c.ex];
            const how = typed.has(c.f) ? 'tg-typed' : said.has(c.f) ? 'tg-heard' : 'tg-due';
            return (
              <button key={c.f} className={'chip' + (red ? ' red' : short ? ' short' : v !== undefined ? ' ok' : '') + (kpField === c.f ? ' sel' : '')}
                onClick={() => { ctx.stopAuto(true); setKpField(c.f); setKpVal(''); }}>
                <span className={'ci f-' + c.f}>{t(c.label, lang)}</span>
                <span className="cv">{v === undefined ? '-' : '₹' + inr(v)}</span>
                {v !== undefined && <span className="cs">{over ? str('overpaid', lang) : red ? str('checkIt', lang) : short ? str('lessThan', lang) : <Icon name="check" size={16} />}
                  {tracked && !showDone && <span className={'tag ' + how}>{how === 'tg-typed' ? <><Icon name="keyboard" size={14} /><span className="sr-only">{t('keypad', lang)}</span></> : str(how === 'tg-heard' ? 'tagHeard' : 'tagDue', lang)}</span>}</span>}
                {(v === undefined || v !== exp[c.ex]) && <span className="ce">{t('expected', lang)} ₹{inr(exp[c.ex])}</span>}
              </button>
            );
          })}
        </div>
        {stage === 'idle' && !showDone && !keypadMode && Object.keys(heard).length === 0 && <div className="muted">{t('dueHint', lang)}</div>}
        {!showDone && queue.length > 1 && (
          <label className="saidby">{ui('saidByLbl', lang)}
            <select value={saidBy} onChange={(e) => setSaidBy(e.target.value)}>
              <option value="">{ui('saidBySelf', lang)}</option>
              {queue.filter((x) => x.id !== m.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        )}
        {readBack && <div ref={readRef} className="readback" aria-live="polite">{readBack} <StopSpeak lang={lang} /></div>}
        {take && (
          <details className="heardbox">
            <summary>{ui('heardTitle', lang)}</summary>
            <p><b>{ui('heardWords', lang)}:</b> "{take.text}"</p>
            {take.others.length > 0 && <p><b>{ui('heardOther', lang)}:</b> {take.others.map((x) => `"${x}"`).join(', ')}</p>}
            {Object.keys(take.fields).length > 0 && <p><b>{ui('heardAmounts', lang)}:</b> {CHIPS.filter((c) => take.fields[c.pf] !== undefined).map((c) => t(c.label, lang) + ' ₹' + inr(take.fields[c.pf]!)).join(', ')}</p>}
            <p><b>{ui('heardRuleLbl', lang)}:</b> {ui(take.rule, lang)}</p>
          </details>
        )}
        {stage === 'confirm' && owed > 0 && (() => { const l = loanLeftTurn(before, full(heard));
          return <div ref={leftRef} className="loanleft" role="status">{str('loanLeft', lang, { from: inr(l.from), to: inr(l.to) })}</div>; })()}
        {/* the over-owed warning sits in the dock beside its fix button, so it is not repeated here */}
        {learnt && <div className="note learnt" role="status">{learnt}</div>}
        {notice && !over && <div ref={noticeRef} className="note warn" role="alert">{notice}</div>}
        {soft !== 'ok' && <div className="note" role="status">{str(soft === 'noisy' ? 'tooNoisy' : 'tooQuiet', lang)}</div>}
        {tie && (
          <div ref={choiceRef} className="choice" role="group" aria-label={notice}>{tie.options.map((o) => (
            <button key={o.f} className="pill" onClick={() => { const rest = [{ ...tie.rest[0], field: o.pf }, ...tie.rest.slice(1)];
              setTie(null); setNotice(''); applyAndRead(tie.h, {}, rest, tie.pre); }}>{t(CHIPS.find((c) => c.f === o.f)!.label, lang)} ₹{inr(Number(tie.h[o.f]))} → ₹{inr(tie.rest[0].to)}</button>
          ))}</div>
        )}
        {looseAsk && (
          <div ref={choiceRef} className="choice" role="group" aria-label={notice}>{(CHIPS.some((c) => looseAsk.fields[c.pf] === undefined) ? CHIPS.filter((c) => looseAsk.fields[c.pf] === undefined) : CHIPS)
            .map((c) => <button key={c.f} className="pill" onClick={() => pickLoose(c.pf)}>{t(c.label, lang)} ₹{inr(looseAsk.vals[0])}</button>)}</div>
        )}
        {pick.length > 0 && (
          <div ref={pickRef} role="group" aria-label={str('whichOne', lang)}>
            <div className="readback">{str('whichOne', lang)}</div>
            <div className="choice">{pick.map((x) => <button key={x} className="pill" onClick={() => onResult([x])}>{x}</button>)}</div>
          </div>
        )}
        {evAsk && (
          <div className="choice" role="group" aria-label={ev(evAsk.kind === 'late' ? 'lateAsk' : 'leftAsk', lang, { name: evAsk.name })}>
            <button className="pill on" onClick={() => { const x = evAsk; setEvAsk(null); void saveEvent(x); }}><Icon name="check" size={16} /> {t('yes', lang)}</button>
            <button className="pill" onClick={() => { setEvAsk(null); setReadBack(evAsk.prev); }}><Icon name="x" size={16} /> {t('no', lang)}</button>
          </div>
        )}
        {whoAsk && (
          <div role="group" aria-label={str('whichOne', lang)}>
            <div className="readback">{str('whichOne', lang)}</div>
            <div className="choice">{whoAsk.names.map((n) => <button key={n} className="pill" onClick={() => { const hit = queue.find((x) => x.name === n); setWhoAsk(null);
              if (!hit) { notHere(n, whoAsk.alts, whoAsk.said); return; }
              const w = rememberAlias(group.name, whoAsk.said, group.members, hit.id);
              learntNew.current = !!w; setLearnt(w ? str('nameLearnt', lang, { word: w, name: hit.name }) : '');
              if (hit === m) { nameOk.current = true; onResult(whoAsk.alts); } else { carry.current = { id: hit.id, alts: whoAsk.alts }; goTo(queue.indexOf(hit)); } }}>{n}</button>)}</div>
          </div>
        )}
        {paused && <div className="note paused" role="status"><Icon name="pause" size={16} /> {str('paused', lang)}</div>}
        {dev && (lat.listen !== undefined || lat.understand !== undefined || lat.speak !== undefined || ctx.listening) && (
          <div className="strip" data-testid="strip">
            {([['stepListen', lat.listen, ctx.listening], ['stepUnderstand', lat.understand, false], ['stepSpeak', lat.speak, false]] as [StrKey, number | undefined,
              boolean][]).map(([k, v, live], i) => (
              <span key={k} className={'st' + (v !== undefined ? ' lit' : live ? ' live' : '')}>
                <i>{i + 1}</i><em>{str(k, lang)}<b>{v === undefined ? '-' : fmtMs(v)}</b>
                  {k === 'stepUnderstand' && lat.engine && <small data-testid="engine" title={vs('engineBy', lang)}>{vs(ENGINE_KEY[lat.engine], lang)}</small>}</em>
              </span>
            ))}
          </div>
        )}
        {spokenFlags && <div className="flags"><Icon name="alert" size={16} /> {spokenFlags}</div>}
        {guesses.length > 0 && <div className="choice">{guesses.map((g) => <button key={g} className="pill" onClick={() => onResult([g])}>{g}</button>)}</div>}
        {(kpField || (keypadMode && stage === 'idle')) && !showDone && stage !== 'saved' && (
          <div className="kpwrap">
            <div className="lbl">{t((CHIPS.find((c) => c.f === (kpField ?? firstEmpty()))!.label), lang)}</div>
            <Keypad value={kpVal} empty={'₹' + inr(dueValues(exp)[kpField ?? firstEmpty()])} onChange={setKpVal} onOk={() => {
              const f = kpField ?? firstEmpty();
              // an empty OK keeps the amount due, the same as a field not said by voice
              const h = { ...heard, [f]: kpVal === '' ? dueValues(exp)[f] : Number(kpVal) };
              setHeard(h); setTyped(new Set([...typed, f])); setKpVal('');
              const nxt = CHIPS.find((c) => h[c.f] === undefined);
              setKpField(nxt ? nxt.f : null);
              if (!nxt) { sure.current = true; doReadBack(h); }
            }} />
          </div>
        )}
        <div className="row more">
          <button className="secondary" onClick={() => { const tx = say.balance(m.name, st.savingsTotal, st.loanOutstanding); setReadBack(tx); speak(aloud(tx)); }}><Icon name="help" /> {t('balance', lang)}</button>
          {!(stage === 'saved' || showDone) && pendingAfter() >= 0 && <button className="secondary" onClick={skip}><Icon name="skip" /> {str('skip', lang)}</button>}
        </div>
      </div>
      <aside className={'side' + (showAll ? ' open' : '')}>
        <div className="sidehead"><span>{str('allMembers', lang)}</span><span className="counts"><span className="c-p"><Icon name="check" size={14} /> {doneN}/{queue.length}</span></span></div>
        <div className="mlist">{queue.map((x) => (
          <button key={x.id} className={'mrow' + (x === m ? ' cur' : meeting!.turns[x.id] ? ' done' : '')} onClick={() => { goTo(queue.indexOf(x)); setShowAll(false); }}>
            <b>{mark(x)}</b><span>{x.name}</span>
            <small>{meeting!.turns[x.id] ? '₹' + inr(Number(meeting!.turns[x.id].values.savings) + Number(meeting!.turns[x.id].values.principal) + Number(meeting!.turns[x.id].values.interest)
              + Number(meeting!.turns[x.id].values.fine)) : stateText(x)}{meeting!.turns[x.id] && <i className={'tag src-' + sourceOf(meeting!.turns[x.id], group.sample)}>{ui(SOURCE_KEY[sourceOf(meeting!.turns[x.id], group.sample)], lang)}</i>}</small>
          </button>
        ))}</div>
        <div className="sidehead"><span>{str('soFar', lang)}</span></div>
        <div className="totals sm">
          <div className="trow"><span>{t('savings', lang)}</span><b>₹{inr(tot.savings)}</b></div>
          <div className="trow"><span>{t('principal', lang)}</span><b>₹{inr(tot.principal)}</b></div>
          <div className="trow"><span>{t('interest', lang)}</span><b>₹{inr(tot.interest)}</b></div>
          <div className="trow"><span>{t('fines', lang)}</span><b>₹{inr(tot.fines)}</b></div>
        </div>
      </aside>
      <Dock ctx={ctx} two phase={stage === 'confirm' ? 'confirm' : stage === 'saved' || showDone ? 'saved' : undefined} onTalk={() => { setPaused(false); setRetry(false); ctx.listen(onResult, fail); }} hint={steer && kpField ? <span className="dwarn" role="alert"><Icon name="keyboard" size={16} /> {str('useKeypad', lang)}</span> : retry && !notice ? <span className="dwarn" role="alert"><Icon name="alert" size={16} /> {str('tryAgain', lang)}</span>
        : stage === 'saved' || showDone ? quoted('next', lang) : stage === 'confirm' && !over ? quoted('yes', lang) : over && notice ? <span className="dwarn" role="alert"><Icon name="alert" size={16} /> {notice}</span> : turnHint(lang, exp)}
        examples={examples(lang, step, exp, queue.filter((x) => x !== m).map((x) => x.name))}
        more={stage === 'confirm' ? <button className="no tbtn" onClick={refuse} aria-label={t('no', lang)}><Icon name="x" size={16} /> {t('no', lang)}</button> : null}>
        {stage === 'confirm' && <>
          <button ref={yesRef} className="yes primary" onClick={() => save(heard)}><Icon name="check" /> <Bi text={str('saveYes', lang)} en={str('saveYes', 'en')} lang={lang} /></button>
        </>}
        {(stage === 'saved' || showDone) && <button className="primary" onClick={next}>{nextUp ? str('nextName', lang, { name: nextUp.name }) : str('toLoans', lang)} <Icon name="fwd" /></button>}
        {over && <button className="primary" onClick={fixOver}><Icon name="check" /> {str('useOwed', lang, { owed: inr(owed) })}</button>}
        {stage === 'idle' && !showDone && !over && <button className="primary" onClick={allDue}><Icon name="check" /> {str('allDue', lang)}</button>}
      </Dock>
    </section>
  );
}
