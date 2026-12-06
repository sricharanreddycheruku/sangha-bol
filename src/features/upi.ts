// UPI pay link text for a member's amount due. Only built when the group set a UPI ID; no QR, just the upi:// string.
import type { Group } from '../ledger';

/** name@handle: letters, digits, dot, dash and underscore before the @, letters and dots after it. */
export const validUpi = (s: string) => /^[a-z0-9._-]{2,64}@[a-z][a-z0-9.-]{1,30}$/i.test(s.trim());

/** The upi://pay link for an amount in whole rupees, or null when there is no valid UPI ID or nothing is due. */
export function upiLink(g: Pick<Group, 'name' | 'upi'>, amount: number): string | null {
  const pa = (g.upi ?? '').trim();
  if (!validUpi(pa) || !Number.isInteger(amount) || amount <= 0) return null;
  return `upi://pay?pa=${pa}&pn=${encodeURIComponent(g.name.trim())}&am=${amount}&cu=INR`;
}
