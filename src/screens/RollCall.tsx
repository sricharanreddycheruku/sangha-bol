import { useEffect, useRef, useState } from 'react';
import { chooseAlternative, hasCmd } from '../parser';
import { t, say, quoted } from '../i18n';
import type { Ctx } from '../app/ctx';
import { TalkButton } from '../app/ui';
import { MAX_MISSES, oneShot } from '../app/auto';
import { samplePhrase } from '../app/samples';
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
  const onResult = (alts: string[]) => {
    if (review) return;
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
  const setOne = (id: string, status: 'present' | 'absent') => ctx.append({ meetingId: meeting!.id, type: 'attendance', member: id, values: { status }, alternatives: [], chosenText: '', mode: 'keypad', corrects: null });
  if (review) {
    return (
      <section>
        <div className="step">{t('rollcall', lang)}</div>
        <div className="readback" role="status">🔊 {str('rollReview', lang)} <StopSpeak lang={lang} /></div>
        {group.members.filter((x) => reviewIds.current?.includes(x.id)).map((x) => (
          <div key={x.id} className="review">
            <b>{x.name}</b>
            <button className={'yes' + (meeting!.attendance[x.id] === 'present' ? ' on' : '')} onClick={() => setOne(x.id, 'present')}>✓ {t('present', lang)}</button>
            <button className={'no' + (meeting!.attendance[x.id] === 'absent' ? ' on' : '')} onClick={() => setOne(x.id, 'absent')}>✕ {t('absent', lang)}</button>
          </div>
        ))}
        <button className="primary" disabled={unmarked.length > 0} onClick={go}>{str('rollContinue', lang)}</button>
      </section>
    );
  }
  return (
    <section>
      <div className="step">{t('rollcall', lang)} · {idx + 1}/{group.members.length}</div>
      <div className="bigname">{m.name} {lang === 'te' ? 'గారు?' : lang === 'hi' ? 'जी?' : '?'}</div>
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={quoted('roll', lang)}
        onSample={() => { ctx.stopMic(); ctx.runSim(samplePhrase(lang, 'rollcall', idx)); }} />
      {pick.length > 0 && (
        <div role="group" aria-label={str('whichOne', lang)}>
          <div className="readback">❓ {str('whichOne', lang)}</div>
          <div className="row">{pick.map((x) => <button key={x} className="pill" onClick={() => onResult([x])}>{x}</button>)}</div>
        </div>
      )}
      <StopSpeak lang={lang} />
      <div className="row">
        <button className="yes" onClick={() => mark('present')}>✓ {t('present', lang)}</button>
        <button className="no" onClick={() => mark('absent')}>✕ {t('absent', lang)}</button>
      </div>
      <div className="row">
        <button className="secondary" onClick={() => ctx.speakT(say.rollName(m.name))}>🔁 {t('repeat', lang)}</button>
        <button className="secondary" onClick={() => mark(null)}>⏭ {t('next', lang)}</button>
      </div>
      <ul className="dots">{group.members.map((x) => (
        <li key={x.id} className={meeting!.attendance[x.id] ?? ''}>{x.name}<b>{meeting!.attendance[x.id] === 'present' ? '✓' : meeting!.attendance[x.id] === 'absent' ? '✕' : ''}</b></li>
      ))}</ul>
    </section>
  );
}
