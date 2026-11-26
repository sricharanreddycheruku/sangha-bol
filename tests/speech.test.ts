import { describe, expect, it } from 'vitest';
import { joinFinals } from '../src/speech';
import { say, shortfalls } from '../src/i18n';

describe('joining recogniser results', () => {
  it('one result keeps all its guesses', () => {
    expect(joinFinals([['a b', 'a c']])).toEqual(['a b', 'a c']);
  });
  it('earlier results are kept in front of the last guesses', () => {
    expect(joinFinals([['podupu vanda'], ['vaayida veyyi', 'vaayida veyyi x']])).toEqual(['podupu vanda vaayida veyyi', 'podupu vanda vaayida veyyi x']);
  });
  it('nothing heard', () => { expect(joinFinals([])).toEqual([]); });
});

describe('read-back', () => {
  const exp = { savings: 100, instalment: 1000, interest: 70, fine: 0 };
  it('says all four fields and the shortfall before the question', () => {
    const r = say.readBack('Padma', { savings: 50, principal: 500, interest: 50, fine: 0 }, { ...exp, instalment: 500, interest: 50 });
    expect(r.en).toBe('Padma, savings 50, instalment 500, interest 50, fine 0. Savings 50 short. Correct?');
    expect(r.te).toContain('పొదుపు 50 తక్కువ. సరేనా?');
    expect(r.hi).toContain('बचत 50 कम। ठीक है?');
  });
  it('no flag text when everything is as due', () => {
    const r = say.readBack('Lakshmi', { savings: 100, principal: 1000, interest: 70, fine: 0 }, exp);
    expect(r.en).toBe('Lakshmi, savings 100, instalment 1,000, interest 70, fine 0. Correct?');
  });
  it('missed instalment and interest over', () => {
    expect(shortfalls(exp, { savings: 100, principal: 0, interest: 90, fine: 0 }).en).toBe('Instalment 1,000 missed. Interest 20 over.');
  });
});
