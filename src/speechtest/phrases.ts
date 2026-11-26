import { hasCmd, parseLoanRequest, parseUtterance } from '../parser';

// The nine phrases of the speech test, in the order testers say them.
// ok() is the check run on what the app heard: the same parser the meeting uses.

export interface Phrase { no: number; text: string; ok(heard: string): boolean }

export const PHRASES: Phrase[] = [
  { no: 1, text: 'మీటింగ్ మొదలు పెట్టు', ok: (h) => hasCmd(h, 'start') },
  { no: 2, text: 'ఉన్నాను', ok: (h) => hasCmd(h, 'present') },
  { no: 3, text: 'రాలేదు', ok: (h) => hasCmd(h, 'absent') },
  { no: 4, text: 'సరే', ok: (h) => hasCmd(h, 'yes') },
  {
    no: 5, text: 'పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై',
    ok: (h) => {
      const f = parseUtterance(h).fields;
      return f.savings === 100 && f.instalment === 1000 && f.interest === 70;
    },
  },
  { no: 6, text: 'వంద కాదు, రెండు వందలు', ok: (h) => parseUtterance(h).corrections.some((c) => c.from === 100 && c.to === 200) },
  { no: 7, text: 'నా బ్యాలెన్స్ ఎంత', ok: (h) => hasCmd(h, 'balance') },
  { no: 8, text: 'నాకు పది వేల అప్పు కావాలి', ok: (h) => parseLoanRequest(h).amount === 10000 },
  { no: 9, text: 'మీటింగ్ ముగింపు', ok: (h) => hasCmd(h, 'close') },
];
