import { describe, expect, it } from 'vitest';
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseNumber, parseRate, parseUtterance, tokenize } from '../src/parser';
import { hint, HINT_KEYS } from '../src/i18n';
import type { Lang } from '../src/ledger';

const LANGS: Lang[] = ['te', 'hi', 'en'];
const names = ['Saraswathi', 'Lakshmi', 'Padma'];

// every example phrase shown in the app must be understood by the parser
describe.each(LANGS)('hints in %s', (lang) => {
  it('every hint is filled in', () => {
    for (const k of HINT_KEYS) expect(hint(k, lang).length).toBeGreaterThan(1);
  });
  it('start, yes, next, close, give', () => {
    expect(hasCmd(hint('start', lang), 'start')).toBe(true);
    expect(hasCmd(hint('yes', lang), 'yes')).toBe(true);
    expect(hasCmd(hint('next', lang), 'next')).toBe(true);
    expect(hasCmd(hint('close', lang), 'close')).toBe(true);
    expect(hasCmd(hint('give', lang), 'given')).toBe(true);
  });
  it('roll call', () => {
    const [p, a] = hint('roll', lang).split(' / ');
    expect(hasCmd(p, 'present')).toBe(true);
    expect(hasCmd(a, 'absent')).toBe(true);
  });
  it('turn amounts', () => {
    expect(parseUtterance(hint('turn', lang)).fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
  });
  it('loans screen', () => {
    const [l, n] = hint('loanWho', lang).split(' / ');
    expect(tokenize(l).some((k) => k.t === 'field' && k.f === 'loan')).toBe(true);
    expect(hasCmd(n, 'next')).toBe(true);
  });
  it('loan request and months', () => {
    expect(parseLoanRequest(hint('loanAsk', lang))).toEqual({ amount: 10000, purpose: 'goats' });
    expect(parseMonths(hint('months', lang))).toBe(10);
  });
  it('balance, passbook, send file', () => {
    expect(hasCmd(hint('balance', lang), 'balance')).toBe(true);
    expect(matchName(hint('passbook', lang), names).best).toBe('Lakshmi');
    expect(hasCmd(hint('sendFile', lang), 'sendfile')).toBe(true);
  });
  it('setup amounts', () => {
    expect(parseNumber(hint('savingsAmt', lang))).toBe(100);
    expect(parseRate(hint('rate', lang))).toBe(0.01);
  });
});

describe('README phrases typed in Latin letters', () => {
  it('Telugu', () => {
    expect(hasCmd('meeting modalu pettu', 'start')).toBe(true);
    expect(hasCmd('unnanu', 'present')).toBe(true);
    expect(hasCmd('raaledu', 'absent')).toBe(true);
    expect(hasCmd('sare', 'yes')).toBe(true);
    expect(hasCmd('tarvati', 'next')).toBe(true);
    expect(hasCmd('meeting mugimpu', 'close')).toBe(true);
    expect(parseUtterance('podupu vanda, vaayida veyyi, vaddi debbai').fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
    expect(parseLoanRequest('naaku padi vela appu kavali, mekala kosam')).toEqual({ amount: 10000, purpose: 'goats' });
    expect(parseMonths('padi nelalu')).toBe(10);
    expect(hasCmd('ivvandi', 'given')).toBe(true);
    expect(hasCmd('file pampu', 'sendfile')).toBe(true);
    expect(parseUtterance('vanda kaadu, rendu vandalu').corrections).toHaveLength(1);
    expect(tokenize('appulu').some((k) => k.t === 'field' && k.f === 'loan')).toBe(true);
  });
  it('Hindi', () => {
    expect(hasCmd('meeting shuru karo', 'start')).toBe(true);
    expect(hasCmd('haazir', 'present')).toBe(true);
    expect(hasCmd('gairhaazir', 'absent')).toBe(true);
    expect(parseLoanRequest('mujhe das hazaar karz chahiye, bakri ke liye')).toEqual({ amount: 10000, purpose: 'goats' });
    expect(parseMonths('das mahine')).toBe(10);
    expect(hasCmd('de do', 'given')).toBe(true);
    expect(hasCmd('mera balance kitna hai', 'balance')).toBe(true);
    expect(hasCmd('file bhejo', 'sendfile')).toBe(true);
    expect(hasCmd('haan', 'yes')).toBe(true);
    expect(hasCmd('agla', 'next')).toBe(true);
    expect(hasCmd('meeting khatam', 'close')).toBe(true);
    expect(parseUtterance('bachat sau, kisht hazaar, byaaj sattar').fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
  });
  it('English', () => {
    expect(hasCmd('start meeting', 'start')).toBe(true);
    expect(hasCmd('present', 'present')).toBe(true);
    expect(hasCmd('absent', 'absent')).toBe(true);
    expect(hasCmd('yes', 'yes')).toBe(true);
    expect(hasCmd('close meeting', 'close')).toBe(true);
    expect(parseUtterance('savings 100 instalment 1000 interest 70').fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
    expect(parseUtterance('savings hundred instalment thousand interest seventy').fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
  });
});
