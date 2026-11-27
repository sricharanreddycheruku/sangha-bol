/** Hands-free state: when the mic may open by itself after the phone has spoken. */
export interface Auto {
  /** held back for this member (silence, misses); cleared when the next member starts */
  off: boolean;
  /** turned off by hand (typed box, keypad, chips); only a tap on Talk clears it */
  manual: boolean;
  /** empty auto listens in a row */
  silent: number;
  /** an auto listen is open now */
  live: boolean;
  /** the next listen was started by the app, not by a tap */
  next: boolean;
}

export const MAX_MISSES = 2;

export const newAuto = (): Auto => ({ off: false, manual: false, silent: 0, live: false, next: false });
export const canAutoStart = (a: Auto) => !a.off && !a.manual;
export const newMember = (a: Auto) => { a.off = false; a.silent = 0; };
export const tapped = (a: Auto) => { a.off = false; a.manual = false; a.silent = 0; };
export const byHand = (a: Auto) => { a.off = true; a.manual = true; };

/**
 * What an auto listen that ended in an error should do: 'retry' (nothing said, try once more), 'quiet'
 * (hands-free goes off, no banner, the tap button stays) or 'report' (show the error as for a tapped listen).
 */
export function autoError(a: Auto, e: string): 'retry' | 'quiet' | 'report' {
  if (e === 'no-speech') { if (++a.silent >= MAX_MISSES) { a.off = true; return 'quiet'; } return 'retry'; }
  if (e === 'not-allowed' || e === 'other') { a.off = true; return 'quiet'; }
  return 'report';
}

/** One save per confirmation: take() is true once until reset(). */
export function oneShot() {
  let taken = false;
  return { take: () => (taken ? false : (taken = true)), reset: () => { taken = false; } };
}
