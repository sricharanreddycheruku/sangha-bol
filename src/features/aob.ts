// Any other business before the lock: the secretary's spoken notes become short minute lines.
// The AI may only tidy the words: a line with an amount or a member's name that was not said is refused,
// and with no key (or any failure) the notes are split into lines as said. Nothing here touches money.
import type { Lang } from '../ledger';
import { amountsIn, sarvamUp } from '../sarvam';

export const NOTE_MAX_LINES = 5;
export const NOTE_MAX_CHARS = 160;
export type NotesVia = 'gemini' | 'template';

/** The notes as said, one line per sentence, at most five. */
export function templateNotes(heard: string): string[] {
  return heard.split(/(?<=[.?!।॥])\s+|\n+/)
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter((x) => x.replace(/[.?!।॥,\s]/g, ''))
    .slice(0, NOTE_MAX_LINES)
    .map((x) => (x.length > NOTE_MAX_CHARS ? x.slice(0, NOTE_MAX_CHARS - 1).trimEnd() + '…' : x))
    .map((x) => x[0].toUpperCase() + x.slice(1));
}

/** The model's lines if they are well formed and add no amount or member name that the notes do not have; else null. */
export function checkNotes(lines: unknown, heard: string, members: string[]): string[] | null {
  if (!Array.isArray(lines) || !lines.length || lines.length > NOTE_MAX_LINES) return null;
  if (lines.some((x) => typeof x !== 'string' || !x.trim() || x.length > NOTE_MAX_CHARS || /[\r\n]/.test(x))) return null;
  const said = amountsIn(heard);
  const low = heard.toLowerCase();
  for (const line of lines as string[]) {
    for (const n of amountsIn(line)) if (!said.has(n)) return null;
    for (const m of members) if (line.toLowerCase().includes(m.toLowerCase()) && !low.includes(m.toLowerCase())) return null;
  }
  return (lines as string[]).map((x) => x.trim());
}

/** Tidy lines from the server when it can, checked again here; the plain split otherwise. */
export async function tidyNotes(heard: string, lang: Lang, members: string[], ms = 8000): Promise<{ lines: string[]; via: NotesVia }> {
  const plain = { lines: templateNotes(heard), via: 'template' as const };
  if (!heard.trim() || !sarvamUp('parse')) return plain;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch('/api/notes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal,
      body: JSON.stringify({ text: heard.slice(0, 1200), lang, members: members.slice(0, 80) }),
    });
    if (!r.ok) return plain;
    const j = await r.json();
    const lines = checkNotes(j?.lines, heard, members);
    return lines ? { lines, via: 'gemini' } : plain;
  } catch {
    return plain;
  } finally { clearTimeout(t); }
}
