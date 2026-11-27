import { useEffect, useRef, useState } from 'react';
import { chooseAlternative, hasCmd } from '../parser';
import { t, say, quoted } from '../i18n';
import type { Ctx } from '../app/ctx';
import { Dock } from '../app/ui';
import { MAX_MISSES, oneShot } from '../app/auto';
import { parseBulkRoll, type Bulk, type Status } from '../rollcall';
import { examples } from '../app/samples';
import { str, strT } from './strings';
import StopSpeak from './StopSpeak';
import './loan.css';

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
  // after a bulk mark: every member with a present / absent toggle until the secretary goes on to turns
  const [summary, setSummary] = useState(false);
  // a name in a bulk sentence that could not be settled, with the sentence and the picks so far
  const [ask, setAsk] = useState<{ heard: string; close: string[]; text: string; chosen: Record<string, string> } | null>(null);
  useEffect(() => { setPick([]); }, [idx]);
  useEffect(() => { markOnce.reset(); misses.current = 0; if (m) ctx.speakT(say.rollName(m.name)); }, [idx]);
  const go = () => { ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: 0 }); ctx.go('turn'); };
  const mark = async (status: 'present' | 'absent' | null) => {
    if (!markOnce.take()) return;
    if (status) {
      try { await ctx.append({ meetingId: meeting!.id, type: 'attendance', member: m.id, values: { status }, alternatives: [], chosenText: '', mode: ctx.mode, corrects: null }); }
      catch { markOnce.reset(); return; } // the save-failed banner explains; the secretary can try again
    }
    const n = idx + 1;
    if (n >= group.members.length) {
      const left = group.members.filter((x) => !(x.id === m.id && status) && !meeting!.attendance[x.id]);
      if (left.length) { ctx.stopAuto(); ctx.talkRef.current = null; setReview(true); ctx.speakT(strT('rollReview')); }
      else go();
    }
    else ctx.setSession({ meetingId: meeting!.id, step: 'rollcall', index: n });
  };
  const att = meeting!.attendance;
  const lineFor = (a: Record<string, Status>) => {
    const out = group.members.filter((x) => a[x.id] === 'absent').map((x) => x.name);
    const v = { p: group.members.filter((x) => a[x.id] === 'present').length, a: out.length, names: out.join(', ') };
    return out.length ? strT('rollLineNames', v) : strT('rollLine', v);
  };
  // marks everyone the sentence names; only members whose mark changes get a new entry
  const applyBulk = async (b: Bulk, text: string, chosen: Record<string, string>, how: 'voice' | 'keypad' = ctx.mode) => {
    if (b.ask) { setAsk({ ...b.ask, text, chosen }); ctx.stopAuto(); ctx.speakT(strT('whichOne')); return; }
    setAsk(null); setPick([]);
    const marks: [string, Status][] = [...b.present.map((id): [string, Status] => [id, 'present']), ...b.absent.map((id): [string, Status] => [id, 'absent'])];
    try {
      for (const [id, st] of marks) if (att[id] !== st) await setOne(id, st, how);
    } catch { return; } // the save-failed banner explains; the secretary can try again
    const next: Record<string, Status> = { ...att, ...Object.fromEntries(marks) };
    ctx.stopAuto();
    setSummary(true);
    ctx.speakT(lineFor(next));
  };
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
  const onResult = (alts: string[]) => {
    if (summary || review) {
      if (onBulk(alts, true)) return;
      const best = chooseAlternative(alts, {});
      if (best.parsed.cmds.includes('next') || best.parsed.cmds.includes('yes')) {
        if (unmarked.length) ctx.speakT(strT('rollNeed', { n: unmarked.length })); else go();
        return;
      }
      ctx.speakT(say.again());
      return;
    }
    if (onBulk(alts, false)) return;
    const best = chooseAlternative(alts, {});
    if (best.ambiguous === 'attendance' || best.ambiguous === 'consent') { setPick(best.choices); ctx.speakT(strT('whichOne')); return; }
    const a = best.text;
    setPick([]);
    if (hasCmd(a, 'present')) mark('present');
    else if (hasCmd(a, 'absent')) mark('absent');
    else if (hasCmd(a, 'repeat')) ctx.speakT(say.rollName(m.name));
    else if (hasCmd(a, 'next')) mark(null);
    else { ctx.speakT(say.again()); if (++misses.current >= MAX_MISSES) ctx.stopAuto(); }
  };
  if (!m) return null;
  function setOne(id: string, status: Status, how: 'voice' | 'keypad' = 'keypad') { return ctx.append({ meetingId: meeting!.id, type: 'attendance', member: id, values: { status }, alternatives: [], chosenText: '', mode: how, corrects: null }); }
  // tap a name: unmarked becomes present, then present and absent swap; the current name also moves the roll call on
  const toggle = (id: string) => {
    const st: Status = att[id] === 'present' ? 'absent' : 'present';
    if (!summary && !review && id === m.id) mark(st); else setOne(id, st).catch(() => {});
  };
  const names = group.members.filter((x) => x.id !== m.id).map((x) => x.name);
  const chips = (
    <div className="namechips">{group.members.map((x) => {
      const a = att[x.id];
      return <button key={x.id} className={'nchip ' + (a ?? 'un') + (!summary && !review && x.id === m.id ? ' cur' : '')} aria-pressed={a === 'present'}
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
  if (summary || review) {
    return (
      <section className="screen">
        <div className="readback" role="status">🔊 {unmarked.length ? str('rollReview', lang) : lineFor(att)[lang]} <StopSpeak lang={lang} /></div>
        {ask && <AskName a={ask} lang={lang} onPick={(n) => { const c = { ...ask.chosen, [ask.heard]: n }; const b = parseBulkRoll(ask.text, group.members, { named: true, chosen: c }); if (b) applyBulk(b, ask.text, c); }} />}
        <div className="sidehead"><span>{str('rollTap', lang)}</span>{counts}</div>
        {chips}
        <Dock ctx={ctx} onTalk={() => ctx.listen(onResult)} hint={quoted('roll', lang)} examples={examples(lang, 'rollcall', undefined, names)}>
          <button className="primary" disabled={unmarked.length > 0} onClick={go}>{unmarked.length ? '? ' + str('rollNeed', lang, { n: unmarked.length }) : '▶ ' + str('rollToTurns', lang)}</button>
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
        {ask && <AskName a={ask} lang={lang} onPick={(n) => { const c = { ...ask.chosen, [ask.heard]: n }; const b = parseBulkRoll(ask.text, group.members, { chosen: c }); if (b) applyBulk(b, ask.text, c); }} />}
        <div className="row answer">
          <button className="yes" onClick={() => mark('present')}>✓ {t('present', lang)}</button>
          <button className="no" onClick={() => mark('absent')}>✕ {t('absent', lang)}</button>
        </div>
        <div className="row">
          <button className="secondary" onClick={() => ctx.speakT(say.rollName(m.name))}>🔁 {t('repeat', lang)}</button>
          <button className="secondary" onClick={() => mark(null)}>⏭ {t('next', lang)}</button>
        </div>
        <StopSpeak lang={lang} />
      </div>
      <aside className="side">
        <div className="sidehead"><span>👥 {t('members', lang)}</span>{counts}</div>
        {chips}
      </aside>
      <Dock ctx={ctx} two onTalk={() => ctx.listen(onResult)} hint={quoted('roll', lang)} examples={examples(lang, 'rollcall', undefined, names)}>
        <button className="primary" onClick={() => applyBulk({ present: group.members.map((x) => x.id), absent: [], ask: null }, '', {}, 'keypad')}>✓ {str('rollAll', lang)}</button>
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
