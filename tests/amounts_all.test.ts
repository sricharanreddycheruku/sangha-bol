import { describe, expect, it } from 'vitest';
import { amountWords } from '../src/speechtest/numwords';
import { parseNumber } from '../src/parser';
import { inr } from '../src/i18n';

// Every amount the app says must come back as the same number when it is heard.
// All of 1..1,000, then every 211th amount up to 1,00,000, plus the round and edge ones.
const AMOUNTS = [...Array.from({ length: 1000 }, (_, i) => i + 1)];
for (let n = 1001; n <= 100000; n += 211) AMOUNTS.push(n);
AMOUNTS.push(1001, 1010, 1100, 9999, 10000, 10001, 11111, 25000, 50000, 99999, 100000);

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const below100 = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''));
/** English words the Indian way: "one lakh", "twelve thousand three hundred and five". */
function english(n: number): string {
  const p: string[] = [];
  const lakh = Math.floor(n / 100000), th = Math.floor((n % 100000) / 1000), h = Math.floor((n % 1000) / 100), r = n % 100;
  if (lakh) p.push(below100(lakh) + ' lakh');
  if (th) p.push(below100(th) + ' thousand');
  if (h) p.push(ONES[h] + ' hundred');
  if (r) p.push((p.length ? 'and ' : '') + below100(r));
  return p.join(' ');
}

const misses = (say: (n: number) => string) => AMOUNTS.filter((n) => parseNumber(say(n)) !== n).map((n) => `${n}: ${say(n)}`);

describe('amount round trip, 1 to 1,00,000', () => {
  it('Telugu words', () => expect(misses((n) => amountWords(n, 'te'))).toEqual([]));
  it('Hindi words', () => expect(misses((n) => amountWords(n, 'hi'))).toEqual([]));
  it('English words', () => expect(misses(english)).toEqual([]));
  it('digits as shown on screen', () => expect(misses(inr)).toEqual([]));
});
