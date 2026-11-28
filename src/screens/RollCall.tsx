import { useEffect, useRef, useState } from 'react';
import { chooseAlternative, hasCmd } from '../parser';
import { t, say, quoted } from '../i18n';
import type { Ctx } from '../app/ctx';
import type { TakeLevel } from '../speech';
import type { Lang } from '../ledger';
import { Dock } from '../app/ui';
import { MAX_MISSES, oneShot } from '../app/auto';
import { namedRoll, parseBulkRoll, type Bulk, type Status } from '../rollcall';
import { examples } from '../app/samples';
import { str, strT } from './strings';
import StopSpeak from './StopSpeak';
import './loan.css';
import { AI_TEXT } from '../sarvam';

export default function RollCall({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang } = ctx;
  const idx = ctx.session?.step === 'rollcall' ? ctx.session.index : 0;
  const m = group.members[idx];
  // unrecognised answers for this name; hands-free stops at the second so a noisy room does not loop
  const misses = useRef(0);
  // one attendance entry per name, even with quick double taps
  const markOnce = useRef(oneShot()).current;
  // after the last name: members still unmarked are shown for a present / absent choice before turns begin
  const [review, setReview] = useState(false);
  // two guesses that disagree on present / absent: the secretary picks
  const [pick, setPick] = useState<string[]>([]);
  const unmarked = group.members.filter((x) => !meeting!.attendance[x.id]);
  // the review lists only the members who were unmarked when it opened; they stay listed after a choice
  const reviewIds = useRef<string[] | null>(null);
  if (review && !reviewIds.current) reviewIds.current = unmarked.map((x) => x.id);
  // after a bulk mark: every member with a present / absent toggle until the secretary goes on to turns;
  // coming back to a roll call where everyone is marked opens on this list too
  const [summary, setSummary] = useState(() => group.members.length > 0 && unmarked.length === 0);
  // a name in a bulk sentence that could not be settled, with the sentence and the picks so far
  // one: the name came in a single answer ("Mary absent"), not a whole-group sentence
  const [ask, setAsk] = useState<{ heard: string; close: string[]; text: string; chosen: Record<string, string>; one?: boolean } | null>(null);
  // what a spoken answer marked, shown and read out before the next name
  const [note, setNote] = useState('');
  const lead = useRef<Record<Lang, string> | null>(null);
  // the last spoken marking, so "kaadu" after its read-back takes it back: each member's mark before it,
  // and the name the roll call was on
  const last = useRef<{ prev: [string, Status | undefined][]; idx: number } | null>(null);
  const bulkRetry = useRef<{ key: string; prior: NonNullable<typeof last.current> } | null>(null);
  // a missed take that the recorder measured as soft or noisy
  const [soft, setSoft] = useState<TakeLevel>('ok');
  // marks the AI backup read from a sentence: read back first, marked only after a yes
  const aiPend = useRef<string | null>(null);
  const aiOk = useRef(false);
  // the AI sentence she just said yes to, so the marks it makes are saved as AI entries
  const aiSaid = useRef('');
  const onResRef = useRef<(a: string[]) => void>(() => {});
  const curId = useRef(m?.id);
  curId.current = m?.id;
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const write = async (fn: () => Promise<void>) => {
    if (writing.current) return;
    writing.current = true; setBusy(true); ctx.stopMic();
    try { await fn(); } finally { writing.current = false; setBusy(false); }
  };
  useEffect(() => { setPick([]); }, [idx]);
  useEffect(() => {
    markOnce.reset(); misses.current = 0;
    const pre = lead.current; lead.current = null;
    if (!m) return;
    const nm = say.rollName(m.name);
    ctx.speakT(pre ? { te: pre.te + '. ' + nm.te, hi: pre.hi + '. ' + nm.hi, en: pre.en + '. ' + nm.en } : nm);
  }, [idx]);
  const go = () => { ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: 0 }); ctx.go('turn'); };
  // also: members marked by the same answer, whose marks are not in this render's meeting yet
  const markCurrent = async (status: 'present' | 'absent' | null, keep: typeof last.current = null, also: string[] = [], preserveRetry = false): Promise<boolean> => {
    if (!markOnce.take()) return false;
    if (!preserveRetry) bulkRetry.current = null;
    last.current = keep;
    // members already marked by name ("Mary absent") are not called again
    let n = idx + 1;
    const done = (id: string) => !!meeting!.attendance[id] || also.includes(id);
    while (n < group.members.length && done(group.members[n].id)) n++;
    const left = group.members.filter((x) => !(x.id === m.id && status) && !done(x.id));
    const next = { meetingId: meeting!.id, step: n < group.members.length || left.length ? 'rollcall' as const : 'turns' as const, index: n < group.members.length ? n : left.length ? idx : 0 };
    if (status) {
      try { await ctx.append({ meetingId: meeting!.id, type: 'attendance', member: m.id, values: { status }, alternatives: aiSaid.current ? [aiSaid.current] : [], chosenText: '', mode: ctx.mode, corrects: null }, next); }
      catch { markOnce.reset(); lead.current = null; return false; } // the save-failed banner explains; the secretary can try again
    } else ctx.setSession(next);
    if (n >= group.members.length) {
      if (left.length) { ctx.stopAuto(); ctx.talkRef.current = null; setReview(true); ctx.speakT(strT('rollReview')); }
      else ctx.go('turn');
    }
    return true;
  };
  const mark = (...args: Parameters<typeof markCurrent>) => write(async () => { await markCurrent(...args); });
  const att = meeting!.attendance;
  const lineFor = (a: Record<string, Status>) => {
    const out = group.members.filter((x) => a[x.id] === 'absent').map((x) => x.name);
    const v = { p: group.members.filter((x) => a[x.id] === 'present').length, a: out.length, names: out.join(', ') };
    return out.length ? strT('rollLineNames', v) : strT('rollLine', v);
  };
  // marks everyone the sentence names; only members whose mark changes get a new entry
  const applyBulk = async (b: Bulk, text: string, chosen: Record<string, string>, how: 'voice' | 'keypad' = ctx.mode) => write(async () => {
    if (b.ask) { setAsk({ ...b.ask, text, chosen }); ctx.stopAuto(); ctx.speakT(strT('whichOne')); return; }
    setAsk(null); setPick([]);
    const marks: [string, Status][] = [...b.present.map((id): [string, Status] => [id, 'present']), ...b.absent.map((id): [string, Status] => [id, 'absent'])];
    const key = JSON.stringify([meeting!.id, marks]);
    const prior = bulkRetry.current?.key === key ? bulkRetry.current.prior : before(marks);
    last.current = prior;
    try {
      for (const [id, st] of marks) if (att[id] !== st) await setOne(id, st, how);
    } catch { bulkRetry.current = { key, prior }; return; } // Keep the original marks through a retry.
    bulkRetry.current = null;
    const next: Record<string, Status> = { ...att, ...Object.fromEntries(marks) };
    ctx.stopAuto();
    setSummary(true);
    ctx.speakT(lineFor(next));
  });
  const bulkOf = (alts: string[], named: boolean) => {
    const found = alts.map((a) => ({ a, b: parseBulkRoll(a, group.members, { named }) })).filter((x): x is { a: string; b: Bulk } => !!x.b);
    if (!found.length) return null;
    // guesses that disagree on who is present are never settled by the phone
    const same = (x: Bulk, y: Bulk) => JSON.stringify([x.present, x.absent, !!x.ask]) === JSON.stringify([y.present, y.absent, !!y.ask]);
    if (found.some((f) => !same(f.b, found[0].b))) return { clash: found.map((f) => f.a) };
    return { text: found[0].a, b: found[0].b };
  };
  const onBulk = (alts: string[], named: boolean) => {
    const r = bulkOf(alts, named);
    if (!r) return false;
    if ('clash' in r) { setPick([...new Set(r.clash)].slice(0, 3)); ctx.speakT(strT('whichOne')); return true; }
    applyBulk(r.b, r.text, {});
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
    const nameList = (st: Status) => group.members.filter((x) => marks.some(([id, s]) => id === x.id && s === st)).map((x) => x.name).join(', ');
    const line = (l: Lang) => [nameList('absent') && str('rollSaidAbsent', l, { names: nameList('absent') }), nameList('present') && str('rollSaidPresent', l, { names: nameList('present') })].filter(Boolean).join('. ');
    // a sentence that named most of the group: the names it missed are listed, to mark by voice or tap
    const left = group.members.filter((x) => !att[x.id] && !marks.some(([id]) => id === x.id)).map((x) => x.name);
    const full = (l: Lang) => [line(l), left.length && left.length < marks.length ? str('rollNotHeard', l, { names: left.join(', ') }) : ''].filter(Boolean).join('. ');
    const said: Record<Lang, string> = { te: full('te'), hi: full('hi'), en: full('en') };
    const cur = marks.find(([id]) => id === m.id);
    if (cur) {
      lead.current = said;
      if (await markCurrent(cur[1], keep, marks.map(([id]) => id), true)) { bulkRetry.current = null; setNote(said[lang]); }
      return;
    }
    bulkRetry.current = null;
    setNote(said[lang]);
    const nm = say.rollName(m.name);
    ctx.speakT({ te: said.te + '. ' + nm.te, hi: said.hi + '. ' + nm.hi, en: said.en + '. ' + nm.en });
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
    const nm = say.rollName(group.members[l.idx].name);
    ctx.speakT({ te: back.te + '. ' + nm.te, hi: back.hi + '. ' + nm.hi, en: back.en + '. ' + nm.en });
  });
  const tryAi = (alts: string[]) => {
    const id = m.id;
    return ctx.rescue(alts, { mode: 'rollcall', member: m.name }, (x) => { if (curId.current === id) onResRef.current(x); });
  };
  const onResult = (alts: string[]) => {
    if (writing.current) return;
    setNote(''); setSoft('ok');
    const ok = aiOk.current; aiOk.current = false;
    aiSaid.current = ok ? alts[0] : '';
    const aiMarks = ctx.fromAi(alts) && !ok ? namedRoll(alts[0], group.members) : null;
    if (aiMarks) {
      aiPend.current = alts[0];
      const list = (ids: string[]) => group.members.filter((x) => ids.includes(x.id)).map((x) => x.name).join(', ');
      const line = (l: Lang) => [aiMarks.absent.length ? str('rollSaidAbsent', l, { names: list(aiMarks.absent) }) : '', aiMarks.present.length ? str('rollSaidPresent', l, { names: list(aiMarks.present) }) : ''].filter(Boolean).join('. ');
      const q = (l: Lang) => AI_TEXT.rollCheck[l].replace('{line}', line(l));
      setNote(q(lang)); ctx.speakT({ te: q('te'), hi: q('hi'), en: q('en') });
      return;
    }
    if (aiPend.current) {
      const s = aiPend.current; aiPend.current = null;
      const c = chooseAlternative(alts, {}).parsed.cmds;
      if (c.includes('yes') && !c.includes('no')) { aiOk.current = true; onResult([s]); return; }
      if (c.includes('no')) { ctx.speakT(say.rollName(m.name)); return; }
    }
    if (summary || review) {
      if (onBulk(alts, true)) return;
      const best = chooseAlternative(alts, {});
      if (best.parsed.cmds.includes('no') && last.current) { undo(); return; }
      if (best.parsed.cmds.includes('next') || best.parsed.cmds.includes('yes')) {
        if (unmarked.length) ctx.speakT(strT('rollNeed', { n: unmarked.length })); else go();
        return;
      }
      if (tryAi(alts)) return;
      ctx.speakT(say.retry(ctx.take())); setSoft(ctx.take());
      return;
    }
    if (onBulk(alts, false)) return;
    const best = chooseAlternative(alts, {});
    if (best.ambiguous === 'attendance' && tryAi(alts)) return;
    if (best.ambiguous === 'attendance' || best.ambiguous === 'consent') { setPick(best.choices); ctx.speakT(strT('whichOne')); return; }
    const a = best.text;
    setPick([]);
    const named = namedRoll(a, group.members);
    if (named) { applyNamed(named, a, {}); return; }
    const one = () => ({ prev: [[m.id, att[m.id]]] as [string, Status | undefined][], idx });
    if (hasCmd(a, 'present')) mark('present', one());
    else if (hasCmd(a, 'absent')) { lead.current = strT('rollSaidAbsent', { names: m.name }); setNote(str('rollSaidAbsent', lang, { names: m.name })); mark('absent', one()); }
    else if (hasCmd(a, 'no') && last.current) undo();
    else if (hasCmd(a, 'repeat')) ctx.speakT(say.rollName(m.name));
    else if (hasCmd(a, 'next')) mark(null);
    else if (tryAi(alts)) return;
    else { setNote(str('notUnderstood', lang, { said: a })); ctx.speakT(say.retry(ctx.take())); setSoft(ctx.take()); if (++misses.current >= MAX_MISSES) ctx.stopAuto(); }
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
  const names = group.members.filter((x) => x.id !== m.id).map((x) => x.name);
  const chips = (
    <div className="namechips">{group.members.map((x) => {
      const a = att[x.id];
      return <button key={x.id} disabled={busy} className={'nchip ' + (a ?? 'un') + (!summary && !review && x.id === m.id ? ' cur' : '')} aria-pressed={a === 'present'}
        onClick={() => toggle(x.id)}><b>{a === 'present' ? '✓' : a === 'absent' ? '✕' : '?'}</b><span>{x.name}</span></button>;
    })}</div>
  );
  const counts = (
    <div className="counts">
      <span className="c-p">✓ {group.members.filter((x) => att[x.id] === 'present').length}</span>
      <span className="c-a">✕ {group.members.filter((x) => att[x.id] === 'absent').length}</span>
      <span className="c-u">? {unmarked.length}</span>
    </div>
  );
  const quietNote = soft !== 'ok' && <div className="note" role="status">🔉 {str(soft === 'noisy' ? 'tooNoisy' : 'tooQuiet', lang)}</div>;
  // a listen that heard nothing still says why when the room was loud; the miss count is unchanged
  const talk = () => { if (!writing.current) ctx.listen(onResult, () => setSoft(ctx.take())); };
  if (summary || review) {
    return (
      <section className="screen">
        <div className="readback" role="status">🔊 {unmarked.length ? str('rollReview', lang) : lineFor(att)[lang]} <StopSpeak lang={lang} /></div>
        {ask && <AskName a={ask} lang={lang} onPick={(n) => { const c = { ...ask.chosen, [ask.heard]: n }; const b = parseBulkRoll(ask.text, group.members, { named: true, chosen: c }); if (b) applyBulk(b, ask.text, c); }} />}
        {quietNote}
        <div className="sidehead"><span>{str('rollTap', lang)}</span>{counts}</div>
        {chips}
        <Dock ctx={ctx} onTalk={talk} hint={quoted('roll', lang)} examples={examples(lang, 'rollcall', undefined, names)}>
          <button className="primary" disabled={busy || unmarked.length > 0} onClick={go}>{unmarked.length ? '? ' + str('rollNeed', lang, { n: unmarked.length }) : '▶ ' + str('rollToTurns', lang)}</button>
        </Dock>
      </section>
    );
  }
  return (
    <section className="screen two">
      <div className="pane">
        <div className="who">
          <div className="whotop">{t('rollcall', lang)} · {idx + 1}/{group.members.length}</div>
          <div className="bigname">{m.name} {lang === 'te' ? 'గారు?' : lang === 'hi' ? 'जी?' : '?'}</div>
        </div>
        {pick.length > 0 && (
          <div role="group" aria-label={str('whichOne', lang)}>
            <div className="readback">❓ {str('whichOne', lang)}</div>
            <div className="choice">{pick.map((x) => <button key={x} className="pill" onClick={() => onResult([x])}>{x}</button>)}</div>
          </div>
        )}
        {ask && <AskName a={ask} lang={lang} onPick={(n) => {
          const c = { ...ask.chosen, [ask.heard]: n };
          if (ask.one) { const b = namedRoll(ask.text, group.members, c); if (b) applyNamed(b, ask.text, c); return; }
          const b = parseBulkRoll(ask.text, group.members, { chosen: c }); if (b) applyBulk(b, ask.text, c);
        }} />}
        {note && <div className="readback" role="status">🔊 {note}</div>}
        {quietNote}
        <div className="row answer">
          <button className="yes" disabled={busy} onClick={() => mark('present')}>✓ {t('present', lang)}</button>
          <button className="no" disabled={busy} onClick={() => mark('absent')}>✕ {t('absent', lang)}</button>
        </div>
        <div className="row">
          <button className="secondary" onClick={() => ctx.speakT(say.rollName(m.name))}>🔁 {t('repeat', lang)}</button>
          <button className="secondary" disabled={busy} onClick={() => mark(null)}>⏭ {t('next', lang)}</button>
        </div>
        <StopSpeak lang={lang} />
      </div>
      <aside className="side">
        <div className="sidehead"><span>👥 {t('members', lang)}</span>{counts}</div>
        {chips}
      </aside>
      <Dock ctx={ctx} two onTalk={talk} hint={quoted('roll', lang)} examples={examples(lang, 'rollcall', undefined, names)}>
        <button className="primary" disabled={busy} onClick={() => applyBulk({ present: group.members.map((x) => x.id), absent: [], ask: null }, '', {}, 'keypad')}>✓ {str('rollAll', lang)}</button>
      </Dock>
    </section>
  );
}

function AskName({ a, lang, onPick }: { a: { heard: string; close: string[] }; lang: Ctx['lang']; onPick(n: string): void }) {
  return (
    <div role="group" aria-label={str('whichOne', lang)}>
      <div className="readback">❓ {str('whichOne', lang)} "{a.heard}"</div>
      <div className="choice">{a.close.map((n) => <button key={n} className="pill" onClick={() => onPick(n)}>{n}</button>)}</div>
    </div>
  );
}
