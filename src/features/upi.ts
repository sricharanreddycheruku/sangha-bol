// UPI pay link for a member's amount due, and its QR code to scan at the meeting. Only built when the group set a UPI ID.
import qrcode from 'qrcode-generator';
import type { Group } from '../ledger';

/** name@handle: letters, digits, dot, dash and underscore before the @, letters and dots after it. */
export const validUpi = (s: string) => /^[a-z0-9._-]{2,64}@[a-z][a-z0-9.-]{1,30}$/i.test(s.trim());

/** The upi://pay link for an amount in whole rupees, or null when there is no valid UPI ID or nothing is due. */
export function upiLink(g: Pick<Group, 'name' | 'upi'>, amount: number): string | null {
  const pa = (g.upi ?? '').trim();
  if (!validUpi(pa) || !Number.isInteger(amount) || amount <= 0) return null;
  return `upi://pay?pa=${pa}&pn=${encodeURIComponent(g.name.trim())}&am=${amount}&cu=INR`;
}

/** The QR code of a text as one SVG path of 1x1 squares, with its side in modules (no quiet zone). */
export function qrPath(text: string): { size: number; d: string } {
  const q = qrcode(0, 'M');
  q.addData(text, 'Byte'); q.make();
  const size = q.getModuleCount();
  let d = '';
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return { size, d };
}
