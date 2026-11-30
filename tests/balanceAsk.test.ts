import { describe, it, expect } from 'vitest';
import { parseUtterance, isLoanRequest, matchName } from '../src/parser';
import { loanFor } from '../src/loanIntent';

const names = ['Saraswathi', 'Lakshmi', 'Padma', 'Kavitha', 'Venkayamma'];

describe('asking what a member still owes is a question, not a loan', () => {
  it.each([
    'లక్ష్మి అప్పు ఇంకా ఎంత ఉంది?',
    'లక్ష్మీ అప్పు ఎంత ఉంది',
    'Lakshmi appu inka entha undi',
    'लक्ष्मी का कितना बाकी है',
    'how much loan is left for Lakshmi',
  ])('%s', (t) => {
    const p = parseUtterance(t);
    expect(p.cmds).toContain('balance');
    expect(loanFor(t, names, 'Saraswathi')).toBeNull();
    expect(isLoanRequest(t)).toBe(false);
    expect(matchName(p.words.join(' '), names).best).toBe('Lakshmi');
  });

  it('a real request still opens a loan', () => {
    expect(loanFor('వెంకాయమ్మకి ఇరవై వేలు అప్పు కావాలి, గేదె కోసం, పది నెలలు', names, 'Saraswathi')).toBe('Venkayamma');
    expect(loanFor('పద్మకి అప్పు కావాలి', names, 'Saraswathi')).toBe('Padma');
    expect(parseUtterance('పద్మకి అప్పు కావాలి').cmds).not.toContain('balance');
  });
});
