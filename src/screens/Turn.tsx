import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type TurnValues, type Flag, type Lang, appliedOf, expectedFor, flagsFor, outOfRange, dueValues, owedOf } from '../ledger';
import { chooseAlternative, type Field } from '../parser';
import { applyUtterance, amountsOf, overpayOf, type Applied, type Fix } from './turnLogic';
import StopSpeak from './StopSpeak';
import { speechIn } from '../speech';
import { t, say, inr, quoted, shortfalls, type LabelKey } from '../i18n';
import { params, type Ctx } from '../app/ctx';
import { TalkButton, Keypad, Empty, buzz } from '../app/ui';
import { str, strT, type StrKey } from './strings';
import { samplePhrase } from '../app/samples';
import { oneShot, MAX_MISSES } from '../app/auto';

const fmtMs = (v: number) => (v < 1 ? '<1 ms' : Math.round(v) + ' ms');

const CHIPS: { f: keyof TurnValues; pf: Field; label: LabelKey; icon: string; ex: 'savings' | 'instalment' | 'interest' | 'fine' }[] = [
  { f: 'savings', pf: 'savings', label: 'savings', icon: '💰', ex: 'savings' },
  { f: 'principal', pf: 'instalment', label: 'instalment', icon: '📅', ex: 'instalment' },
  { f: 'interest', pf: 'interest', label: 'interest', icon: '%', ex: 'interest' },
  { f: 'fine', pf: 'fine', label: 'fine', icon: '⚠', ex: 'fine' },
];

export default function Turn({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang, members } = ctx;
  const queue = group.members.filter((m) => meeting!.attendance[m.id] === 'present');
  const forced = params.get('member');
  const idx = ctx.session?.step === 'turns' ? ctx.session.index : 0;
  const m = (forced && queue.find((x) => x.name.toLowerCase() === forced.toLowerCase())) || queue[idx];
  const st = members[m?.id];
  const done = m ? meeting!.turns[m.id] : undefined;
  // expected is from the balance before this meeting's entry
  const before = done ? { ...st, savingsTotal: st.savingsTotal - Number(done.values.savings), loanOutstanding: st.loanOutstanding + appliedOf(done.values) } : st;
  const exp = m ? expectedFor(group, before) : null;
  // what she still owes before this turn; paying more than this is an error to correct
  const owed = m ? owedOf(before) : 0;
  const [heard, setHeard] = useState<Partial<TurnValues>>({});
  const [typed, setTyped] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState<'idle' | 'confirm' | 'saved'>('idle');
  const [readBack, setReadBack] = useState('');
  const [guesses, setGuesses] = useState<string[]>([]);
  const [fails, setFails] = useState(0);
  const [kpField, setKpField] = useState<keyof TurnValues | null>(null);
  const [kpVal, setKpVal] = useState('');
  const [alts, setAlts] = useState<string[]>([]);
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
  // measured on this phone for the last utterance, in ms
  const [lat, setLat] = useState<{ listen?: number; understand?: number; speak?: number }>({});
  // one save per read-back, even when a stale mic result or a double tap arrives
  const saveOnce = useRef(oneShot()).current;

  // layout effect: reset before any new event can reach the previous member's handler
  useLayoutEffect(() => { setHeard({}); setStage('idle'); setReadBack(''); setFails(0); setKpField(null); setTyped(new Set()); setGuesses([]); setCorrecting(false);
    setSpokenFlags(''); setChosen(''); setAlts([]); setShowAll(false); setSaid(new Set()); setTracked(false); setPaused(false); setLat({}); setPick([]); setTie(null); setNotice(''); saveOnce.reset(); }, [m?.id]);
  useEffect(() => { if (m && !done) ctx.speakT(say.rollName(m.name)); }, [m?.id]);
  // a saved turn waits for "sare" to move on; nothing is spoken then, so start listening here
  useEffect(() => { if (stage === 'saved') ctx.autoListen(); }, [stage]);
  // after the last member, go straight to loans
  useEffect(() => {
    if (!m) { ctx.setSession({ meetingId: meeting!.id, step: 'loans', index: 0 }); ctx.go('loan'); }
  }, [m]);

  if (!m || !exp) {
    if (!queue.length) return <section><Empty icon="🪑" text={str('emptyQueue', lang)} /></section>;
    return <section><div className="bigname">✓</div><button className="primary" onClick={() => { ctx.setSession({ meetingId: meeting!.id, step: 'loans', index: 0 });
      ctx.go('loan'); }}>🏦 {t('loans', lang)}</button></section>;
  }

  // anything the member did not say is the amount due
  const full = (h: Partial<TurnValues>): TurnValues => ({ ...dueValues(exp), ...h });
  const doReadBack = (h: Partial<TurnValues>) => {
    const tx = say.readBack(m.name, full(h), exp);
    const big = CHIPS.some((c) => outOfRange(full(h)[c.f], exp[c.ex]));
    // more principal than she owes is never read back for a yes: the amount is fixed first
    if (overpayOf(full(h).principal, owed) > 0) {
      const v = { owed: inr(owed) };
      const k = owed > 0 ? 'overpaidWarn' : 'noLoanWarn';
      setReadBack(''); setNotice(str(k, lang, v)); ctx.speakT(strT(k, v)); setStage('idle');
      return;
    }
    const warn = (l: Lang) => (big ? ' ' + t('confirmBig', l) : '');
    setReadBack(tx[lang] + warn(lang));
    const t0 = performance.now();
    const onStart = () => setLat((x) => ({ ...x, speak: performance.now() - t0 }));
    ctx.speakT({ te: tx.te + warn('te'), hi: tx.hi + warn('hi'), en: tx.en + warn('en') }, onStart);
    setStage('confirm');
    saveOnce.reset();
  };
  const firstEmpty = () => CHIPS.find((c) => heard[c.f] === undefined)?.f ?? 'savings';

  const fail = () => {
    const n = fails + 1;
    setFails(n);
    if (n >= MAX_MISSES) { ctx.stopAuto(); setKpField(firstEmpty()); ctx.speakT(say.keypad()); }
  };

  const showDone = done && !correcting;
  // named fields first, then each correction on the one field it names or the one that holds the old amount
  const applyAndRead = (base: Partial<TurnValues>, fields: Partial<Record<Field, number>>, fixes: Fix[], pre: (keyof TurnValues)[]) => {
    const r = applyUtterance(base, fields, fixes, CHIPS);
    if (r.kind === 'nomatch') { const v = { from: inr(r.from) }; setNotice(str('noMatch', lang, v)); ctx.speakT(strT('noMatch', v)); return; }
    if (r.kind === 'tie') {
      const v = { from: inr(r.rest[0].from) };
      setTie({ ...r, pre: [...pre, ...r.touched] }); setNotice(str('whichField', lang, v)); ctx.speakT(strT('whichField', v)); return;
    }
    const sd = new Set(said);
    [...pre, ...r.touched].forEach((f) => sd.add(f));
    if (showDone) setCorrecting(true);
    setSaid(sd); if (!showDone) setTracked(true); setHeard(r.h); doReadBack(r.h);
  };
  const onResult = (a: string[], listenMs?: number) => {
    const asked = kpField ? CHIPS.find((c) => c.f === kpField)!.pf : undefined;
    const t0 = performance.now();
    const best = chooseAlternative(a, {}, asked);
    const p = best.parsed;
    setLat({ listen: listenMs, understand: performance.now() - t0 });
    setPaused(false); setPick([]); setTie(null); setNotice('');
    // "aagu": stop the read-back and the mic; nothing is saved and nothing changes
    if (p.cmds.includes('pause')) {
      window.speechSynthesis?.cancel(); speechIn.stop();
      setPaused(true); setLat({ listen: listenMs, understand: performance.now() - t0 });
      return;
    }
    setGuesses([]);
    if (p.cmds.includes('balance')) { const tx = say.balance(m.name, st.savingsTotal, st.loanOutstanding); setReadBack(tx[lang]); ctx.speakT(tx); return; }
    // guesses that disagree on money or yes/no are never settled by the phone: the secretary picks
    if (best.ambiguous === 'amount' || best.ambiguous === 'consent') { setPick(best.choices); ctx.speakT(strT('whichOne')); return; }
    // a sign, a unit or a money word without an amount: ask again, fill nothing from dues
    if (best.ambiguous || p.doubt.length) { setGuesses(a.slice(0, 3)); ctx.speakT(say.again()); fail(); return; }
    if ((stage === 'saved' || showDone) && (p.cmds.includes('next') || p.cmds.includes('yes')) && !p.corrections.length && !Object.keys(p.fields).length) { next(); return; }
    // a saved turn can still be corrected by voice: the new entry points to the old one
    const base: Partial<TurnValues> = showDone ? amountsOf(done!.values) : full(heard);
    if (p.corrections.length || Object.keys(p.fields).length) {
      setAlts(a); setChosen(best.text);
      applyAndRead(base, p.fields, p.corrections, []);
      return;
    }
    if (stage === 'confirm' && p.cmds.includes('yes')) { save(heard); return; }
    if (stage === 'idle' && !correcting && p.cmds.includes('yes')) {
      // "sare" alone means everything as due; the read-back still asks to confirm
      const h = full(heard);
      setAlts(a); setChosen(best.text);
      if (!showDone) setTracked(true);
      setHeard(h); doReadBack(h); return;
    }
    if (stage === 'confirm' && p.cmds.includes('no')) { setHeard({}); setSaid(new Set()); setTracked(false); setStage('idle'); setReadBack(''); ctx.speakT(say.again()); return; }
    setGuesses(a.slice(0, 3));
    ctx.speakT(say.again());
    fail();
  };

  const save = async (h: Partial<TurnValues>) => {
    if (stage === 'saved' || !saveOnce.take()) return;
    ctx.stopMic();
    const v = full(h);
    if (overpayOf(v.principal, owed) > 0) { saveOnce.reset(); return; }
    const flags: Flag[] = flagsFor(exp, v, owed);
    if (typed.size) flags.push('typed');
    if (CHIPS.some((c) => outOfRange(v[c.f], exp[c.ex]))) flags.push('out_of_range');
    try {
      await ctx.append({
        meetingId: meeting!.id, type: 'turn', member: m.id, values: { ...v, applied: Math.min(v.principal, owed), flags, expected: exp },
        alternatives: alts, chosenText: chosen, mode: typed.size ? 'keypad' : 'voice', corrects: correcting && done ? done.id : null,
      });
    } catch { saveOnce.reset(); return; } // the save-failed banner explains; the secretary can try again
    setTyped(new Set());
    const ft = shortfalls(exp, v);
    setSpokenFlags(ft[lang]);
    setStage('saved');
    buzz();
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
  const mark = (x: typeof m) => (x === m ? '▶' : meeting!.turns[x.id] ? '✓' : queue.indexOf(x) < qi ? '⏭' : '•');
  const stateText = (x: typeof m) => (x === m ? '' : meeting!.turns[x.id] ? str('stateDone', lang) : queue.indexOf(x) < qi ? str('stateSkipped', lang) : str('stateWait', lang));
  const nextUp = queue[pendingAfter()];

  const vals: Partial<TurnValues> = showDone ? (done.values as unknown as TurnValues) : heard;
  const keypadMode = ctx.mode === 'keypad';
  ctx.talkRef.current = () => ctx.listen(onResult, fail);

  return (
    <section className="turn">
      <div className="progress">
        <div className="ptop">
          <b>{str('turnOf', lang, { n: qi + 1, total: queue.length })}</b>
          <button className="mini" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>👥 {str('allMembers', lang)}</button>
        </div>
        <div className="pbar" role="progressbar" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={queue.filter((x) => meeting!.turns[x.id]).length}>
          <i style={{ width: (queue.filter((x) => meeting!.turns[x.id]).length / queue.length) * 100 + '%' }} />
        </div>
        <div className="pnext">{nextUp ? <>{str('upNext', lang)}: <b>{nextUp.name}</b></> : <b>{str('lastOne', lang)}</b>}</div>
        {showAll && (
          <div className="jump">{queue.map((x) => (
            <button key={x.id} className={'pill' + (x === m ? ' on' : '')} onClick={() => { goTo(queue.indexOf(x)); setShowAll(false); }}>
              <b>{mark(x)}</b> {x.name}{stateText(x) && <small>{stateText(x)}</small>}
            </button>
          ))}</div>
        )}
      </div>
      <div className="bigname">{m.name}</div>
      {showDone && <div className="note">✓ {t('done1', lang)} <button className="mini" onClick={() => { setCorrecting(true); setStage('idle'); setHeard(amountsOf(done.values));
        }}>✎ {t('correct', lang)}</button></div>}
      <div className="chips">
        {CHIPS.map((c) => {
          const v = vals[c.f];
          const over = c.f === 'principal' && v !== undefined && v > owed;
          const red = over || (v !== undefined && outOfRange(v, exp[c.ex]));
          const short = v !== undefined && v < exp[c.ex];
          return (
            <button key={c.f} className={'chip' + (red ? ' red' : short ? ' short' : v !== undefined ? ' ok' : '')} onClick={() => { ctx.stopAuto(true); setKpField(c.f); setKpVal(''); }}>
              <span className="ci">{c.icon} {t(c.label, lang)}{typed.has(c.f) ? ' ⌨' : ''}</span>
              <span className="cv">{v === undefined ? '-' : (ctx.easy ? c.icon + ' ' : '') + '₹' + inr(v)}</span>
              {v !== undefined && <span className="cs">{over ? '⚠ ' + str('overpaid', lang) : red ? '⚠ ' + str('checkIt', lang) : short ? '▼ ' + str('lessThan', lang)
                : '✓'}{tracked && !showDone && !typed.has(c.f) && <span className={'tag ' + (said.has(c.f) ? 'tg-heard' : 'tg-due')}>{said.has(c.f) ? str('tagHeard', lang)
                : str('tagDue', lang)}</span>}</span>}
              {(v === undefined || v !== exp[c.ex]) && <span className="ce">{t('expected', lang)} ₹{inr(exp[c.ex])}</span>}
            </button>
          );
        })}
      </div>
      {stage === 'idle' && !showDone && !keypadMode && Object.keys(heard).length === 0 && <div className="muted">{t('dueHint', lang)}</div>}
      {readBack && <div className="readback">🔊 {readBack} <StopSpeak lang={lang} /></div>}
      {notice && <div className="note warn" role="alert">⚠ {notice}</div>}
      {tie && (
        <div className="row" role="group" aria-label={notice}>{tie.options.map((o) => (
          <button key={o.f} className="pill" onClick={() => { const rest = [{ ...tie.rest[0], field: o.pf }, ...tie.rest.slice(1)];
            setTie(null); setNotice(''); applyAndRead(tie.h, {}, rest, tie.pre); }}>{t(CHIPS.find((c) => c.f === o.f)!.label, lang)} ₹{inr(Number(tie.h[o.f]))} → ₹{inr(tie.rest[0].to)}</button>
        ))}</div>
      )}
      {pick.length > 0 && (
        <div role="group" aria-label={str('whichOne', lang)}>
          <div className="readback">❓ {str('whichOne', lang)}</div>
          <div className="row">{pick.map((x) => <button key={x} className="pill" onClick={() => onResult([x])}>{x}</button>)}</div>
        </div>
      )}
      {stage === 'confirm' && (
        <div className="row">
          <button className="yes" onClick={() => save(heard)}>✓ {t('yes', lang)}</button>
          <button className="no" onClick={() => { setHeard({}); setSaid(new Set()); setTracked(false); setStage('idle'); setReadBack(''); ctx.speakT(say.again()); }}>✕ {t('no', lang)}</button>
        </div>
      )}
      {paused && <div className="note paused" role="status">⏸ {str('paused', lang)}</div>}
      {(lat.listen !== undefined || lat.understand !== undefined || lat.speak !== undefined || ctx.listening) && (
        <div className="strip" data-testid="strip">
          {([['stepListen', lat.listen, ctx.listening], ['stepUnderstand', lat.understand, false], ['stepSpeak', lat.speak, false]] as [StrKey, number | undefined,
            boolean][]).map(([k, v, live], i) => (
            <span key={k} className={'st' + (v !== undefined ? ' lit' : live ? ' live' : '')}>
              <i>{i + 1}</i><em>{str(k, lang)}<b>{v === undefined ? '-' : fmtMs(v)}</b></em>
            </span>
          ))}
        </div>
      )}
      {spokenFlags && <div className="flags">⚠ {spokenFlags}</div>}
      {chosen && stage !== 'saved' && !showDone && (
        <button className="heard" onClick={() => { ctx.stopAuto(true); setKpField(firstEmpty()); setKpVal(''); }}>🗣 {str('heard', lang)}: "{chosen}" <span>✎ {str('tapFix', lang)}</span></button>
      )}
      {guesses.length > 0 && <div className="row">{guesses.map((g) => <button key={g} className="pill" onClick={() => onResult([g])}>{g}</button>)}</div>}
      {(kpField || keypadMode) && !showDone && stage !== 'saved' && (
        <div>
          <div className="lbl">⌨ {t((CHIPS.find((c) => c.f === (kpField ?? firstEmpty()))!.label), lang)}</div>
          <Keypad value={kpVal} onChange={setKpVal} onOk={() => {
            const f = kpField ?? firstEmpty();
            const h = { ...heard, [f]: Number(kpVal) || 0 };
            setHeard(h); setTyped(new Set([...typed, f])); setKpVal('');
            const nxt = CHIPS.find((c) => h[c.f] === undefined);
            setKpField(nxt ? nxt.f : null);
            if (!nxt) doReadBack(h);
          }} />
        </div>
      )}
      {!keypadMode && <TalkButton ctx={ctx} onTalk={() => { setPaused(false); ctx.listen(onResult, fail); }} label={stage === 'saved' || showDone ? quoted('next', lang) : quoted('turn', lang)}
        onSample={() => { ctx.stopMic(); ctx.runSim(samplePhrase(lang, stage === 'confirm' ? 'turn-confirm' : stage === 'saved' || showDone ? 'turn-saved' : 'turn-idle', qi, exp ?? undefined)); }} />}
      <div className="row">
        <button className="secondary" onClick={() => { const tx = say.balance(m.name, st.savingsTotal, st.loanOutstanding); setReadBack(tx[lang]); ctx.speakT(tx); }}>❓ {t('balance', lang)}</button>
        {(stage === 'saved' || showDone) && <button className="primary" onClick={next}>⏭ {t('next', lang)}</button>}
        {!(stage === 'saved' || showDone) && pendingAfter() >= 0 && <button className="secondary" onClick={skip}>⏭ {str('skip', lang)}</button>}
      </div>
    </section>
  );
}
