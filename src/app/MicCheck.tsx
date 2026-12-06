import type { Lang } from '../ledger';
import { ui } from './uiStrings';
import { sarvamUp, wrongScript } from '../sarvam';

const SEEN = 'sb-miccheck';
export const micChecked = () => { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } };
const markChecked = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* private window */ } };

export interface MicHeard { heard: string; latin: boolean }

/**
 * First visit only: the first thing the Home mic hears is the mic check. Telugu or Hindi that comes back in
 * English letters (Edge does this) is caught at once; null means the take is the check's and goes no further.
 */
export function micCheckOf(alts: string[], lang: Lang): MicHeard | null {
  if (micChecked()) return null;
  const latin = wrongScript(alts, lang);
  if (!latin) markChecked();
  return { heard: alts[0] ?? '', latin };
}

export function MicCheck({ lang, heard, onKeypad }: { lang: Lang; heard: MicHeard | null; onKeypad(): void }) {
  if (!heard) return micChecked() ? null : <div className="miccheck muted" data-miccheck="idle">{ui('micCheck', lang)}: {ui('micCheckSay', lang)}</div>;
  if (!heard.latin) return <div className="miccheck" data-miccheck="ok" role="status">{ui('micOk', lang, { heard: heard.heard })}</div>;
  const link = location.origin + location.pathname;
  return (
    <div className="miccheck note warn" data-miccheck="latin" role="alert">
      <p>{ui('micLatin', lang, { heard: heard.heard })}</p>
      {sarvamUp('stt') && <p>{ui('micSarvam', lang)}</p>}
      <div className="row">
        {/Android/.test(navigator.userAgent)
          ? <a className="pill" data-chrome href={`intent://${location.host}${location.pathname}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;end`} onClick={markChecked}>{ui('micChrome', lang)}</a>
          : <button className="pill" data-chrome onClick={() => { void navigator.clipboard?.writeText(link).catch(() => {}); }}>{ui('micChrome', lang)}: {location.host}</button>}
        <button className="pill" data-keypad onClick={() => { markChecked(); onKeypad(); }}>{ui('micKeypad', lang)}</button>
      </div>
    </div>
  );
}
