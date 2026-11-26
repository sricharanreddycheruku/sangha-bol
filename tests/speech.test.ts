import { afterEach, describe, expect, it, vi } from 'vitest';
import { joinFinals, voiceLang, voiceLangs, hasVoice, voiceState, onVoicesChanged, speechIn } from '../src/speech';
import { amountWords, spoken } from '../src/speechtest/numwords';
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

describe('amounts as words', () => {
  it('Telugu', () => {
    expect(amountWords(250, 'te')).toBe('రెండు వందల యాభై');
    expect(amountWords(150, 'te')).toBe('నూట యాభై');
    expect(amountWords(100, 'te')).toBe('వంద');
    expect(amountWords(1000, 'te')).toBe('వెయ్యి');
    expect(amountWords(2500, 'te')).toBe('రెండు వేల ఐదు వందలు');
    expect(amountWords(10000, 'te')).toBe('పది వేలు');
    expect(amountWords(100000, 'te')).toBe('లక్ష');
    expect(amountWords(0, 'te')).toBe('సున్నా');
  });
  it('Hindi', () => {
    expect(amountWords(250, 'hi')).toBe('दो सौ पचास');
    expect(amountWords(1500, 'hi')).toBe('एक हज़ार पाँच सौ');
    expect(amountWords(35, 'hi')).toBe('पैंतीस');
    expect(amountWords(200000, 'hi')).toBe('दो लाख');
  });
  it('English and out-of-range amounts stay as digits', () => {
    expect(amountWords(250, 'en')).toBe('250');
    expect(amountWords(12.5, 'te')).toBe('12.5');
    expect(amountWords(10_000_000, 'hi')).toBe('10000000');
  });
  it('every number in a sentence, commas included', () => {
    expect(spoken('Padma, savings 50, instalment 1,000.', 'hi')).toBe('Padma, savings पचास, instalment एक हज़ार.');
    expect(spoken('savings 50', 'en')).toBe('savings 50');
  });
  it('spoken words read back to the same number', async () => {
    const { parseNumber } = await import('../src/parser');
    for (const n of [5, 19, 20, 35, 70, 99, 100, 150, 250, 1000, 1500, 2500, 10000, 12500, 100000]) {
      expect(parseNumber(amountWords(n, 'te'))).toBe(n);
      expect(parseNumber(amountWords(n, 'hi'))).toBe(n);
    }
  });
  it('the written read-back keeps its digits', () => {
    const r = say.readBack('Padma', { savings: 100, principal: 250, interest: 70, fine: 0 }, { savings: 100, instalment: 250, interest: 70, fine: 0 });
    expect(r.te).toMatch(/250/);
  });
});

describe('voices', () => {
  const voices = (...langs: string[]) => vi.stubGlobal('window', { speechSynthesis: { getVoices: () => langs.map((lang) => ({ lang })) } });
  afterEach(() => vi.unstubAllGlobals());
  it('lists what the phone can speak', () => {
    voices('en-IN', 'hi_IN');
    expect(voiceLangs()).toEqual(['hi', 'en']);
  });
  it('falls back from Telugu to Hindi, then English', () => {
    voices('te-IN', 'hi-IN', 'en-US');
    expect(voiceLang('te')).toBe('te');
    voices('hi-IN', 'en-US');
    expect(voiceLang('te')).toBe('hi');
    voices('en-US');
    expect(voiceLang('te')).toBe('en');
    expect(voiceLang('hi')).toBe('en');
  });
  it('voices not loaded yet: keep the chosen language but do not claim a voice exists', () => {
    voices();
    expect(voiceLang('te')).toBe('te');
    expect(voiceState('te')).toBe('unknown');
    expect(hasVoice('te')).toBe(false);
  });
  it('no Telugu voice is reported', () => {
    voices('en-US');
    expect(hasVoice('te')).toBe(false);
  });
});

describe('voice list that loads late', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const lateSynth = () => {
    const list: { lang: string }[] = [];
    const handlers: (() => void)[] = [];
    const synth = { getVoices: () => list, addEventListener: (_: string, f: () => void) => handlers.push(f) };
    vi.stubGlobal('window', { speechSynthesis: synth });
    return { list, fire: () => handlers.forEach((f) => f()) };
  };

  it('is unknown while empty, then answers after voiceschanged', () => {
    vi.useFakeTimers();
    const s = lateSynth();
    const seen = vi.fn();
    onVoicesChanged(seen);
    expect(voiceState('te')).toBe('unknown');
    s.list.push({ lang: 'en-US' });
    s.fire();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(voiceState('te')).toBe('no');
    expect(voiceState('en')).toBe('yes');
    s.list.push({ lang: 'te-IN' });
    s.fire();
    expect(hasVoice('te')).toBe(true);
  });

  it('settles on "no voices" if the list stays empty', () => {
    vi.useFakeTimers();
    lateSynth();
    const seen = vi.fn();
    onVoicesChanged(seen);
    expect(voiceState('en')).toBe('unknown');
    vi.advanceTimersByTime(3500);
    expect(seen).toHaveBeenCalled();
    expect(voiceState('en')).toBe('no');
    expect(hasVoice('en')).toBe(false);
  });

  it('stops calling a listener that was removed', () => {
    vi.useFakeTimers();
    const s = lateSynth();
    const seen = vi.fn();
    const off = onVoicesChanged(seen);
    off();
    s.fire();
    expect(seen).not.toHaveBeenCalled();
  });
});

describe('listening cap', () => {
  let rec: any;
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); speechIn.stop(); });
  const setup = () => {
    vi.useFakeTimers();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {} });
  };
  const heard = () => rec.onresult({ results: [Object.assign([{ transcript: 'padi vela' }], { isFinal: false })] });

  it('ends after 8 seconds of nothing', () => {
    setup();
    vi.advanceTimersByTime(7900);
    expect(rec.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(rec.stop).toHaveBeenCalled();
  });

  it('keeps listening while words keep arriving', () => {
    setup();
    for (let t = 0; t < 12; t++) { heard(); vi.advanceTimersByTime(1000); }
    expect(rec.stop).not.toHaveBeenCalled();
  });

  it('stops at the hard maximum even if words keep arriving', () => {
    setup();
    for (let t = 0; t < 29; t++) { heard(); vi.advanceTimersByTime(1000); }
    expect(rec.stop).not.toHaveBeenCalled();
    for (let t = 0; t < 3; t++) { heard(); vi.advanceTimersByTime(1000); }
    expect(rec.stop).toHaveBeenCalled();
  });
});
