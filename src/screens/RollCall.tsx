import { useEffect, useRef, useState } from 'react';
import { aloud } from '../app/prefs';
import { backAsk, chooseAlternative, hasCmd, matchName } from '../parser';
import { t, say, quoted } from '../i18n';
import type { Ctx } from '../app/ctx';
import { speechIn, warmVoice, type TakeLevel } from '../speech';
import { activeMembers, type Lang } from '../ledger';
import { LANGS, pickText, type Texts } from '../lang';
import { Dock, buzz, showAboveDock } from '../app/ui';
import { Icon } from '../app/icons';
import { oneShot } from '../app/auto';
import { namedRoll, parseBulkRoll, type Bulk, type Status } from '../rollcall';
import { examples } from '../app/samples';
import { str, strT } from './strings';
import StopSpeak from './StopSpeak';
import './loan.css';
import { AI_TEXT } from '../sarvam';
import { saysNo, dropsAsk, dropsPick, missCount, focusLost, plainCmd, shortSaid, leftLine, turnLead, withoutWait } from './turnLogic';

const joinT = (a: Texts, b: Texts): Record<Lang, string> => Object.fromEntries(LANGS.map((l) => [l, pickText(a, l) + ' ' + pickText(b, l)])) as Record<Lang, string>;
import { groupSay, overdueList } from '../groupAsk';
import { overdueAtStart, overdueSpoken } from '../features/summary';
import { ui } from '../app/uiStrings';
import { consentLine } from '../features/moreStrings';

// meetings whose overdue instalments were already said at the first name
const overdueSaid = new Set<string>();

// "nahi" alone takes back the last mark; "sau nahi do sau" is an amount said too early, not an undo
const plainNo = (b: ReturnType<typeof chooseAlternative>) =>
  saysNo(b.text) && !b.parsed.corrections.length && !Object.keys(b.parsed.fields).length && !b.parsed.loose.length;

export default function RollCall({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang } = ctx;
  // members who left the group are never called or marked; the place on the list skips them
  const active = activeMembers(group, ctx.members);
  let idx = ctx.session?.step === 'rollcall' ? ctx.session.index : 0;
  while (idx < group.members.length - 1 && ctx.members[group.members[idx].id]?.exited) idx++;
  const m = group.members[idx];
  // unrecognised answers for this name; hands-free stops at the second so a noisy room does not loop
  const misses = useRef(0);
  const noiseSaid = useRef(false);
  // one attendance entry per name, even with quick double taps
  const markOnce = useRef(oneShot()).current;
  // after the last name: members still unmarked are shown for a present / absent choice before turns begin
  const [review, setReview] = useState(false);
  // two guesses that disagree on present / absent: the secretary picks
  const [pick, setPick] = useState<string[]>([]);
  const unmarked = active.filter((x) => !meeting!.attendance[x.id] && !ctx.members[x.id]?.exited);
  // the review lists only the members who were unmarked when it opened; they stay listed after a choice
  const reviewIds = useRef<string[] | null>(null);
  if (review && !reviewIds.current) reviewIds.current = unmarked.map((x) => x.id);
  // after a bulk mark: every member with a present / absent toggle until the secretary goes on to turns;
  // coming back to a roll call where everyone is marked opens on this list too
  const [summary, setSummary] = useState(() => active.length > 0 && unmarked.length === 0);
  // a name in a bulk sentence that could not be settled, with the sentence and the picks so far
  // one: the name came in a single answer ("Mary absent"), not a whole-group sentence
  const [ask, setAsk] = useState<{ heard: string; close: string[]; text: string; chosen: Record<string, string>; one?: boolean } | null>(null);
  // what a spoken answer marked, shown and read out before the next name
  const [note, setNote] = useState('');
  const lead = useRef<Texts | null>(null);
  // the last spoken marking, so "kaadu" after its read-back takes it back: each member's mark before it,
  // and the name the roll call was on
  const last = useRef<{ prev: [string, Status | undefined][]; idx: number } | null>(null);
  const bulkRetry = useRef<{ key: string; prior: NonNullable<typeof last.current> } | null>(null);
  // a missed take that the recorder measured as soft or noisy
  const [soft, setSoft] = useState<TakeLevel>('ok');
  // the last answer was heard but not understood
  const [retry, setRetry] = useState(false);
  // misses in a row reached the limit: point to the Present / Absent buttons
  const [steer, setSteer] = useState(false);
  const nameRef = useRef<HTMLDivElement>(null);
  // the consent note is read once before the first name; on a small phone it is scrolled clear of the dock
  const consentRef = useRef<HTMLDivElement>(null);
  const showConsent = !Object.keys(meeting!.attendance).length && !!meeting!.consent;
  useEffect(() => {
    if (!showConsent) return;
    const id = setTimeout(() => showAboveDock(consentRef.current), 400);
    return () => clearTimeout(id);
  }, [showConsent]);
  // marks the AI backup read from a sentence: read back first, marked only after a yes
  const aiPend = useRef<string | null>(null);
  const aiOk = useRef(false);
  // the AI sentence she just said yes to, so the marks it makes are saved as AI entries
  const aiSaid = useRef('');
  const onResRef = useRef<(a: string[]) => void>(() => {});
  const curId = useRef(m?.id);
  curId.current = m?.id;
  useEffect(() => {
    setPick([]); setSteer(false); setRetry(false); setSoft('ok');
    // an AI check left open by a tapped answer belongs to the name before
    if (aiPend.current) { aiPend.current = null; setNote(''); }
    // a tapped answer button that went away leaves focus on the page: the screen reader starts again at the next name
    const t = setTimeout(() => { if (focusLost(document.activeElement, document.body)) nameRef.current?.focus({ preventScroll: true }); });
    return () => clearTimeout(t);
  }, [idx]);
  // the summary replaces the tapped "All present": focus the first name still to mark, or going on to turns
  const sumRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!summary && !review) return;
    const t = setTimeout(() => {
      const el = sumRef.current?.querySelector<HTMLElement>('.nchip.un') ?? sumRef.current?.querySelector<HTMLElement>('.dock .primary');
      if (focusLost(document.activeElement, document.body)) el?.focus({ preventScroll: true });
    });
    return () => clearTimeout(t);
  }, [summary, review]);
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const write = async (fn: () => Promise<void>) => {
    if (writing.current) return;
    writing.current = true; setBusy(true); ctx.stopMic();
    try { await fn(); } finally { writing.current = false; setBusy(false); }
  };
  useEffect(() => {
    markOnce.reset(); misses.current = 0;
    let pre = lead.current; lead.current = null;
    if (!m) return;
    // the roll call has just begun: instalments still overdue from earlier meetings are said once, before the first name
    if (!overdueSaid.has(meeting!.id) && !Object.keys(meeting!.attendance).length) {
      overdueSaid.add(meeting!.id);
      const od = overdueList(group, ctx.log);
      // with the money behind each name where those words exist; other languages keep the names and months
      if (od.length) pre = aloud({ ...groupSay.overdue(od), ...overdueSpoken(overdueAtStart(group, ctx.log)) });
      // the group's first meeting on this phone: the members hear once where their voices go
      if (meeting!.consent) { const od2 = pre; pre = Object.fromEntries(LANGS.map((l) => [l, consentLine(l) + (od2 ? ' ' + pickText(od2, l) : '')])) as Texts; }
    }
    // what came before and the name are two lines, so each member's name line is always the same words
    const nm = say.rollName(m.name);
    ctx.speakT(pre ? [pre, nm] : nm);
    // the next two names are fetched while this one is said, so each name starts without a wait
    void warmVoice(group.members.slice(idx + 1, idx + 3).filter((x) => !ctx.members[x.id]?.exited).map((x) => say.rollName(x.name)), lang);
  }, [idx]);
  // leaving the roll call closes the mic and stops its speech, so words said on the next screen mark no one
  useEffect(() => () => { ctx.stopMic(); window.speechSynthesis?.cancel(); }, []);
  const go = () => { ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: 0 }); ctx.go('turn'); };
  // also: members marked by the same answer, whose marks are not in this render's meeting yet
  const markCurrent = async (status: 'present' | 'absent' | null, keep: typeof last.current = null, also: string[] = [], preserveRetry = false): Promise<boolean> => {
    if (!markOnce.take()) return false;
    if (!preserveRetry) bulkRetry.current = null;
    last.current = keep;
    // members already marked by name ("Mary absent") are not called again
    let n = idx + 1;
    const done = (id: string) => !!meeting!.attendance[id] || also.includes(id) || !!ctx.members[id]?.exited;
    while (n < group.members.length && done(group.members[n].id)) n++;
    const left = active.filter((x) => !(x.id === m.id && status) && !done(x.id));
    const next = { meetingId: meeting!.id, step: n < group.members.length || left.length ? 'rollcall' as const : 'turns' as const, index: n < group.members.length ? n : left.length ? idx : 0 };
    if (status) {
      try { await ctx.append({ meetingId: meeting!.id, type: 'attendance', member: m.id, values: { status }, alternatives: aiSaid.current ? [aiSaid.current] : [], chosenText: '', mode: ctx.mode, corrects: null }, next); }
      catch { markOnce.reset(); lead.current = null; return false; } // the save-failed banner explains; the secretary can try again
    } else ctx.setSession(next);
    if (n >= group.members.length) {
      // the last name's mark is still said: before the review question, or before the first turn
      const ld = lead.current; lead.current = null;
      if (left.length) { ctx.stopAuto(); ctx.talkRef.current = null; setReview(true); ctx.speakT(ld ? joinT(ld, strT('rollReview')) : strT('rollReview')); }
      else { if (ld) { const t = turnLead.t ? joinT(ld, turnLead.t) : ld; turnLead.t = Object.fromEntries(LANGS.map((l) => [l, pickText(t, l)])) as Record<Lang, string>; } ctx.go('turn'); }
    }
    return true;
  };
  const mark = (...args: Parameters<typeof markCurrent>) => write(async () => { await markCurrent(...args); });
  // a tapped answer settles this name, so a question left from a miss on it goes too
  // every mark is said back before the next name ("Saraswati present"), whether it came by voice or tap
  const said = (st: Status) => { const k = st === 'present' ? 'rollSaidPresent' : 'rollSaidAbsent'; lead.current = strT(k, { names: m!.name }); setNote(str(k, lang, { names: m!.name })); };
  const tapMark = (st: Status) => { if (retry) setNote(''); said(st); mark(st); };
  const att = meeting!.attendance;
  const lineFor = (a: Record<string, Status>) => {
    const out = active.filter((x) => a[x.id] === 'absent').map((x) => x.name);
    const v = { p: active.filter((x) => a[x.id] === 'present').length, a: out.length, names: out.join(', ') };
    // nobody came: twelve names read out would say nothing more than the count
    if (!out.length) return strT('rollLineAll', v);
    return v.p ? strT(out.length === 1 ? 'rollLineOne' : 'rollLineNames', v) : strT('rollLine', v);
  };
  // marks everyone the sentence names; only members whose mark changes get a new entry
  // hold: "aagu" or "wait" was said with the marks, so the list stays up instead of going on to the turns
  const applyBulk = async (b: Bulk, text: string, chosen: Record<string, string>, how: 'voice' | 'keypad' = ctx.mode, hold = false) => write(async () => {
    if (b.ask) { setAsk({ ...b.ask, text, chosen }); ctx.stopAuto(); ctx.speakT(strT('whichOne')); return; }
    setAsk(null); setPick([]); setSteer(false); setRetry(false); misses.current = 0;
    const marks: [string, Status][] = [...b.present.map((id): [string, Status] => [id, 'present']), ...b.absent.map((id): [string, Status] => [id, 'absent'])];
    const key = JSON.stringify([meeting!.id, marks]);
    const prior = bulkRetry.current?.key === key ? bulkRetry.current.prior : before(marks);
    last.current = prior;
    try {
      for (const [id, st] of marks) if (att[id] !== st) await setOne(id, st, how);
    } catch { bulkRetry.current = { key, prior }; return; } // Keep the original marks through a retry.
    bulkRetry.current = null;
    const next: Record<string, Status> = { ...att, ...Object.fromEntries(marks) };
    // a plain "all present" by voice goes straight on to the first turn, with the count said before her name;
    // a sentence with absentees or names in it is read back on the list first and waits for a yes, so an
    // "except" the phone missed never takes the meeting on with no one marked absent
    const all = active.map((x) => x.name);
    const named = b.absent.length ? [] : [...new Set(text.split(/[\s,.!?।]+/).map((w) => (w ? matchName(w, all).best : null)).filter((x): x is string => !!x))];
    if (text && how === 'voice' && !hold && !summary && !review && !b.absent.length && !named.length && active.every((x) => next[x.id])) { turnLead.t = lineFor(next); go(); return; }
    setSummary(true);
    // the names heard with "all came" are said as present, so a missed "except" is plain to hear before the yes
    const heardAs = named.length ? strT('rollSaidPresent', { names: named.join(', ') }) : null;
    // everyone marked: hands-free stays on and a "yes" goes on to the turns
    if (active.every((x) => next[x.id])) ctx.speakT(joinT(heardAs ? joinT(heardAs, lineFor(next)) : lineFor(next), strT('rollGo')));
    else { ctx.stopAuto(); ctx.speakT(lineFor(next)); }
  });
  const bulkOf = (alts: string[], named: boolean) => {
    const found = alts.map((a) => ({ a, b: parseBulkRoll(a, active, { named }) })).filter((x): x is { a: string; b: Bulk } => !!x.b);
    if (!found.length) return null;
    // guesses that disagree on who is present are never settled by the phone
    const same = (x: Bulk, y: Bulk) => JSON.stringify([x.present, x.absent, !!x.ask]) === JSON.stringify([y.present, y.absent, !!y.ask]);
    if (found.some((f) => !same(f.b, found[0].b))) return { clash: found.map((f) => f.a) };
    return { text: found[0].a, b: found[0].b };
  };
  const onBulk = (alts: string[], named: boolean) => {
    const hold = alts.some((a) => withoutWait(a).wait);
    const r = bulkOf(alts.map((a) => withoutWait(a).text), named);
    if (!r) return false;
    if ('clash' in r) { setPick([...new Set(r.clash)].slice(0, 3)); ctx.speakT(strT('whichOne')); return true; }
    applyBulk(r.b, r.text, {}, ctx.mode, hold);
    return true;
  };
  // "Mary absent" while another name is on screen: the named members are marked; the roll call
  // moves on only when the name on screen is one of them
  const applyNamed = async (b: Bulk, text: string, chosen: Record<string, string>) => write(async () => {
    if (b.ask) { setAsk({ ...b.ask, text, chosen, one: true }); ctx.stopAuto(); ctx.speakT(strT('whichOne')); return; }
    setAsk(null); setPick([]);
    const marks: [string, Status][] = [...b.present.map((id): [string, Status] => [id, 'present']), ...b.absent.map((id): [string, Status] => [id, 'absent'])];
    const key = JSON.stringify(['named', meeting!.id, marks]);
    const keep = bulkRetry.current?.key === key ? bulkRetry.current.prior : before(marks);
    last.current = keep; bulkRetry.current = { key, prior: keep };
    try {
      for (const [id, st] of marks) if (id !== m.id && att[id] !== st) await setOne(id, st, ctx.mode);
    } catch { return; } // the save-failed banner explains; the secretary can try again
    const nameList = (st: Status) => active.filter((x) => marks.some(([id, s]) => id === x.id && s === st)).map((x) => x.name).join(', ');
    const line = (l: Lang) => [nameList('absent') && str('rollSaidAbsent', l, { names: nameList('absent') }), nameList('present') && str('rollSaidPresent', l, { names: nameList('present') })].filter(Boolean).join('. ');
    // a sentence that named most of the group: the names it missed are listed, to mark by voice or tap
    const left = active.filter((x) => !att[x.id] && !marks.some(([id]) => id === x.id)).map((x) => x.name);
    const full = (l: Lang) => [line(l), left.length && left.length < marks.length ? str('rollNotHeard', l, { names: left.join(', ') }) : ''].filter(Boolean).join('. ');
    const said = Object.fromEntries(LANGS.map((l) => [l, full(l)])) as Texts;
    const cur = marks.find(([id]) => id === m.id);
    if (cur) {
      lead.current = said;
      if (await markCurrent(cur[1], keep, marks.map(([id]) => id), true)) { bulkRetry.current = null; setNote(pickText(said, lang)); }
      return;
    }
    bulkRetry.current = null;
    setNote(pickText(said, lang));
    ctx.speakT([said, say.rollName(m.name)]);
  });
  // each member's mark before these marks; only members whose mark changes
  const before = (marks: [string, Status][]) => ({ prev: marks.filter(([id, st]) => att[id] !== st).map(([id]): [string, Status | undefined] => [id, att[id]]), idx });
  // "kaadu" after a read-back: every mark it made goes back to what it was, and the roll call asks again from that name
  const undo = async () => write(async () => {
    const l = last.current;
    if (!l) return;
    bulkRetry.current = null;
    try {
      for (const [id, st] of l.prev) if ((att[id] ?? 'unmarked') !== (st ?? 'unmarked')) await setOne(id, st ?? 'unmarked', ctx.mode);
    } catch { return; } // the save-failed banner explains; the secretary can try again
    last.current = null;
    setSummary(false); setReview(false); reviewIds.current = null; setAsk(null); setPick([]);
    setNote(str('rollUndone', lang));
    const back = strT('rollUndone');
    if (l.idx !== idx) { lead.current = back; ctx.setSession({ meetingId: meeting!.id, step: 'rollcall', index: l.idx }); return; }
    markOnce.reset(); misses.current = 0;
    ctx.speakT([back, say.rollName(group.members[l.idx].name)]);
  });
  const tryAi = (alts: string[]) => {
    const id = m.id;
    return ctx.rescue(alts, { mode: 'rollcall', member: m.name }, (x) => { if (curId.current === id) onResRef.current(x); });
  };
  // not understood: ask again, or after misses in a row point to the buttons
  // said: the words heard, said back with the question they answer, so a miss is never a bare "say again"
  const miss = (prior: number, said: string) => {
    const r = missCount(prior, false);
    const lv = ctx.take();
    misses.current = r.n; setRetry(true); setSoft(lv); buzz();
    const s = shortSaid(said);
    const ask = summary || review ? strT('missRollSum', { said: s }) : strT('missRoll', { said: s, name: m.name });
    setNote(ask[lang]);
    // the mic stops after the second miss, so only the words heard are said, with the tap line
    let line = r.steer ? joinT(strT('missHeard', { said: s }), strT('tapSay')) : ask;
    // the too-noisy note is said once in the roll call, not on every miss
    if (lv !== 'ok' && !noiseSaid.current) { noiseSaid.current = true; line = joinT(line, strT(lv === 'noisy' ? 'tooNoisy' : 'tooQuiet')); }
    if (r.steer) { ctx.stopAuto(); setSteer(true); }
    ctx.speakT(line);
  };
  const onResult = (alts: string[]) => {
    if (writing.current) return;
    // the phone heard its own question or read-back: nothing changes and the mic listens again
    const heard = chooseAlternative(alts, {});
    if (speechIn.echoOf(heard.text, plainCmd(heard.text, heard.parsed))) { setTimeout(() => ctx.talkRef.current?.(), 0); return; }
    setNote(''); setSoft('ok'); setRetry(false); setSteer(false);
    // "aagu" or "wait" alone: speech and mic stop, nothing is marked
    if (!withoutWait(heard.text).text) { window.speechSynthesis?.cancel(); ctx.stopMic(); ctx.stopAuto(); setNote(str('paused', lang)); return; }
    // anything understood starts the miss count again
    const prior = misses.current; misses.current = 0;
    const ok = aiOk.current; aiOk.current = false;
    aiSaid.current = ok ? alts[0] : '';
    const aiMarks = ctx.fromAi(alts) && !ok ? namedRoll(alts[0], active) : null;
    if (aiMarks) {
      aiPend.current = alts[0];
      const list = (ids: string[]) => active.filter((x) => ids.includes(x.id)).map((x) => x.name).join(', ');
      const line = (l: Lang) => [aiMarks.absent.length ? str('rollSaidAbsent', l, { names: list(aiMarks.absent) }) : '', aiMarks.present.length ? str('rollSaidPresent', l, { names: list(aiMarks.present) }) : ''].filter(Boolean).join('. ');
      const q = (l: Lang) => AI_TEXT.rollCheck[l].replace('{line}', line(l));
      setNote(q(lang)); ctx.speakT(Object.fromEntries(LANGS.map((l) => [l, q(l)])) as Texts);
      return;
    }
    if (aiPend.current) {
      const s = aiPend.current; aiPend.current = null;
      const c = chooseAlternative(alts, {}).parsed.cmds;
      if (c.includes('yes') && !c.includes('no')) { aiOk.current = true; onResult([s]); return; }
      if (c.includes('no')) { ctx.speakT(say.rollName(m.name)); return; }
    }
    // "kaadu" to "which one is right?" over two close names: the question goes, no mark is made or undone
    if (ask) {
      const b = chooseAlternative(alts, {});
      if (dropsAsk(b.text, b.parsed) && !namedRoll(b.text, active)) { setAsk(null); setNote(str('askWhoNo', lang)); ctx.speakT(strT('askWhoNo')); return; }
    }
    // "kaadu" to "which one is right?" over guesses that disagree: the question goes, no mark is made or undone
    if (pick.length) {
      const b = chooseAlternative(alts, {});
      if (dropsPick(b.text, b.parsed, pick) && !namedRoll(b.text, active)) {
        setPick([]); setNote(str('pickNo', lang));
        const q = strT('pickNo');
        ctx.speakT(summary || review ? q : [q, say.rollName(m.name)]); return;
      }
    }
    // "inka evaru migilaru": the names not marked yet, said and shown
    const lb = chooseAlternative(alts, {});
    if (hasCmd(lb.text, 'left') && !Object.keys(lb.parsed.fields).length && !lb.parsed.loose.length) { const tx = leftLine(unmarked.map((x) => x.name)); setNote(tx[lang]); ctx.speakT(tx); return; }
    if (summary || review) {
      const best = chooseAlternative(alts, {});
      // "theek hai", "sare": a yes that names no member goes on, before "hai" is read as a came word
      if (backAsk(best.text) && last.current) { undo(); return; }
      const marks = namedRoll(best.text, active);
      const goOn = (best.parsed.cmds.includes('next') || best.parsed.cmds.includes('yes')) && !saysNo(best.text);
      if (goOn && !marks?.present.length && !marks?.absent.length) {
        if (unmarked.length) ctx.speakT(strT('rollNeed', { n: unmarked.length })); else go();
        return;
      }
      if (onBulk(alts, true)) return;
      if (plainNo(best) && last.current) { undo(); return; }
      if (tryAi(alts)) return;
      miss(prior, best.text);
      return;
    }
    if (onBulk(alts, false)) return;
    const best = chooseAlternative(alts, {});
    if (best.ambiguous === 'attendance' && tryAi(alts)) return;
    if (best.ambiguous === 'attendance' || best.ambiguous === 'consent') { setPick(best.choices); ctx.speakT(strT('whichOne')); return; }
    const a = best.text;
    setPick([]);
    // "go back", "venakki": the last mark is taken back; with none, the name is asked again and the meeting is never left
    if (backAsk(a)) { if (last.current) undo(); else ctx.speakT(say.rollName(m.name)); return; }
    const named = namedRoll(a, active);
    if (named) { applyNamed(named, a, {}); return; }
    const one = () => ({ prev: [[m.id, att[m.id]]] as [string, Status | undefined][], idx });
    if (hasCmd(a, 'present')) { said('present'); mark('present', one()); }
    else if (hasCmd(a, 'absent')) { said('absent'); mark('absent', one()); }
    else if (plainNo(best) && last.current) undo();
    else if (hasCmd(a, 'repeat')) ctx.speakT(say.rollName(m.name));
    else if (hasCmd(a, 'next')) mark(null);
    // "avunu" to "Lakshmi garu?" means she is here
    else if (hasCmd(a, 'yes')) { said('present'); mark('present', one()); }
    else if (tryAi(alts)) return;
    else miss(prior, a);
  };
  onResRef.current = onResult;
  if (!m) return null;
  function setOne(id: string, status: Status | 'unmarked', how: 'voice' | 'keypad' = 'keypad') { return ctx.append({ meetingId: meeting!.id, type: 'attendance', member: id, values: { status }, alternatives: aiSaid.current ? [aiSaid.current] : [], chosenText: '', mode: how, corrects: null }); }
  // tap a name: unmarked becomes present, then present and absent swap; the current name also moves the roll call on
  const toggle = (id: string) => {
    if (writing.current) return;
    bulkRetry.current = null;
    const st: Status = att[id] === 'present' ? 'absent' : 'present';
    last.current = null; aiSaid.current = '';
    if (!summary && !review && id === m.id) mark(st); else write(async () => { await setOne(id, st); }).catch(() => {});
  };
  const names = active.filter((x) => x.id !== m.id).map((x) => x.name);
  const chips = (
    <div className="namechips">{active.map((x) => {
      const a = att[x.id];
      return <button key={x.id} disabled={busy} className={'nchip ' + (a ?? 'un') + (!summary && !review && x.id === m.id ? ' cur' : '')} aria-pressed={a === 'present'}
        onClick={() => toggle(x.id)}><b>{a === 'present' ? <Icon name="check" size={16} /> : a === 'absent' ? <Icon name="x" size={16} /> : '?'}</b><span>{x.name}</span></button>;
    })}</div>
  );
  const counts = (
    <div className="counts">
      <span className="c-p"><Icon name="check" size={14} /> {active.filter((x) => att[x.id] === 'present').length}</span>
      <span className="c-a"><Icon name="x" size={14} /> {active.filter((x) => att[x.id] === 'absent').length}</span>
      <span className="c-u">? {unmarked.length}</span>
    </div>
  );
  // guesses that disagree, on the name screen and on the summary
  const pickBox = pick.length > 0 && (
    <div role="group" aria-label={str('whichOne', lang)}>
      <div className="readback" aria-live="polite">{str('whichOne', lang)}</div>
      <div className="choice">{pick.map((x) => <button key={x} className="pill" onClick={() => onResult([x])}>{x}</button>)}</div>
    </div>
  );
  const quietNote = soft !== 'ok' && <div className="note" role="status">{str(soft === 'noisy' ? 'tooNoisy' : 'tooQuiet', lang)}</div>;
  // a listen that heard nothing still says why when the room was loud; the miss count is unchanged
  const talk = () => { if (writing.current) return; setRetry(false); ctx.listen(onResult, () => setSoft(ctx.take())); };
  const hint = steer ? <span className="dwarn" role="alert">{str('tapAnswer', lang)}</span> : retry && !note ? <span className="dwarn" role="alert"><Icon name="alert" size={16} /> {str('tryAgain', lang)}</span> : quoted('roll', lang);
  const overdue = overdueAtStart(group, ctx.log);
  if (summary || review) {
    return (
      <section className="screen" ref={sumRef}>
        <div className="readback" role="status">{unmarked.length ? str('rollReview', lang) : lineFor(att)[lang]} <StopSpeak lang={lang} /></div>
        {pickBox}
        {ask && <AskName a={ask} lang={lang} onPick={(n) => { const c = { ...ask.chosen, [ask.heard]: n }; const b = parseBulkRoll(ask.text, active, { named: true, chosen: c }); if (b) applyBulk(b, ask.text, c); }} />}
        {note && <div className="note" role="status">{note}</div>}
        {quietNote}
        <div className="sidehead"><span>{str('rollTap', lang)}</span>{counts}</div>
        {chips}
        <Dock ctx={ctx} onTalk={talk} hint={hint} examples={examples(lang, 'rollcall', undefined, names)}>
          <button className="primary" disabled={busy || unmarked.length > 0} onClick={go}>{unmarked.length ? '? ' + str('rollNeed', lang, { n: unmarked.length }) : <>{str('rollToTurns', lang)} <Icon name="fwd" /></>}</button>
        </Dock>
      </section>
    );
  }
  return (
    <section className="screen two">
      <div className="pane">
        {/* most months everyone comes: one tap, then only the absentees need a mark */}
        {Object.keys(att).length === 0 && <button className="primary" data-allpresent style={{ width: '100%', fontSize: '1.3em', padding: '0.8em' }} disabled={busy} onClick={() => applyBulk({ present: active.map((x) => x.id), absent: [], ask: null }, '', {}, 'keypad')}><Icon name="check" /> {str('rollAll', lang)} ({active.length})</button>}
        <div className="who">
          <div className="whotop">{t('rollcall', lang)} · {active.indexOf(m) + 1}/{active.length}</div>
          <div className="bigname" ref={nameRef} tabIndex={-1}>{m.name}{lang === 'te' ? ' గారు?' : lang === 'hi' ? ' जी?' : '?'}</div>
        </div>
        {showConsent && (
          <div ref={consentRef} className="note consent" role="note"><b>{ui('consentTitle', lang)}</b><div>{consentLine(lang)}</div>
            <details><summary>{ui('consentMore', lang)}</summary>{ui('consentSay', lang)}</details></div>
        )}
        {!Object.keys(meeting!.attendance).length && overdue.length > 0 && (
          <div className="note warn overdue" role="status"><b>{ui('overdueTitle', lang)}</b>
            <div>{pickText(overdueSpoken(overdue), lang)}</div></div>
        )}
        {pickBox}
        {ask && <AskName a={ask} lang={lang} onPick={(n) => {
          const c = { ...ask.chosen, [ask.heard]: n };
          if (ask.one) { const b = namedRoll(ask.text, active, c); if (b) applyNamed(b, ask.text, c); return; }
          const b = parseBulkRoll(ask.text, active, { chosen: c }); if (b) applyBulk(b, ask.text, c);
        }} />}
        {note && <div className="readback" role="status">{note}</div>}
        {quietNote}
        <div className="row answer">
          <button className="yes" disabled={busy} onClick={() => tapMark('present')}><Icon name="check" /> {t('present', lang)}</button>
          <button className="no" disabled={busy} onClick={() => tapMark('absent')}><Icon name="x" /> {t('absent', lang)}</button>
        </div>
        <div className="row">
          <button className="secondary" onClick={() => ctx.speakT(say.rollName(m.name))}><Icon name="repeat" /> {t('repeat', lang)}</button>
          <button className="secondary" disabled={busy} onClick={() => mark(null)}><Icon name="skip" /> {t('next', lang)}</button>
        </div>
        <StopSpeak lang={lang} />
      </div>
      <aside className="side">
        <div className="sidehead"><span>{t('members', lang)}</span>{counts}</div>
        {chips}
      </aside>
      <Dock ctx={ctx} two onTalk={talk} hint={hint} examples={examples(lang, 'rollcall', undefined, names)}>
        <button className="primary" disabled={busy} onClick={() => applyBulk({ present: active.map((x) => x.id), absent: [], ask: null }, '', {}, 'keypad')}><Icon name="check" /> {str('rollAll', lang)}</button>
      </Dock>
    </section>
  );
}

function AskName({ a, lang, onPick }: { a: { heard: string; close: string[] }; lang: Ctx['lang']; onPick(n: string): void }) {
  return (
    <div role="group" aria-label={str('whichOne', lang)}>
      <div className="readback" aria-live="polite">{str('whichOne', lang)} "{a.heard}"</div>
      <div className="choice">{a.close.map((n) => <button key={n} className="pill" onClick={() => onPick(n)}>{n}</button>)}</div>
    </div>
  );
}
