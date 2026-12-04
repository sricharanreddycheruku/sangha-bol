import { describe, expect, it } from 'vitest';
import { hasCmd, matchName, parseLoanRequest, parseMonths, parseUtterance, voiceAsk } from '../src/parser';
import { helpKeys, helpPhrases, helpSay } from '../src/app/help';
import type { HintKey } from '../src/i18n';
import type { Screen } from '../src/app/ctx';
import type { Lang } from '../src/ledger';
import { RATES, SPEECH_RATE, getRate, slowDown, setRate } from '../src/speech';

const corpus = import.meta.glob('./corpus/*.json', { eager: true, import: 'default' }) as Record<string, { say: string }[]>;
const LANGS: Lang[] = ['te', 'hi', 'en'];
const SCREENS: Screen[] = ['home', 'rollcall', 'turn', 'loan', 'close', 'records'];

// what each spoken example must do in its own step
const works: Partial<Record<HintKey, (x: string) => boolean>> = {
  start: (x) => hasCmd(x, 'start'),
  balance: (x) => hasCmd(x, 'balance'),
  roll: (x) => { const [p, a] = x.split(', '); return hasCmd(p, 'present') && hasCmd(a, 'absent'); },
  next: (x) => hasCmd(x, 'next'),
  turn: (x) => Object.keys(parseUtterance(x).fields).length === 3,
  yes: (x) => hasCmd(x, 'yes'),
  loanAsk: (x) => parseLoanRequest(x).amount === 10000,
  months: (x) => parseMonths(x) === 10,
  give: (x) => hasCmd(x, 'given'),
  close: (x) => hasCmd(x, 'close'),
  passbook: (x) => matchName(x, ['Lakshmi', 'Padma']).best === 'Lakshmi',
  sendFile: (x) => hasCmd(x, 'sendfile'),
};

describe.each(LANGS)('spoken help in %s', (lang) => {
  it.each(SCREENS)('every phrase said on %s works in that step', (screen) => {
    const said = helpPhrases(screen, lang);
    helpKeys(screen).forEach((k, i) => expect(works[k]!(said[i]), `${k}: ${said[i]}`).toBe(true));
    expect(voiceAsk(said.at(-1)!)).toBe('slower');
    expect(helpSay(screen)[lang]).toContain(said[0]);
  });
});

describe('"slower" and "help" by voice', () => {
  it('knows the words in te, hi, en and Latin letters', () => {
    for (const x of ['slower', 'Slow down.', 'నెమ్మదిగా చెప్పండి', 'nemmadiga', 'धीरे बोलिए', 'dheere bolo']) expect(voiceAsk(x), x).toBe('slower');
    for (const x of ['help', 'What can I say?', 'ఏమి చెప్పాలి', 'emi cheppali', 'मदद', 'madad']) expect(voiceAsk(x), x).toBe('help');
  });
  it('never takes a corpus phrase for one of them', () => {
    const hits = Object.values(corpus).flat().filter((x) => voiceAsk(x.say)).map((x) => x.say);
    expect(hits).toEqual([]);
  });
  it('steps the speed down and stays at the slowest', () => {
    const store: Record<string, string> = {};
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
    setRate(SPEECH_RATE);
    expect(slowDown()).toBe(RATES[1]);
    expect(slowDown()).toBe(RATES[2]);
    expect(slowDown()).toBe(RATES[2]);
    expect(getRate()).toBe(RATES[2]);
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
});
