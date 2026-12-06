import { describe, expect, it, beforeAll } from 'vitest';
import { manyDue } from '../src/screens/turnLogic';
import { setMemberNames } from '../src/parser';
import { parseBulkRoll } from '../src/rollcall';

const N = ['Anjamma', 'Rani', 'Fathima', 'Lakshmi', 'Padma', 'Sarala', 'Ramanamma', 'Venkayamma', 'Saraswati', 'Mary Fathima'];
beforeAll(() => setMemberNames(N));

describe('several members as due in one sentence', () => {
  const yes: [string, string[]][] = [
    ['anjamma rani and fathima are all as due', ['Anjamma', 'Rani', 'Fathima']],
    ['Anjamma, Rani and Fathima are all as due', ['Anjamma', 'Rani', 'Fathima']],
    ['Lakshmi and Padma paid in full', ['Lakshmi', 'Padma']],
    ['Lakshmi Padma as usual', ['Lakshmi', 'Padma']],
    ['లక్ష్మి పద్మ మామూలుగా కట్టారు', ['Lakshmi', 'Padma']],
    ['Lakshmi aur Padma ne poora diya', ['Lakshmi', 'Padma']],
    ['लक्ष्मी और पद्मा ने पूरा दिया', ['Lakshmi', 'Padma']],
    ['Lakshmi Padma sare', ['Lakshmi', 'Padma']],
    ['Ramanamma Venkayamma ravalsinantha icharu', ['Ramanamma', 'Venkayamma']],
    ['Saraswati and Mary Fathima as due', ['Saraswati', 'Mary Fathima']],
  ];
  for (const [t, want] of yes) it(t, () => expect(manyDue(t, N)).toEqual(want));
  const no = ['Lakshmi and Padma did not pay', 'Lakshmi Padma kattaledu', 'Lakshmi Padma savings 100', 'Lakshmi paid', 'Lakshmi as due',
    'Lakshmi and Padma are here', 'Lakshmi Padma baaki hai', 'Anjamma Rani Fathima all as due except Padma', 'लक्ष्मी पद्मा ने नहीं दिया'];
  for (const t of no) it('not: ' + t, () => expect(manyDue(t, N)).toBeNull());
});

describe('roll call: several names absent in one sentence', () => {
  const M = ['Anjamma', 'Rani', 'Fathima', 'Lakshmi', 'Padma'].map((name, i) => ({ id: String(i), name }));
  const cases: [string, string[], string[]][] = [
    ['Anjamma, Rani and Fathima did not come', [], ['0', '1', '2']],
    ['Anjamma Rani Fathima absent', [], ['0', '1', '2']],
    ['Anjamma Rani Fathima raaledu', [], ['0', '1', '2']],
    ['Anjamma Rani Fathima nahi aaye', [], ['0', '1', '2']],
    ["Rani didn't come, rest present", ['0', '2', '3', '4'], ['1']],
    ['Anjamma and Rani have not come today', [], ['0', '1']],
  ];
  for (const [t, present, absent] of cases) it(t, () => {
    const r = parseBulkRoll(t, M, { named: true })!;
    expect(r.present.sort()).toEqual(present); expect(r.absent.sort()).toEqual(absent);
  });
});

import { spoken } from '../src/speechtest/numwords';
describe('rupee amounts are said in words', () => {
  it('te', () => expect(spoken('మొత్తం ₹960.', 'te')).toBe('మొత్తం తొమ్మిది వందల అరవై రూపాయలు.'));
  it('hi', () => expect(spoken('कुल ₹1,170।', 'hi')).not.toMatch(/₹|\d/));
  it('en unchanged', () => expect(spoken('Total ₹960.', 'en')).toBe('Total ₹960.'));
});
