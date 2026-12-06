import type { Lang } from '../ledger';
import { wisprStore } from '../wispr';
import { ps } from './printStrings';
import './printsheet.css';

/** Button to the right Wispr Flow store for this device, with a two-line hint. */
export function GetWispr({ lang, ua = navigator.userAgent }: { lang: Lang; ua?: string }) {
  const s = wisprStore(ua);
  return (
    <div className="getwispr">
      <a className="secondary" href={s.url} target="_blank" rel="noopener noreferrer" data-store={s.kind}>{ps('wisprGet', lang)}</a>
      <p className="muted" style={{ whiteSpace: 'pre-line' }}>{ps('wisprHint', lang)}</p>
    </div>
  );
}
