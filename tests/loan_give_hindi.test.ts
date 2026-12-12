import { expect, it } from 'vitest';
import { parseLoanRequest } from '../src/parser';

it.each([
  ['अंजम्मा को तीन हज़ार का कर्ज दो छह महीने', 3000, 6],
  ['सरस्वती को पाँच हज़ार का लोन दो दस महीने', 5000, 10],
  ['सरस्वती को लोन दो पाँच हज़ार दस महीने', 5000, 10],
  ['सरस्वती को कर्ज़ दो पाँच हज़ार दस महीने', 5000, 10],
  ['saraswathi ko loan do paanch hazaar das mahine', 5000, 10],
  ['सरस्वती को कर्ज दो हज़ार दस महीने', 2000, 10],
  ['पाँच हज़ार का कर्ज दो महीने', 5000, 2],
])('%s', (line, amount, months) => {
  const r = parseLoanRequest(line);
  expect([r.amount, r.months]).toEqual([amount, months]);
});
