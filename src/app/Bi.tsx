import type { Lang } from '../ledger';

/** A main control's label in the screen language with the English word under it, so a visitor reads it too. */
export function Bi({ text, en, lang }: { text: string; en: string; lang: Lang }) {
  if (lang === 'en' || text === en) return <>{text}</>;
  return <span className="bi">{text}<small lang="en">{en}</small></span>;
}
