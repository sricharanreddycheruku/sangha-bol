import { useMemo, useState } from 'react';
import type { Ctx } from '../app/ctx';
import { meetingCard, meetingCardLine, meetingStats, trialLine } from './trial';
import { shareText } from './minutes';
import { rt } from './strings';
import { ui } from '../app/uiStrings';
import './reports.css';

/** Numbers for one meeting, worked out from its own log; the line can be shared as plain text. */
export default function TrialCard({ ctx, meetingId }: { ctx: Pick<Ctx, 'group' | 'log' | 'lang'>; meetingId: string }) {
  const { group, log, lang } = ctx;
  const s = useMemo(() => meetingStats(group, log, meetingId), [group, log, meetingId]);
  const card = useMemo(() => meetingCard(group, log, meetingId), [group, log, meetingId]);
  const [note, setNote] = useState('');
  if (!s || !card) return null;
  const line = trialLine(s, lang);
  const tiles: [string, string, string][] = [
    ['⏱', rt('tMinLbl', lang), String(s.minutes)],
    ['👥', rt('tPresentLbl', lang), `${s.present}/${s.members}`],
    ['🎤', rt('tVoiceLbl', lang), s.voicePct + '%'],
    ['⌨', rt('tKeypadLbl', lang), String(s.keypad)],
    ['✍', ui('typedShareLbl', lang), s.typedPct + '%'],
    ['✏', rt('tCorrLbl', lang), String(s.corrections)],
    ['🔁', rt('tGuessLbl', lang), String(s.secondGuess)],
    ['⏲', rt('tMedLbl', lang), s.medianSecs === null ? '-' : String(s.medianSecs)],
  ];
  const share = async () => { const r = await shareText(`${group.name} ${rt('tTitle', lang)}`, line); setNote(r === 'copied' ? rt('copied', lang) : ''); };
  return (
    <div className="trial" data-testid="trial-card">
      <h2>📈 {rt('tTitle', lang)}{s.sample && <em className="rp-chip">{rt('tSample', lang)}</em>}</h2>
      <p className={'mcard' + (card.complete ? ' ok' : '')} data-testid="meeting-card">{meetingCardLine(card, lang)}</p>
      <div className="tgrid">{tiles.map(([i, l, v]) => <div key={l} className="tt"><b>{v}</b><span>{i} {l}</span></div>)}</div>
      <button className="secondary" onClick={share}>📤 {rt('tShare', lang)}</button>
      {note && <div className="note" role="status">{note}</div>}
    </div>
  );
}
