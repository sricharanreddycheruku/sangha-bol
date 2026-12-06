// ?device=phone or ?device=laptop forces that layout on any screen and is kept on this browser;
// ?device=auto clears it. Default: the layout follows the screen width.
export type Device = 'phone' | 'laptop' | 'auto';
const KEY = 'sb-device';

/** The layout to use, after applying (and remembering) a ?device= in the address. */
export function deviceOf(search: string, store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): Device | 'inner' {
  const asked = new URLSearchParams(search).get('device');
  if (asked === 'inner') return 'inner';
  try {
    if (asked === 'auto') store?.removeItem(KEY);
    else if (asked === 'phone' || asked === 'laptop') store?.setItem(KEY, asked);
    const kept = asked === 'phone' || asked === 'laptop' ? asked : store?.getItem(KEY);
    return kept === 'phone' || kept === 'laptop' ? kept : 'auto';
  } catch { return asked === 'phone' || asked === 'laptop' ? asked : 'auto'; }
}

/** The address the phone frame loads: the same page, marked so it does not frame itself again. */
export function innerUrl(href: string): string {
  const u = new URL(href);
  u.searchParams.set('device', 'inner');
  return u.pathname + u.search + u.hash;
}
