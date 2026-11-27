import { useEffect, useRef } from 'react';
import { hasCmd } from '../parser';
import { t, say, quoted } from '../i18n';
import type { Ctx } from '../app/ctx';
import { TalkButton } from '../app/ui';
import { MAX_MISSES } from '../app/auto';

export default function RollCall({ ctx }: { ctx: Ctx }) {
  const { group, meeting, lang } = ctx;
  const idx = ctx.session?.step === 'rollcall' ? ctx.session.index : 0;
  const m = group.members[idx];
  // unrecognised answers for this name; hands-free stops at the second so a noisy room does not loop
  const misses = useRef(0);
  useEffect(() => { misses.current = 0; if (m) ctx.speakT(say.rollName(m.name)); }, [idx]);
  const mark = async (status: 'present' | 'absent' | null) => {
    if (status) await ctx.append({ meetingId: meeting!.id, type: 'attendance', member: m.id, values: { status }, alternatives: [], chosenText: '', mode: ctx.mode, corrects: null });
    const n = idx + 1;
    if (n >= group.members.length) { ctx.setSession({ meetingId: meeting!.id, step: 'turns', index: 0 }); ctx.go('turn'); }
    else ctx.setSession({ meetingId: meeting!.id, step: 'rollcall', index: n });
  };
  const onResult = (alts: string[]) => {
    const a = alts.join(' ');
    if (hasCmd(a, 'present')) mark('present');
    else if (hasCmd(a, 'absent')) mark('absent');
    else if (hasCmd(a, 'repeat')) ctx.speakT(say.rollName(m.name));
    else if (hasCmd(a, 'next')) mark(null);
    else { ctx.speakT(say.again()); if (++misses.current >= MAX_MISSES) ctx.stopAuto(); }
  };
  if (!m) return null;
  return (
    <section>
      <div className="step">{t('rollcall', lang)} · {idx + 1}/{group.members.length}</div>
      <div className="bigname">{m.name} {lang === 'te' ? 'గారు?' : lang === 'hi' ? 'जी?' : '?'}</div>
      <TalkButton ctx={ctx} onTalk={() => ctx.listen(onResult)} label={quoted('roll', lang)} />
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
