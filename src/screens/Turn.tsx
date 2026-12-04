import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { aloud } from '../app/prefs';
import { LANGS, pickText } from '../lang';
import { type TurnValues, type Flag, type Lang, appliedOf, expectedFor, sourceOf, SOURCE_KEY, flagsFor, withoutTodayLoans, outOfRange, dueValues, owedOf, loanLeftTurn } from '../ledger';
import { chooseAlternative, correctAtConfirm, hasCmd, isLoanRequest, matchName, type Field, type Parsed } from '../parser';
import { applyUtterance, amountsOf, overpayOf, namedIn, onlyDue, loneToDue, sameAsDue, suspectOf, bigOf, bigText, movesOn, toLast, saysUndo, saysNo, saysPrevious, saysSkip, saysRepeat, dropsAsk, dropsPick, amountChoice, choiceAnswer, choiceSay, soundAlike, heardRule, type HeardRule, noneOf, plainCmd, lastSaveKept, savedLineOf, saveAge, spansOf, missCount, missReply, leftLine, turnRisk, SURE_RISK, allAsDue, shortReadBack, focusLost, withAlias, loadAliases, rememberAlias, type Applied, type Fix, type LastSave, type AmountChoice } from './turnLogic';
import StopSpeak from './StopSpeak';
import { speechIn, type TakeLevel } from '../speech';
import { t, say, inr, quoted, turnHint, shortfalls, type LabelKey } from '../i18n';
import { params, useDev, type Ctx, type Texts } from '../app/ctx';
import { Dock, Keypad, Empty, buzz, showAboveDock } from '../app/ui';
import { str, strT, type StrKey } from './strings';
import { examples } from '../app/samples';
import { oneShot } from '../app/auto';
import { Icon } from '../app/icons';
import { correctionMiss, type AiContext } from '../sarvam';
import { groupAnswer, groupAsk } from '../groupAsk';
import { answerAsk, intentHint } from '../intent';
import { ui } from '../app/uiStrings';
import { needsReask } from '../features/reask';
import { fs } from '../features/strings';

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

export default function Turn({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang, members } = ctx;
  const queue = group.members.filter((m) => meeting!.attendance[m.id] === 'present');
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
  // "40 aa, 140 aa?" when the guesses differ in one amount only; the ref is read by the next answer
  const [amtQ, setAmtQ] = useState<AmountChoice | null>(null);
  const amtRef = useRef<AmountChoice | null>(null);
  const [tie, setTie] = useState<(Extract<Applied, { kind: 'tie' }> & { pre: (keyof TurnValues)[] }) | null>(null);
  const [notice, setNotice] = useState('');
  // amounts said without a field word ("dabbalo nuta yabhai"): asked one at a time, never filled from dues
  const [looseAsk, setLooseAsk] = useState<{ vals: number[]; fields: Partial<Record<Field, number>>; fixes: Fix[] } | null>(null);
  // an amount that looks like the amount due with a zero lost or added: asked before the usual read-back;
  // big: far above what is due, where a yes keeps the amount heard
  const [suspect, setSuspect] = useState<{ f: keyof TurnValues; pf: Field; to: number; big?: boolean } | null>(null);
  // the last answer was heard but not understood
  const [retry, setRetry] = useState(false);
  // big amounts said yes to on their own, by field: only these may be saved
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
  const [lat, setLat] = useState<{ listen?: number; understand?: number; speak?: number }>({});
  // one save per read-back, even when a stale mic result or a double tap arrives
  const saveOnce = useRef(oneShot()).current;
  // a sentence that names another member: it is applied once that member's turn is open
  const carry = useRef<{ id: string; alts: string[] } | null>(null);
  // two members sound like the name that was said: the secretary picks, the sentence then goes to that member
  // set when the secretary has picked the member, so the name is not matched again
  const nameOk = useRef(false);
  const onResultRef = useRef<(a: string[], ms?: number) => void>(() => {});
  // the member on screen now, so an AI answer that comes back late never goes to the next member
  const curId = useRef(m?.id);
  curId.current = m?.id;
  const [whoAsk, setWhoAsk] = useState<{ names: string[]; alts: string[]; said: string } | null>(null);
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
  const suspectRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (stage === 'confirm' || readBack) showAboveDock(leftRef.current ?? suspectRef.current ?? readRef.current); }, [stage, readBack]);

  // layout effect: reset before any new event can reach the previous member's handler
  useLayoutEffect(() => { setHeard({}); setTake(null); setSaidBy(''); setStage('idle'); setReadBack(null); misses.current = 0; setSteer(false); setSoft('ok'); setKpField(null); setKpVal(''); setTyped(new Set()); setGuesses([]); setCorrecting(false);
    setSpokenFlags(''); setChosen(''); setAlts([]); setShowAll(false); setSaid(new Set()); setTracked(false); setPaused(false); setLat({}); setPick([]); setAmtQ(null); amtRef.current = null; setTie(null); setNotice(''); setWhoAsk(null); setLooseAsk(null); setSuspect(null); setRetry(false); saveOnce.reset(); bigOk.current = {}; sure.current = false; lastSaid.current = null; noiseSaid.current = false; }, [m?.id]);
  useEffect(() => { if (m && !done) speak(say.rollName(m.name)); }, [m?.id]);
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
  const doReadBack = (h: Partial<TurnValues>, checked = false) => {
    const big = CHIPS.some((c) => outOfRange(full(h)[c.f], exp[c.ex]));
    // a sure answer that is exactly what is due gets the short line; anything else is read out field by field
    const tx = sure.current && !big && allAsDue(full(h), dueValues(exp)) ? shortReadBack(m.name, full(h)) : say.readBack(m.name, full(h), exp);
    setSuspect(null);
    // more principal than she owes is never read back for a yes: the amount is fixed first
    if (overpayOf(full(h).principal, owed) > 0) {
      const v = { owed: inr(owed) };
      const k = owed > 0 ? 'overpaidWarn' : 'noLoanWarn';
      setReadBack(null); setNotice(str(k, lang, v)); speak(strT(k, v)); setStage('idle');
      return;
    }
    // "Did you mean 500?" first; "avunu" or the chip takes it, "kaadu" keeps what was heard
    const s = checked ? undefined : CHIPS.map((c) => ({ c, to: suspectOf(c.pf, full(h)[c.f], exp) })).find((x) => x.to !== null);
    if (s) {
      const q = say.didYouMean(s.c.label, full(h)[s.c.f], s.to!);
      setSuspect({ f: s.c.f, pf: s.c.pf, to: s.to! }); setReadBack(q); speak(q); setStage('idle');
      return;
    }
    // far more than due: each such amount is asked on its own before any read-back; "avunu" keeps it, "kaadu" asks that field again
    const b = unsureBig(full(h));
    if (b) {
      const q = bigText('bigAsk', b.ex, full(h)[b.f], exp[b.ex]);
      setSuspect({ f: b.f, pf: b.pf, to: full(h)[b.f], big: true }); setReadBack(q); speak(q); setStage('idle');
      return;
    }
    const warn = (l: Lang) => (big ? ' ' + t('confirmBig', l) : '');
    const rb = { te: tx.te + warn('te'), hi: tx.hi + warn('hi'), en: tx.en + warn('en') };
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
  const onlySaid = suspect ? suspect.pf : stage === 'confirm' && said.size === 1 ? CHIPS.find((c) => said.has(c.f))?.pf : undefined;
  // the screen as the AI backup should see it: who is on screen, what is due and what was just read back
  const amts = (x: TurnValues) => ({ savings: x.savings, instalment: x.principal, interest: x.interest, fine: x.fine });
  const tryAi = (a: string[], listenMs?: number) => {
    const c: AiContext = { mode: 'turn', member: m.name, due: amts(dueValues(exp)), shown: stage === 'confirm' ? amts(full(heard)) : undefined, stage: stage === 'confirm' ? 'confirm' : null };
    const id = m.id;
    return ctx.rescue(a, c, (x) => { if (curId.current === id) onResultRef.current(x, listenMs); });
  };
  const onResult = (a: string[], listenMs?: number) => {
    const skipName = nameOk.current; nameOk.current = false;
    // a miss here counts on from the misses before it; anything understood starts the count again
    const prior = misses.current; misses.current = 0;
    const asked = kpField ? CHIPS.find((c) => c.f === kpField)!.pf : undefined;
    const t0 = performance.now();
    const best = chooseAlternative(a, {}, asked);
    sure.current = turnRisk(a, best.parsed) < SURE_RISK;
    const p0 = loneToDue(correctAtConfirm(best.parsed, onlySaid), asked ? undefined : suspect?.pf ?? onlyDue(exp!) ?? sameAsDue(exp!, best.parsed.loose));
    // "vayida ledu" or "emi kattaledu": those amounts are 0 and are read back like any other
    const none = best.ambiguous ? null : noneOf(best.text);
    const p = none ? { ...p0, fields: none, loose: [], corrections: [], cmds: [], doubt: [], words: [] } : p0;
    // the phone heard its own read-back: nothing changes and the mic listens again
    if (speechIn.echoOf(best.text, plainCmd(best.text, p))) { nameOk.current = skipName; misses.current = prior; setTimeout(() => ctx.talkRef.current?.(), 0); return; }
    setLat({ listen: listenMs, understand: performance.now() - t0 });
    setTake({ text: ctx.heardOf(best.text), others: a.filter((x) => x !== best.text).slice(0, 3), fields: p.fields, rule: heardRule(best.parsed, p, !!none) });
    if (learntNew.current) learntNew.current = false; else setLearnt('');
    // "evaru ivvaledu" and the like are answered for the whole group before any amount, "no" or name is read; nothing is saved
    const q = !p0.corrections.length && !Object.keys(p0.fields).length && !p0.loose.length ? groupAsk(best.text) : null;
    if (q) { setPaused(false); const tx = groupAnswer(q, group, ctx.log, meeting!.id); setReadBack(tx); speak(q === 'overdue' ? aloud(tx) : tx); return; }
    // "malli cheppu": the question or read-back on screen is said again and stays as it is
    if (saysRepeat(best.text, p) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) { setPaused(false); speak(lastSaid.current ?? say.rollName(m.name)); return; }
    // "inka evaru migilaru": the members with no saved turn yet, said and shown; nothing else changes
    if (hasCmd(best.text, 'left') && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) { const tx = leftLine(queue.filter((x) => !meeting!.turns[x.id]).map((x) => x.name)); setReadBack(tx); speak(tx); return; }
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
    // the answer to "40 aa, 140 aa?": the amount said, or a yes for the first, picks that guess
    const q2 = amtRef.current; amtRef.current = null; setAmtQ(null);
    const picked = q2 && choiceAnswer(q2, best.text);
    if (picked) { setPick([]); onResult([picked], listenMs); return; }
    if (dropsPick(best.text, p, pick)) {
      setPaused(false); setPick([]); setSoft('ok'); setRetry(false); setSteer(false);
      setNotice(str('pickNo', lang)); speak(strT('pickNo')); return;
    }
    setPaused(false); setPick([]); setTie(null); setNotice(''); setLooseAsk(null); setSoft('ok'); setRetry(false); setSteer(false);
    // "aagu": stop the read-back and the mic; nothing is saved and nothing changes
    if (p.cmds.includes('pause')) {
      window.speechSynthesis?.cancel(); speechIn.stop();
      setPaused(true); setLat({ listen: listenMs, understand: performance.now() - t0 });
      return;
    }
    setGuesses([]);
    // "naa balance entha" or "Lakshmi passbook": said for the member named, else the one on screen; nothing is drafted
    if (p.cmds.includes('balance') || (p.cmds.includes('passbook') && !Object.keys(p.fields).length && !p.loose.length)) {
      const nm = p.words.length ? matchName(p.words.join(' '), group.members.map((x) => x.name)).best : null;
      const bm = group.members.find((x) => x.name === nm) ?? m, bs = members[bm.id];
      const tx = say.balance(bm.name, bs.savingsTotal, bs.loanOutstanding); setReadBack(tx); speak(aloud(tx)); return;
    }
    // guesses that disagree on money or yes/no are never settled by the phone: the secretary picks
    const c2 = best.ambiguous === 'amount' ? amountChoice(best.choices, asked) : null;
    if (c2) { amtRef.current = c2; setAmtQ(c2); setPick(best.choices); speak(choiceSay(c2)); return; }
    // one guess, but a number word that is often heard for another ("fifty" or "fifteen"), not the amount due: asked once
    const c3 = !best.ambiguous && exp ? soundAlike(best.text, asked, (f) => (f === 'loan' ? undefined : exp[f])) : null;
    if (c3) { amtRef.current = c3; setAmtQ(c3); setPick(c3.texts); speak(choiceSay(c3)); return; }
    if (best.ambiguous === 'amount' && tryAi(a, listenMs)) return;
    if (best.ambiguous === 'amount' || best.ambiguous === 'consent') { setPick(best.choices); speak(strT('whichOne')); return; }
    // a sign, a unit or a money word without an amount: ask again, fill nothing from dues
    if (best.ambiguous || p.doubt.length) {
      if (tryAi(a, listenMs)) return;
      const again = needsReask({ ambiguous: true, asked: reasked.current }); reasked.current++;
      missed(best.text, p, a, prior, again); return;
    }
    // "naaku padi vela appu kavali": a loan for the member on screen; her turn waits until it is decided
    if (isLoanRequest(best.text)) { ctx.openLoan(best.text, m.id); return; }
    // "tarvata chuddam" or "skip": the same as the Skip button; on a saved turn the meeting just moves on
    if (saysSkip(best.text) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) {
      if (done) { next(); return; }
      if (pendingAfter() < 0) { const v = { name: m.name }; setNotice(str('skipNone', lang, v)); speak(strT('skipNone', v)); return; }
      skip(); return;
    }
    // "Padma savings 100, instalment 500": the member named first takes the sentence; two close names are never guessed
    const said = p.words.join(' ');
    if (said && !skipName && (Object.keys(p.fields).length || p.loose.length || p.corrections.length || !p.cmds.length)) {
      const away = group.members.filter((x) => meeting!.attendance[x.id] === 'absent').map((x) => x.name);
      // a word the secretary has matched to a member before on this phone finds her straight away
      const r = namedIn(withAlias(said, group.members, loadAliases(group.name)), queue.map((x) => x.name), away);
      if (r?.kind === 'ask') { setWhoAsk({ names: r.names, alts: a, said }); speak(strT('whichOne')); return; }
      // a member marked absent is never given the amounts, and they do not go to the member on screen either
      if (r?.kind === 'absent') { const v = { name: r.name }; setNotice(str('absentToday', lang, v)); speak(strT('absentToday', v)); return; }
      const hit = r ? queue.find((x) => x.name === r.name) : undefined;
      if (hit && hit !== m) { carry.current = { id: hit.id, alts: a }; goTo(queue.indexOf(hit)); return; }
    }
    // "kaadu" or "debbai kaadu enabhai" right after the move: it is about the member saved just before
    const ls = lastSaved.current;
    const prev = ls ? queue.find((x) => x.id === ls.id) : undefined;
    if (ls && prev && prev !== m && meeting!.turns[prev.id] && !skipName
      && toLast(best.text, p, { age: ageOf(ls), saved: ls.saved, empty: stage === 'idle' && !showDone && !correcting && !suspect && Object.keys(heard).length === 0 })) {
      lastSaved.current = null; keepLast(null);
      carry.current = { id: prev.id, alts: a }; goTo(queue.indexOf(prev)); return;
    }
    // a correction word alone on a saved turn opens it for correcting
    if (showDone && (saysUndo(best.text) || saysPrevious(best.text)) && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) { openFix(); return; }
    if (suspect && !p.corrections.length && !Object.keys(p.fields).length && !p.loose.length) {
      if (p.cmds.includes('yes')) { if (suspect.big) keepBig(); else takeSuspect(); return; }
      if (saysNo(best.text)) { if (suspect.big) dropBig(); else keepHeard(); return; }
    }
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
    if (stage === 'confirm' && saysNo(best.text)) { refuse(); return; }
    if (tryAi(a, listenMs)) return;
    if (tryIntent(best.text, a, prior)) return;
    missed(best.text, p, a, prior);
  };
  // nothing above read the words: the server names one action and this screen's own steps carry it out
  const tryIntent = (text: string, a: string[], prior: number) => {
    const id = m.id;
    // a read-back, a big-amount check or the more-than-owed fix waits for the secretary's own yes
    const waits = stage === 'confirm' || !!suspect || over;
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
    setReadBack(null); setSuspect(null);
    lastSaved.current = { meetingId: meeting!.id, id: m.id, entry: e.id, at: Date.now(), page: performance.timeOrigin, t: performance.now(), saved: [v.savings, v.principal, v.interest, v.fine],
      line: { text: m.name + ' ₹' + inr(v.savings + v.principal + v.interest + v.fine), flags: ft } };
    keepLast(lastSaved.current);
    setSavedNote(savedLineOf(lastSaved.current, lang));
    buzz();
    if (j < 0) ctx.go('loan');
  };

  // the next member after this one (wrapping round) who has no saved turn yet
  const qi = queue.indexOf(m);
  const pendingAfter = () => { for (let k = 1; k < queue.length; k++) { const j = (qi + k) % queue.length; if (!meeting!.turns[queue[j].id]) return j; } return -1; };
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
  const heardPieces = () => {
    // the app's own sentence ("all as due" or the AI's) is not what was said: show the words heard, unmarked
    const real = ctx.heardOf(chosen);
    if (real !== chosen) return [real];
    const f: Partial<Record<Field, number>> = {};
    CHIPS.forEach((c) => { if (said.has(c.f) && !typed.has(c.f) && heard[c.f] !== undefined) f[c.pf] = heard[c.f]; });
    const out: ReactNode[] = [];
    let at = 0;
    for (const sp of spansOf(chosen, f)) {
      const c = CHIPS.find((x) => x.pf === sp.field)!;
      out.push(chosen.slice(at, sp.from), <mark key={sp.from} className={'src f-' + c.f} aria-label={t(c.label, lang)}>{chosen.slice(sp.from, sp.to)}</mark>);
      at = sp.to;
    }
    out.push(chosen.slice(at));
    return out;
  };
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
    setKpField(null); setKpVal(''); setHeard(h); doReadBack(h, true);
  };
  // a no at the read-back: everything heard is cleared and the next step is said and shown
  const refuse = () => {
    const v = { name: m.name };
    bigOk.current = {};
    setHeard({}); setSaid(new Set()); setTyped(new Set()); setTracked(false); setStage('idle'); setReadBack(null); setSuspect(null); setChosen(''); setAlts([]); setKpField(null); setKpVal(''); setSoft('ok'); setPick([]); setTie(null); setLooseAsk(null); setNotice(str('sayAgainNo', lang, v)); speak(strT('sayAgainNo', v));
  };
  const takeSuspect = () => { const h = { ...heard, [suspect!.f]: suspect!.to }; setHeard(h); doReadBack(h); };
  const keepHeard = () => doReadBack(heard, true);
  const keepBig = () => { bigOk.current = { ...bigOk.current, [suspect!.f]: suspect!.to }; doReadBack(heard, true); };
  // a no to the big amount: that field is cleared and asked again, by voice or on the keypad
  const dropBig = () => {
    const c = CHIPS.find((x) => x.f === suspect!.f)!;
    const h = { ...heard }; delete h[c.f];
    const sd = new Set(said); sd.delete(c.f);
    const q = bigText('bigNo', c.ex);
    setHeard(h); setSaid(sd); setSuspect(null); setReadBack(null); setKpField(c.f); setKpVal(''); setNotice(q[lang]); speak(q);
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
          <button className="heard" aria-live="polite" onClick={() => { ctx.stopAuto(true); setKpField(firstEmpty()); setKpVal(''); }}><Icon name="mic" /> {str('heard', lang)}: “{heardPieces()}” <span>{str('tapFix', lang)}</span></button>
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
        {readBack && <div ref={readRef} className="readback" aria-live="polite">{suspect && !readBack.includes(m.name) && <b>{m.name}: </b>}{readBack} <StopSpeak lang={lang} /></div>}
        {take && (
          <details className="heardbox">
            <summary>{ui('heardTitle', lang)}</summary>
            <p><b>{ui('heardWords', lang)}:</b> "{take.text}"</p>
            {take.others.length > 0 && <p><b>{ui('heardOther', lang)}:</b> {take.others.map((x) => `"${x}"`).join(', ')}</p>}
            {Object.keys(take.fields).length > 0 && <p><b>{ui('heardAmounts', lang)}:</b> {CHIPS.filter((c) => take.fields[c.pf] !== undefined).map((c) => t(c.label, lang) + ' ₹' + inr(take.fields[c.pf]!)).join(', ')}</p>}
            <p><b>{ui('heardRuleLbl', lang)}:</b> {ui(take.rule, lang)}</p>
          </details>
        )}
        {suspect && (
          <div ref={suspectRef} className="choice" role="group" aria-label={readBack}>
            {suspect.big ? <>
              <button className="pill" onClick={() => { ctx.stopAuto(true); keepBig(); }}><Icon name="check" /> ₹{inr(suspect.to)}</button>
              <button className="pill" onClick={() => { ctx.stopAuto(true); dropBig(); }}><Icon name="x" size={16} /> {t('no', lang)}</button>
            </> : <>
              <button className="pill" onClick={() => { ctx.stopAuto(true); takeSuspect(); }}><Icon name="check" /> ₹{inr(suspect.to)}</button>
              <button className="pill" onClick={() => { ctx.stopAuto(true); keepHeard(); }}>₹{inr(full(heard)[suspect.f])}</button>
            </>}
          </div>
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
            <div className="readback">{amtQ ? choiceSay(amtQ)[lang] : str('whichOne', lang)}</div>
            <div className="choice">{pick.map((x, i) => <button key={x} className="pill" onClick={() => onResult([x])}>{amtQ && i < 2
              ? (amtQ.field ? t(amtQ.field as LabelKey, lang) + ' ' : '') + '₹' + inr(i ? amtQ.b : amtQ.a) : x}</button>)}</div>
          </div>
        )}
        {whoAsk && (
          <div role="group" aria-label={str('whichOne', lang)}>
            <div className="readback">{str('whichOne', lang)}</div>
            <div className="choice">{whoAsk.names.map((n) => <button key={n} className="pill" onClick={() => { const hit = queue.find((x) => x.name === n); setWhoAsk(null);
              if (!hit) { const v = { name: n }; setNotice(str('absentToday', lang, v)); speak(strT('absentToday', v)); return; }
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
                <i>{i + 1}</i><em>{str(k, lang)}<b>{v === undefined ? '-' : fmtMs(v)}</b></em>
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
        : stage === 'saved' || showDone ? quoted('next', lang) : over && notice ? <span className="dwarn" role="alert"><Icon name="alert" size={16} /> {notice}</span> : turnHint(lang, exp)}
        examples={examples(lang, step, exp, queue.filter((x) => x !== m).map((x) => x.name))}>
        {stage === 'confirm' && <>
          <button className="no" onClick={refuse} aria-label={t('no', lang)}><Icon name="x" size={24} /></button>
          <button ref={yesRef} className="yes primary" onClick={() => save(heard)}><Icon name="check" /> {str('saveYes', lang)}</button>
        </>}
        {(stage === 'saved' || showDone) && <button className="primary" onClick={next}>{nextUp ? str('nextName', lang, { name: nextUp.name }) : str('toLoans', lang)} <Icon name="fwd" /></button>}
        {over && <button className="primary" onClick={fixOver}><Icon name="check" /> {str('useOwed', lang, { owed: inr(owed) })}</button>}
        {stage === 'idle' && !showDone && !over && !suspect && <button className="primary" onClick={allDue}><Icon name="check" /> {str('allDue', lang)}</button>}
      </Dock>
    </section>
  );
}
