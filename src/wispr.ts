// Optional Wispr Flow speech-to-text, on only when the server has WISPR_API_KEY. The server hands out a
// five-minute client token (/api/wispr-token); the recording is sent to Wispr's client socket as 16 kHz
// 16-bit mono WAV packets of one second, then committed, and the final text comes back.
let on = false;
let downAt = 0;
let off = false;
export const setWisprCaps = (v: boolean) => { on = v; };
export const wisprUp = () => on && !off && Date.now() - downAt > 60000;
/** A failed take: a refusal (401-403, 503) turns Wispr off for the session, anything else waits a minute. */
export function wisprDown(err?: unknown) {
  downAt = Date.now();
  if (/http 40[123]\b|http 503\b/.test(String((err as Error)?.message ?? err ?? ''))) off = true;
}
export const resetWispr = () => { on = false; off = false; downAt = 0; };

export const WISPR_IOS = 'https://apps.apple.com/app/id6497229487';
export const WISPR_DOWNLOADS = 'https://wisprflow.ai/downloads';
/**
 * Where to get Wispr Flow for this device. Only iPhone and desktop have an app; there is no Android app yet
 * (wisprflow.ai/downloads shows a waitlist), so Android and desktop both go to the downloads page.
 */
export function wisprStore(ua: string): { url: string; kind: 'ios' | 'other' } {
  return /iPhone|iPad|iPod/i.test(ua) ? { url: WISPR_IOS, kind: 'ios' } : { url: WISPR_DOWNLOADS, kind: 'other' };
}
