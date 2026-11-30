// E3: a member's receipt as a short spoken clip through the phone's share sheet.
// Only Sarvam text-to-speech gives a file; the phone's own speech cannot be recorded, so without
// a Sarvam voice (or a share sheet that takes files) the same words go out as text.
import type { Entry, Group, MeetingView, TurnValues } from '../ledger';
import { receiptCode } from '../reports/receipts';
import { fs, say } from './strings';

export interface ShareNav {
  share?: (d: { files?: File[]; title?: string; text?: string }) => Promise<void>;
  canShare?: (d: { files?: File[] }) => boolean;
  clipboard?: { writeText: (t: string) => Promise<void> };
}

/** The words of one member's receipt, from her saved turn; null when she has none in this meeting. */
export function receiptSpeech(g: Group, M: MeetingView, memberId: string, loanLeft: number, lang: string): string | null {
  const e: Entry | undefined = M.turns[memberId];
  const m = g.members.find((x) => x.id === memberId);
  if (!e || !m) return null;
  const v = e.values as unknown as TurnValues;
  const loan = M.loans.filter((l) => l.member === memberId && l.values.decision === 'given').reduce((s, l) => s + Number(l.values.amount), 0);
  return say(fs.receipt(m.name, M.date, { ...v, loan: loanLeft + loan, code: receiptCode(e) }), lang);
}

export type ShareResult = 'voice' | 'text' | 'copied' | 'none';

/** tts: returns the audio for the text (Sarvam), or undefined when no Sarvam voice is available. */
export async function shareReceipt(o: { text: string; title: string; tts?: (text: string) => Promise<Blob>; nav?: ShareNav }): Promise<ShareResult> {
  const nav = o.nav ?? (typeof navigator !== 'undefined' ? (navigator as unknown as ShareNav) : {});
  if (o.tts && nav.share) {
    try {
      const blob = await o.tts(o.text);
      const file = new File([blob], 'receipt.mp3', { type: blob.type || 'audio/mpeg' });
      if (nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: o.title, text: o.text });
        return 'voice';
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'none';
    }
  }
  try {
    if (nav.share) { await nav.share({ title: o.title, text: o.text }); return 'text'; }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'none';
  }
  try { await nav.clipboard?.writeText(o.text); return nav.clipboard ? 'copied' : 'none'; } catch { return 'none'; }
}
