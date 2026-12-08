import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSarvam } from '../src/sarvam';
import { pickVoice, joinFinals, voiceLang, voiceLangs, hasVoice, voiceState, onVoicesChanged, speechIn, speak, speechIdle, SILENCE_MS, QUICK_SILENCE_MS, quietTake, NOISY_FLOOR, roomLevel, tone, TONE_GAP_MS, finalSilence, ANSWER_SILENCE_MS, ANSWERS_SILENCE_MS, FINAL_SILENCE_MS, sentencePieces, setSimulated, noticeDue, voiced, isEcho, ECHO_MS, VOICED_MS, dropMic, latinUnheard, LATIN_MISS_LIMIT, levelBars, onMicLevel, NOISY_FLOOR as LOUD, micBuzz } from '../src/speech';
import { afterEach as afterEachMic } from 'vitest';
afterEachMic(() => dropMic());
import { hasCmd } from '../src/parser';
import { amountWords, spoken } from '../src/speechtest/numwords';
import { say, shortfalls } from '../src/i18n';

// speech.ts times its windows with performance.now(), so the fake clock covers it as well as Date
const fakeTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'Date', 'performance'] });

describe('joining recogniser results', () => {
  it('one result keeps all its guesses', () => {
    expect(joinFinals([['a b', 'a c']])).toEqual(['a b', 'a c']);
  });
  it('earlier results are kept in front of the last guesses', () => {
    expect(joinFinals([['podupu vanda'], ['vaayida veyyi', 'vaayida veyyi x']])).toEqual(['podupu vanda , vaayida veyyi', 'podupu vanda , vaayida veyyi x']);
  });
  it('nothing heard', () => { expect(joinFinals([])).toEqual([]); });
  it('the same final given twice, as Chrome on Android can, counts once', () => {
    expect(joinFinals([['100'], ['100']])).toEqual(['100']);
    expect(joinFinals([['పొదుపు వంద'], ['పొదుపు వంద', 'పొదుపు వందా']])).toEqual(['పొదుపు వంద', 'పొదుపు వందా']);
    expect(joinFinals([['बचत सौ रुपये'], ['बचत सौ रुपये.']])).toEqual(['बचत सौ रुपये.']);
  });
  it('a final that grows the one before replaces it, with its own guesses', () => {
    expect(joinFinals([['savings'], ['savings 100'], ['savings 100 instalment 500', 'savings 100 instalment 50']]))
      .toEqual(['savings 100 instalment 500', 'savings 100 instalment 50']);
    expect(joinFinals([['podupu 200'], ['podupu 200 vaayida 500']])).toEqual(['podupu 200 vaayida 500']);
    expect(joinFinals([['बचत दो सौ'], ['बचत दो सौ किस्त पांच सौ']])).toEqual(['बचत दो सौ किस्त पांच सौ']);
  });
  it('a shorter copy of the final before is dropped', () => {
    expect(joinFinals([['podupu 200 vaayida 500'], ['podupu 200']])).toEqual(['podupu 200 vaayida 500']);
  });
  it('different words after a pause are kept, and a word count is not taken for a prefix of a number', () => {
    expect(joinFinals([['Lakshmi'], ['Padma'], ['Padma']])).toEqual(['Lakshmi , Padma']);
    expect(joinFinals([['100'], ['1000']])).toEqual(['100 , 1000']);
    expect(joinFinals([['లక్ష్మి'], ['పద్మ']])).toEqual(['లక్ష్మి , పద్మ']);
  });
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
  it('never swaps the language by itself: another one only when chosen', () => {
    voices('te-IN', 'hi-IN', 'en-US');
    expect(voiceLang('te')).toBe('te');
    voices('hi-IN', 'en-US');
    expect(voiceLang('te')).toBeNull();
    expect(voiceLang('te', 'hi')).toBe('hi');
    voices('en-US');
    expect(voiceLang('te')).toBeNull();
    expect(voiceLang('hi')).toBeNull();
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
    fakeTimers();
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
    fakeTimers();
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
    fakeTimers();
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
  // a take that ends in a test must not mark the voice notice as seen for later tests
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); speechIn.stop(); });
  const setup = () => {
    fakeTimers();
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

  it('waits 1.6 seconds of quiet after the last words', () => {
    expect(SILENCE_MS).toBe(1600);
    setup();
    heard();
    vi.advanceTimersByTime(1500);
    expect(rec.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(rec.stop).toHaveBeenCalled();
  });

  it('sends a final "yes" or "no" alone after a short pause', () => {
    setup();
    rec.onresult({ results: [Object.assign([{ transcript: 'సరే' }], { isFinal: true })] });
    vi.advanceTimersByTime(QUICK_SILENCE_MS + 100);
    expect(rec.stop).toHaveBeenCalled();
  });

  it('keeps the long pause for an amount, which may go on to the next field', () => {
    setup();
    rec.onresult({ results: [Object.assign([{ transcript: 'పొదుపు వంద' }], { isFinal: true })] });
    vi.advanceTimersByTime(QUICK_SILENCE_MS + 100);
    expect(rec.stop).not.toHaveBeenCalled();
  });

  it('passes a passbook ask in Latin letters to the screen in Telugu', () => {
    fakeTimers();
    const onResult = vi.fn(), onError = vi.fn();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('te', { onResult, onError, onEnd() {} });
    rec.onresult({ results: [Object.assign([{ transcript: 'Saraswathi passbook' }], { isFinal: true })] });
    rec.onend();
    expect(onError).not.toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledWith(['Saraswathi passbook']);
  });

  it('passes one Latin result in Telugu to the screen and keeps the mic', () => {
    fakeTimers();
    const onResult = vi.fn(), onError = vi.fn();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    for (const said of ['OK', 'meeting modalu pettu', 'hello there']) {
      speechIn.start('te', { onResult, onError, onEnd() {} });
      rec.onresult({ results: [Object.assign([{ transcript: said }], { isFinal: true })] });
      rec.onend();
      expect(onResult).toHaveBeenLastCalledWith([said]);
    }
    expect(onError).not.toHaveBeenCalled();
    expect(hasCmd('meeting modalu pettu', 'start')).toBe(true);
    expect(hasCmd('OK', 'yes')).toBe(true);
  });

  it('says Telugu is not heard only after several Latin results the app cannot use', () => {
    expect(latinUnheard(['pani'], 'te')).toBe(false);
    expect(latinUnheard(['sare'], 'te')).toBe(false);
    expect(latinUnheard(['pani'], 'te')).toBe(false);
    expect(latinUnheard(['hello there'], 'te')).toBe(false);
    expect(latinUnheard(['పొదుపు వంద'], 'te')).toBe(false);
    for (let i = 1; i < LATIN_MISS_LIMIT; i++) expect(latinUnheard(['hello there'], 'hi')).toBe(false);
    expect(latinUnheard(['hello there'], 'hi')).toBe(true);
    expect(latinUnheard(['hello there'], 'en')).toBe(false);
  });

  it('still falls back when the recogniser says the language is not supported', () => {
    fakeTimers();
    const onError = vi.fn();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('te', { onResult() {}, onError, onEnd() {} });
    rec.onerror({ error: 'language-not-supported' });
    expect(onError).toHaveBeenCalledWith('unsupported');
  });

  it('says Sending when the pause ends a session that heard words', () => {
    fakeTimers();
    const onSending = vi.fn();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {}, onSending });
    heard();
    vi.advanceTimersByTime(SILENCE_MS + 100);
    expect(onSending).toHaveBeenCalledTimes(1);
    expect(rec.stop).toHaveBeenCalled();
  });

  it('does not say Sending when nothing was heard', () => {
    fakeTimers();
    const onSending = vi.fn();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {}, onSending });
    vi.advanceTimersByTime(8100);
    expect(rec.stop).toHaveBeenCalled();
    expect(onSending).not.toHaveBeenCalled();
  });

  it('a tap when done sends what was heard at once', () => {
    fakeTimers();
    const onSending = vi.fn();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {}, onSending });
    heard();
    expect(speechIn.done()).toBe(true);
    expect(onSending).toHaveBeenCalledTimes(1);
    expect(rec.stop).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(9000);
    expect(rec.stop).toHaveBeenCalledTimes(1);
  });

  it('a tap before any words were heard sends nothing', () => {
    setup();
    expect(speechIn.done()).toBe(false);
    expect(rec.stop).not.toHaveBeenCalled();
    speechIn.stop();
    expect(speechIn.done()).toBe(false);
  });

  it('going to the background drops the words heard and ends the take', () => {
    fakeTimers();
    const onResult = vi.fn(), onError = vi.fn(), onEnd = vi.fn();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('te', { onResult, onError, onEnd });
    heard();
    speechIn.leave();
    rec.onresult({ results: [Object.assign([{ transcript: 'sare' }], { isFinal: true })] });
    rec.onend();
    expect(rec.abort).toHaveBeenCalled();
    expect(speechIn.listening).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('never opens the mic while the app is in the background', async () => {
    const onError = vi.fn(), onEnd = vi.fn();
    rec = null;
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, speechSynthesis: undefined });
    vi.stubGlobal('document', { visibilityState: 'hidden' });
    speechIn.start('te', { onResult() {}, onError, onEnd });
    await Promise.resolve();
    expect(rec).toBeNull();
    expect(speechIn.listening).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('ignores events from a recogniser that was already stopped', () => {
    const onResult = vi.fn();
    fakeTimers();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('te', { onResult, onError() {}, onEnd() {} });
    const old = rec;
    speechIn.stop();
    old.onresult({ results: [Object.assign([{ transcript: 'sare' }], { isFinal: true })] });
    old.onend();
    expect(onResult).not.toHaveBeenCalled();
  });
});

describe('browser recognition sending state', () => {
  let rec: any;
  afterEach(() => { speechIn.stop(); vi.useRealTimers(); vi.unstubAllGlobals(); });
  const setup = () => {
    vi.useFakeTimers();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout, speechSynthesis: undefined });
    const events: string[] = [];
    speechIn.start('en', { onSending: () => events.push('sending'), onResult: () => events.push('result'), onError: () => events.push('error'), onEnd: () => events.push('end') });
    return events;
  };
  const words = () => rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'savings 100' }], { isFinal: true })] });
  it('ignores late events from a cancelled take', () => {
    const events = setup(), old = rec; speechIn.stop();
    old.onend(); expect(events).toEqual([]);
  });
  it('finishes a take with final words even when the native end event never arrives', () => {
    const events = setup(); words();
    vi.advanceTimersByTime(SILENCE_MS + 10); expect(events).toEqual(['sending']);
    vi.advanceTimersByTime(5100); expect(events).toEqual(['sending', 'result', 'end']); expect(rec.abort).toHaveBeenCalledTimes(1);
    rec.onend(); expect(events).toEqual(['sending', 'result', 'end']); expect(speechIn.listening).toBe(false);
  });
  it('does not let the pending final-result timer cancel a newer listen', () => {
    const events = setup(); words(); vi.advanceTimersByTime(SILENCE_MS + 10); speechIn.stop();
    const next = vi.fn(); speechIn.start('en', { onResult() {}, onError: next, onEnd() {} });
    vi.advanceTimersByTime(5100); expect(events).toEqual(['sending']); expect(next).not.toHaveBeenCalled(); expect(speechIn.listening).toBe(true);
  });
  it('offers a retry if the native stop method throws', () => {
    const events = setup(); rec.stop.mockImplementation(() => { throw new Error('already stopped'); });
    expect(() => vi.advanceTimersByTime(8100)).not.toThrow(); expect(events).toEqual(['error', 'end']); expect(speechIn.listening).toBe(false);
  });
});

describe('recogniser lifecycle', () => {
  let rec: any;
  class Rec {
    onend?: () => void;
    start = vi.fn(); stop = vi.fn();
    abort = vi.fn(() => this.onend?.());
    constructor() { rec = this; }
  }
  const listener = () => ({ onResult: vi.fn(), onError: vi.fn(), onEnd: vi.fn() });
  const setup = () => {
    setSimulated(false); resetSarvam(null);
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout });
  };
  afterEach(() => { speechIn.forcedError = null; speechIn.stop(); vi.unstubAllGlobals(); });

  it('discards final words when abort reports an end synchronously', () => {
    setup(); const l = listener(); speechIn.start('en', l);
    rec.onresult({ results: [Object.assign([{ transcript: 'yes' }], { isFinal: true })] });
    speechIn.stop();
    expect(l.onResult).not.toHaveBeenCalled(); expect(l.onEnd).not.toHaveBeenCalled(); expect(speechIn.listening).toBe(false);
  });

  it('releases the actual recogniser when typed words replace an open microphone', () => {
    setup(); const l = listener(); speechIn.start('en', l); const active = rec;
    expect(speechIn.simulate('savings 200')).toBe(true);
    expect(active.abort).toHaveBeenCalledTimes(1); expect(l.onResult).toHaveBeenCalledTimes(1); expect(l.onResult).toHaveBeenCalledWith(['savings 200']);
    expect(l.onEnd).toHaveBeenCalledTimes(1); expect(speechIn.listening).toBe(false);
  });

  it('does not send a queued error to a newer listen', async () => {
    setup(); const first = listener(), next = listener(); speechIn.forcedError = 'network';
    speechIn.start('en', first); speechIn.forcedError = null; speechIn.start('en', next); await Promise.resolve();
    expect(first.onError).not.toHaveBeenCalled(); expect(next.onError).not.toHaveBeenCalled(); expect(speechIn.listening).toBe(true);
  });

  it('does not let a queued unsupported result cancel a later working recogniser', async () => {
    setup(); (window as any).webkitSpeechRecognition = undefined; const first = listener(), next = listener();
    speechIn.start('en', first); (window as any).webkitSpeechRecognition = Rec; speechIn.start('en', next); await Promise.resolve();
    expect(first.onError).not.toHaveBeenCalled(); expect(next.onError).not.toHaveBeenCalled(); expect(speechIn.listening).toBe(true);
  });

  it('reports a failed recogniser constructor once and releases the listener', () => {
    setup(); (window as any).webkitSpeechRecognition = class { constructor() { throw new Error('unavailable'); } };
    const l = listener(); expect(() => speechIn.start('en', l)).not.toThrow();
    expect(l.onError).toHaveBeenCalledTimes(1); expect(l.onError).toHaveBeenCalledWith('other'); expect(l.onEnd).toHaveBeenCalledTimes(1); expect(speechIn.listening).toBe(false);
  });
});

describe('speech end hook', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const texts = { te: 'a', hi: 'a', en: 'a' };
  const stub = (voices: { lang: string }[]) => {
    const made: any[] = [];
    const synth = { getVoices: () => voices, cancel: vi.fn(), speak: (u: any) => made.push(u), speaking: false, pending: false };
    vi.stubGlobal('window', { speechSynthesis: synth });
    vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; rate = 1; constructor(public text: string) {} });
    return { made, synth };
  };

  it('calls onEnd when the utterance finishes, not before', () => {
    const { made } = stub([{ lang: 'en-US' }]);
    const end = vi.fn();
    speak(texts, 'en', undefined, undefined, end);
    expect(end).not.toHaveBeenCalled();
    made[0].onend();
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('an utterance replaced by a later one never calls its onEnd', () => {
    const { made } = stub([{ lang: 'en-US' }]);
    const first = vi.fn(); const second = vi.fn();
    speak(texts, 'en', undefined, undefined, first);
    speak(texts, 'en', undefined, undefined, second);
    made[0].onerror({ error: 'interrupted' });
    expect(first).not.toHaveBeenCalled();
    made[1].onend();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('with no voice list it still waits for the utterance, then ends once by the timer', () => {
    fakeTimers();
    const { made } = stub([]);
    const end = vi.fn();
    speak(texts, 'en', undefined, undefined, end);
    vi.advanceTimersByTime(5);
    expect(end).not.toHaveBeenCalled();
    expect(typeof made[0].onend).toBe('function');
    vi.advanceTimersByTime(1000);
    expect(end).toHaveBeenCalledTimes(1);
    made[0].onend();
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('a slow voice still speaking past the estimate is not cut short by the timer', () => {
    fakeTimers();
    const { made, synth } = stub([{ lang: 'en-US' }]);
    const end = vi.fn();
    speak(texts, 'en', undefined, undefined, end);
    synth.speaking = true;
    vi.advanceTimersByTime(3000);
    expect(end).not.toHaveBeenCalled();
    synth.speaking = false;
    made[0].onend();
    expect(end).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(25000);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('if the phone never stops saying it is speaking, the timer ends once by 20 s', () => {
    fakeTimers();
    const { synth } = stub([]);
    const end = vi.fn();
    speak(texts, 'en', undefined, undefined, end);
    synth.speaking = true;
    vi.advanceTimersByTime(19000);
    expect(end).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('without any speech synthesis it ends right away', () => {
    fakeTimers();
    vi.stubGlobal('window', {});
    const end = vi.fn();
    speak(texts, 'en', undefined, undefined, end);
    vi.advanceTimersByTime(5);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('idle means nothing speaking or queued', () => {
    const { synth } = stub([{ lang: 'en-US' }]);
    expect(speechIdle()).toBe(true);
    synth.speaking = true;
    expect(speechIdle()).toBe(false);
  });
});


describe('voice choice', () => {
  const v = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;
  it('prefers natural, online and Google voices of the language', () => {
    const list = [v('Microsoft Heera', 'te-IN'), v('Microsoft Shruti Online (Natural) - Telugu (India)', 'te-IN'), v('Google తెలుగు', 'te-IN')];
    expect(pickVoice(list, 'te')?.name).toContain('Natural');
    expect(pickVoice([list[0], list[2]], 'te')?.name).toBe('Google తెలుగు');
  });
  it('picks Edge online Telugu voices over the local ones', () => {
    const edge = [v('Microsoft Heera - English (India)', 'en-IN'), v('Microsoft Chitra - Telugu (India)', 'te-IN'),
      v('Microsoft Mohan Online (Natural) - Telugu (India)', 'te-IN'), v('Microsoft Shruti Online (Natural) - Telugu (India)', 'te-IN')];
    expect(pickVoice(edge, 'te')?.name).toBe('Microsoft Mohan Online (Natural) - Telugu (India)');
    expect(pickVoice([edge[0], edge[1], edge[3]], 'te')?.name).toBe('Microsoft Shruti Online (Natural) - Telugu (India)');
    expect(pickVoice([v('Microsoft Shruti Online (Natural) - Telugu (India)', 'te_IN'), edge[1]], 'te')?.name).toContain('Shruti');
    expect(pickVoice(edge, 'en')?.name).toBe('Microsoft Heera - English (India)');
  });
  it('falls back to a local voice, then the same language in another country', () => {
    expect(pickVoice([v('Local', 'te-IN'), v('Other', 'te-US')], 'te')?.name).toBe('Local');
    expect(pickVoice([v('Neural', 'en-US'), v('Plain', 'en-GB')], 'en')?.name).toBe('Neural');
    expect(pickVoice([v('Plain', 'hi-IN')], 'te')).toBeUndefined();
  });
});

describe('soft voice or loud room on a recording', () => {
  it('a voice well over a quiet room is fine', () => {
    expect(quietTake(0.005, 0.12)).toBe('ok');
    expect(quietTake(0.01, 0.05)).toBe('ok');
  });
  it('speech that was heard but stayed soft asks to come closer', () => {
    expect(quietTake(0.005, 0.02)).toBe('quiet');
    expect(quietTake(0.02, 0.06)).toBe('quiet');
  });
  it('a loud room asks to come closer, heard or not', () => {
    expect(quietTake(NOISY_FLOOR, 0.3)).toBe('noisy');
    expect(quietTake(0.06, 0.01)).toBe('noisy');
  });
  it('nothing over the room level is not a soft voice', () => {
    expect(quietTake(0.005, 0.01)).toBe('ok');
    expect(quietTake(0, 0)).toBe('ok');
  });
  it('the spoken answer after a miss follows the level', () => {
    expect(say.retry('ok')).toEqual(say.again());
    expect(say.retry('quiet').en).toBe('Please come closer to the phone');
    expect(say.retry('quiet').te).toBe('కొంచెం ఫోన్ దగ్గరగా మాట్లాడండి');
    expect(say.retry('noisy').te).toBe('ఒక్కరే చెప్పండి, ఫోన్ దగ్గరగా');
    expect(say.retry('noisy').hi).toBe('एक-एक करके बोलिए, फ़ोन के पास');
  });
});

describe('room level measured over the whole take', () => {
  it('is the quietest tenth, so words do not count as room noise', () => {
    const speech = [...Array(10).fill(0.003), ...Array(40).fill(0.3)];
    expect(roomLevel(speech)).toBeCloseTo(0.003);
    expect(roomLevel([])).toBe(0);
  });
  it('a loud fan heard between words makes the take noisy even when the start was quiet', () => {
    // levels from a headless run with a loud fan behind noise suppression: tenth 0.039, middle 0.049
    const fan = [...Array(10).fill(0.039), ...Array(40).fill(0.049)];
    expect(quietTake(0.005, 0.28, roomLevel(fan))).toBe('noisy');
  });
  it('a quiet room or a moderate fan is not noisy', () => {
    expect(quietTake(0, 0.33, roomLevel([...Array(10).fill(0.0036), ...Array(40).fill(0.32)]))).toBe('ok');
    expect(quietTake(0.02, 0.08, 0.005)).toBe('ok');
  });
});

// one fake Web Audio for every test here, since the app keeps a single context for its tones
const played: { hz: number; started: boolean }[] = [];
let broken = false;
class FakeAudio {
  state = 'running'; currentTime = 0; destination = {};
  resume() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
  createGain() { const n = () => {}; return { gain: { setValueAtTime: n, linearRampToValueAtTime: n }, connect: (x: unknown) => x }; }
  createOscillator() {
    if (broken) throw new Error('blocked');
    const o = { frequency: { value: 0 }, connect: (x: unknown) => x, start() { played.push({ hz: o.frequency.value, started: true }); }, stop() {} };
    return o;
  }
}

describe('mic tones', () => {
  let rec: any;
  const synth = (speaking: boolean) => ({ cancel() {}, speaking, pending: false, getVoices: () => [] });
  const setup = (speaking = false) => {
    fakeTimers();
    played.length = 0;
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: synth(speaking) });
    vi.stubGlobal('AudioContext', FakeAudio);
  };
  afterEach(() => { speechIn.stop(); setSimulated(false); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('one high tone when the mic opens, one low tone when it closes', () => {
    setup();
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {} });
    expect(played.map((p) => p.hz)).toEqual([880]);
    rec.onend();
    expect(played.map((p) => p.hz)).toEqual([880, 520]);
    speechIn.stop();
    expect(played).toHaveLength(2);
  });

  it('the recogniser starts at once, with the open tone alongside, so no first words are lost', () => {
    setup();
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {} });
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(played.map((p) => p.hz)).toEqual([880]);
  });

  it('the listening signal comes at the browser audio start, or at once when the browser has no such event', () => {
    setup();
    const onOpen = vi.fn();
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {}, onOpen });
    expect(onOpen).toHaveBeenCalledTimes(1);
    speechIn.stop();
    class Evented { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); onaudiostart: any = null; constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Evented, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: synth(false) });
    const late = vi.fn();
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {}, onOpen: late });
    expect(late).not.toHaveBeenCalled();
    rec.onaudiostart();
    rec.onaudiostart();
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('a complete attendance answer ends sooner than a long one, and a part-heard one waits the full time', () => {
    expect(finalSilence('Lakshmi present')).toBe(ANSWER_SILENCE_MS);
    expect(finalSilence('Lakshmi present Padma absent')).toBe(ANSWERS_SILENCE_MS);
    expect(finalSilence('savings hundred')).toBe(FINAL_SILENCE_MS);
    expect(ANSWER_SILENCE_MS).toBeLessThan(ANSWERS_SILENCE_MS);
    expect(ANSWERS_SILENCE_MS).toBeLessThan(SILENCE_MS);
  });

  it('a long text goes as sentence pieces, a short one whole', () => {
    expect(sentencePieces('Padma garu?')).toEqual(['Padma garu?']);
    const long = Array.from({ length: 12 }, (_, i) => `This is sentence number ${i} of the long reading.`).join(' ');
    const pieces = sentencePieces(long);
    expect(pieces.length).toBeGreaterThan(2);
    expect(pieces.join(' ')).toBe(long);
    expect(pieces.every((x) => x.length <= 200)).toBe(true);
  });

  it('silent in the sample meeting and with typed speech', () => {
    setup();
    vi.stubGlobal('location', { search: '?play' });
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {} });
    rec.onend();
    vi.stubGlobal('location', { search: '?lang=te&sim' });
    expect(tone('open')).toBe(false);
    vi.stubGlobal('location', { search: '' });
    setSimulated(true);
    expect(tone('open')).toBe(false);
    expect(played).toHaveLength(0);
    // with no tone the recogniser starts at once
    setSimulated(false);
    expect(rec.start).toHaveBeenCalled();
  });

  it('silent while the app itself is speaking', () => {
    setup(true);
    expect(tone('open')).toBe(false);
    expect(tone('close')).toBe(false);
    expect(played).toHaveLength(0);
  });

  it('no Web Audio: no tone, no error, the mic still opens', () => {
    setup();
    vi.stubGlobal('AudioContext', undefined);
    expect(tone('open')).toBe(false);
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {} });
    expect(rec.start).toHaveBeenCalledTimes(1);
    vi.stubGlobal('AudioContext', FakeAudio);
    broken = true;
    expect(tone('close')).toBe(false);
    broken = false;
    expect(played).toHaveLength(0);
  });
});

describe('voice notice and the recorder path', () => {
  let level = 0.001;
  const store = new Map<string, string>();
  const tones = () => played.map((p) => p.hz);
  let mr: any;
  let frozen = false;
  // a meter clock that stands still for a while: held is where it stopped, lost the time it lost
  let held = -1, lost = 0;
  class FakeCtx extends FakeAudio {
    constructor() { super(); Object.defineProperty(this, 'currentTime', { get: () => (frozen ? 0 : held >= 0 ? held : (Date.now() - lost) / 1000) }); }
    createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData: (b: Float32Array) => b.fill(level) }; }
    createMediaStreamSource() { return { connect() {} }; }
  }
  class FakeRecorder {
    static isTypeSupported = () => true;
    state = 'inactive'; mimeType = 'audio/webm'; ondataavailable: any; onstop: any;
    started = 0;
    constructor() { mr = this; }
    start() { this.state = 'recording'; this.started++; }
    stop() { if (this.state === 'inactive') return; this.state = 'inactive'; this.ondataavailable({ data: new Blob(['x']) }); this.onstop(); }
  }
  const setup = (search = '') => {
    fakeTimers();
    level = 0.001; frozen = false; held = -1; lost = 0; store.clear(); played.length = 0; mr = null;
    resetSarvam({ sarvam: true, voices: [] });
    vi.stubGlobal('location', { search });
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } });
    vi.stubGlobal('AudioContext', FakeCtx);
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    vi.stubGlobal('navigator', { userAgent: 'test', mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop() {} }] }) } });
    vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, json: () => Promise.resolve({ transcript: 'podupu 200' }) }));
    vi.stubGlobal('window', { AudioContext: FakeCtx, setTimeout, setInterval, speechSynthesis: { cancel() {}, speaking: false, pending: false, getVoices: () => [] } });
  };
  afterEach(() => { speechIn.stop(); resetSarvam(null); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('is not shown when there is no recogniser and no recorder', () => {
    setup();
    resetSarvam(null);
    expect(noticeDue()).toBe(false);
  });

  it('is shown on the browser recogniser path too, and gone after a take with words', () => {
    setup();
    resetSarvam(null);
    let rec: any;
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout, speechSynthesis: undefined });
    expect(noticeDue()).toBe(true);
    speechIn.start('en', { onResult() {}, onError() {}, onEnd() {} });
    rec.onend();
    expect(noticeDue()).toBe(true);
    speechIn.start('en', { onResult() {}, onError() {}, onEnd() {} });
    rec.onresult({ results: [Object.assign([{ transcript: 'savings 200' }], { isFinal: true })] });
    rec.onend();
    expect(noticeDue()).toBe(false);
  });

  it('is not shown with typed speech', () => {
    setup();
    resetSarvam(null);
    vi.stubGlobal('window', { webkitSpeechRecognition: class {}, setTimeout, speechSynthesis: undefined });
    setSimulated(true);
    expect(noticeDue()).toBe(false);
    setSimulated(false);
  });

  it('is not shown in the sample meeting', () => {
    setup('?play');
    expect(noticeDue()).toBe(false);
  });

  it('is shown until the first take is sent, then remembered', async () => {
    setup();
    expect(noticeDue()).toBe(true);
    const onResult = vi.fn();
    const onOpen = vi.fn();
    speechIn.start('te', { onResult, onError() {}, onEnd() {}, onOpen });
    expect(onOpen).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10);
    // the listening signal comes only once the recorder is really running
    expect(onOpen).toHaveBeenCalledTimes(1);
    // the recording starts at once, with the open tone playing alongside
    expect(tones()).toEqual([880]);
    expect(mr.started).toBe(1);
    expect(noticeDue()).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    level = 0.2;
    await vi.advanceTimersByTimeAsync(600);
    level = 0.001;
    await vi.advanceTimersByTimeAsync(2500);
    expect(onResult).toHaveBeenCalledWith(['podupu 200']);
    expect(tones()).toEqual([880, 520]);
    expect(store.get('sb-voice-notice')).toBe('1');
    expect(noticeDue()).toBe(false);
  });

  it('the heard-something dots are cleared once the take is sent', async () => {
    setup();
    const seen: string[] = [];
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {}, onInterim: (x) => seen.push('i:' + x), onSending: () => seen.push('sending') });
    await vi.advanceTimersByTimeAsync(TONE_GAP_MS + 400);
    level = 0.2;
    await vi.advanceTimersByTimeAsync(600);
    level = 0.001;
    await vi.advanceTimersByTimeAsync(2500);
    expect(seen.slice(-2)).toEqual(['i:', 'sending']);
  });

  it('a take that heard nothing sends no audio and keeps the notice', async () => {
    setup();
    const onError = vi.fn();
    speechIn.start('te', { onResult() {}, onError, onEnd() {} });
    await vi.advanceTimersByTimeAsync(9000);
    expect(onError).toHaveBeenCalledWith('no-speech');
    expect(tones()).toEqual([880, 520]);
    expect(noticeDue()).toBe(true);
  });

  it('a take whose level meter never ran is sent, not taken for silence', async () => {
    setup();
    frozen = true;
    const onResult = vi.fn(), onError = vi.fn();
    speechIn.start('te', { onResult, onError, onEnd() {} });
    await vi.advanceTimersByTimeAsync(9000);
    expect(onError).not.toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledWith(['podupu 200']);
  });

  it('a take whose level meter started late, as after a phone call, is sent, not taken for silence', async () => {
    setup();
    const onResult = vi.fn(), onError = vi.fn();
    speechIn.start('te', { onResult, onError, onEnd() {} });
    await vi.advanceTimersByTimeAsync(TONE_GAP_MS + 100);
    held = Date.now() / 1000;
    const t = Date.now();
    await vi.advanceTimersByTimeAsync(3000);
    lost = Date.now() - t; held = -1;
    await vi.advanceTimersByTimeAsync(6000);
    expect(onError).not.toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledWith(['podupu 200']);
  });

  it('a tap or a knock alone does not start the pause countdown', async () => {
    setup();
    const onSending = vi.fn();
    speechIn.start('te', { onResult() {}, onError() {}, onEnd() {}, onSending });
    await vi.advanceTimersByTimeAsync(TONE_GAP_MS + 600);
    level = 0.2;
    await vi.advanceTimersByTimeAsync(100);
    level = 0.001;
    await vi.advanceTimersByTimeAsync(3000);
    expect(onSending).not.toHaveBeenCalled();
    expect(mr.state).toBe('recording');
    expect(speechIn.done()).toBe(false);
  });

  it('a short answer said right on the beep is heard and sent after the pause, not taken for the room', async () => {
    setup();
    const onResult = vi.fn(), onSending = vi.fn();
    speechIn.start('te', { onResult, onError() {}, onEnd() {}, onSending });
    await vi.advanceTimersByTimeAsync(TONE_GAP_MS);
    level = 0.2;
    await vi.advanceTimersByTimeAsync(350);
    level = 0.001;
    await vi.advanceTimersByTimeAsync(2100);
    expect(onSending).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(['podupu 200']);
  });
});

describe('speech gate', () => {
  it('needs about 250 ms of sound over the line within half a second', () => {
    expect(VOICED_MS).toBe(250);
    expect(voiced([true])).toBe(false);
    expect(voiced([true, false, false, true])).toBe(false);
    expect(voiced([true, true, true])).toBe(true);
    expect(voiced([true, false, true, false, true])).toBe(true);
    expect(voiced([true, true, false, false, false, false, true])).toBe(false);
  });
});

describe('heard text kept on an error', () => {
  let rec: any;
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); speechIn.stop(); });
  const setup = () => {
    fakeTimers();
    const l = { onResult: vi.fn(), onError: vi.fn(), onEnd: vi.fn() };
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('en', l);
    return l;
  };
  const final = (t: string) => rec.onresult({ results: [Object.assign([{ transcript: t }], { isFinal: true })] });

  it('the signal drops after words were heard: those words are still used', () => {
    const l = setup();
    final('savings 200');
    rec.onerror({ error: 'network' });
    rec.onend();
    expect(l.onResult).toHaveBeenCalledWith(['savings 200']);
    expect(l.onError).not.toHaveBeenCalled();
    expect(l.onEnd).toHaveBeenCalledTimes(1);
    expect(rec.abort).toHaveBeenCalled();
  });

  it('nothing heard before the error: the error is reported as before', () => {
    const l = setup();
    rec.onerror({ error: 'network' });
    expect(l.onError).toHaveBeenCalledWith('network');
    expect(l.onResult).not.toHaveBeenCalled();
  });

  it('a refused mic is reported even after words', () => {
    const l = setup();
    final('savings 200');
    rec.onerror({ error: 'not-allowed' });
    expect(l.onError).toHaveBeenCalledWith('not-allowed');
    expect(l.onResult).not.toHaveBeenCalled();
  });
});

describe('echo of the read-back', () => {
  const rb = 'lakshmi savings 100 instalment 500 interest 50 fine 0 is that right'.split(' ');
  it('first words right after the read-back ended are the phone hearing itself', () => {
    expect(isEcho('avunu', rb, ECHO_MS - 100, true)).toBe(true);
    expect(isEcho('savings 100 instalment 500', rb, 300)).toBe(true);
  });
  it('most of the words being the read-back is an echo', () => {
    expect(isEcho('savings 100 instalment 500', rb, 3000)).toBe(true);
  });
  it('a real yes, no or wrong later on is never dropped, even when the question has that word', () => {
    expect(isEcho('right', rb, 1500, true)).toBe(false);
    expect(isEcho('that is right', rb, 1500, true)).toBe(false);
    expect(isEcho('no', rb, 1500, true)).toBe(false);
  });
  it('a new answer is not an echo', () => {
    expect(isEcho('savings 200', rb, 1500)).toBe(false);
    expect(isEcho('podupu 200 vaayida 500', rb, 1500)).toBe(false);
    expect(isEcho('savings 200', rb, -1)).toBe(false);
  });

  let rec: any;
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); speechIn.stop(); });
  const take = (gap: number, heard: string, back = 0, read = { te: 'Lakshmi podupu 100, sare na?', hi: 'Lakshmi bachat 100, theek hai?', en: 'Lakshmi savings 100, is that right?' }) => {
    fakeTimers();
    const made: any[] = [];
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; rate = 1; constructor(public text: string) {} });
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
      speechSynthesis: { getVoices: () => [{ lang: 'en-IN' }], cancel() {}, speak: (u: any) => made.push(u), speaking: false, pending: false } });
    const onResult = vi.fn();
    speak(read, 'en', undefined, undefined, () => {});
    made[0].onend();
    // the phone sets its wall clock back while she answers
    if (back) vi.setSystemTime(Date.now() - back);
    speechIn.start('en', { onResult, onError() {}, onEnd() {} });
    vi.advanceTimersByTime(gap);
    rec.onresult({ results: [Object.assign([{ transcript: heard }], { isFinal: true })] });
    rec.onend();
    expect(onResult).toHaveBeenCalledWith([heard]);
  };
  it('a browser take that repeats the read-back just spoken is flagged once', () => {
    take(1500, 'Lakshmi savings 100');
    expect(speechIn.echoOf('Lakshmi savings 100', false)).toBe(true);
    expect(speechIn.echoOf('Lakshmi savings 100', false)).toBe(false);
  });
  it('a yes said after the read-back is kept; the same yes inside 800 ms is dropped', () => {
    take(1500, 'yes right');
    expect(speechIn.echoOf('yes right', true)).toBe(false);
    take(500, 'yes right');
    expect(speechIn.echoOf('yes right', true)).toBe(true);
  });
  it('a wall clock stepping back 2 s changes neither: the echo is still dropped, the yes still kept', () => {
    take(500, 'yes right', 2000);
    expect(speechIn.echoOf('yes right', true)).toBe(true);
    take(1500, 'yes right', 2000);
    expect(speechIn.echoOf('yes right', true)).toBe(false);
  });
  it('a take after a typed answer or with no read-back before it is never flagged', () => {
    take(1500, 'Lakshmi savings 100');
    speechIn.start('en', { onResult() {}, onError() {}, onEnd() {} });
    rec.onresult({ results: [Object.assign([{ transcript: 'Lakshmi savings 100' }], { isFinal: true })] });
    rec.onend();
    expect(speechIn.echoOf('Lakshmi savings 100', false)).toBe(false);
  });
});

describe('a tap right after the mic opened', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); speechIn.stop(); });
  it('is fresh for 300 ms, so the tap does not close a mic hands-free just opened', () => {
    fakeTimers();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    expect(speechIn.fresh).toBe(false);
    speechIn.start('en', { onResult() {}, onError() {}, onEnd() {} });
    expect(speechIn.fresh).toBe(true);
    vi.advanceTimersByTime(310);
    expect(speechIn.fresh).toBe(false);
    expect(speechIn.listening).toBe(true);
  });
  it('stays not fresh when the wall clock steps back 2 s after the mic opened', () => {
    fakeTimers();
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), speechSynthesis: undefined });
    speechIn.start('en', { onResult() {}, onError() {}, onEnd() {} });
    vi.advanceTimersByTime(310);
    vi.setSystemTime(Date.now() - 2000);
    expect(speechIn.fresh).toBe(false);
  });
});

describe('session ended by Chrome mid-answer', () => {
  let rec: any;
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); speechIn.stop(); });
  const setup = () => {
    fakeTimers();
    const l = { onResult: vi.fn(), onError: vi.fn(), onEnd: vi.fn() };
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id), speechSynthesis: undefined });
    speechIn.start('en', l);
    return l;
  };
  const res = (...r: [string, boolean][]) => rec.onresult({ results: r.map(([t, f]) => Object.assign([{ transcript: t }], { isFinal: f })) });

  it('starts once more while words were still coming, and keeps the words already final', () => {
    const l = setup();
    res(['savings 100', true], ['instal', false]);
    rec.onend();
    expect(rec.start).toHaveBeenCalledTimes(2);
    expect(l.onEnd).not.toHaveBeenCalled();
    res(['instalment 500', true]);
    rec.onend();
    expect(l.onResult).toHaveBeenCalledWith(['savings 100 , instalment 500']);
    expect(l.onEnd).toHaveBeenCalledTimes(1);
  });
  it('starts again only once', () => {
    const l = setup();
    res(['savings', false]); rec.onend();
    res(['savings 100', false]); rec.onend();
    expect(rec.start).toHaveBeenCalledTimes(2);
    expect(l.onEnd).toHaveBeenCalledTimes(1);
  });
  it('never starts again after a final answer, after its own silence end, or long after the last words', () => {
    let l = setup();
    res(['yes', true]); rec.onend();
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(l.onResult).toHaveBeenCalledWith(['yes']);
    l = setup();
    res(['yes', false]); vi.advanceTimersByTime(SILENCE_MS + 10); rec.onend();
    expect(rec.stop).toHaveBeenCalled();
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(l.onEnd).toHaveBeenCalledTimes(1);
    l = setup();
    res(['yes', false]); const t = performance.now(); vi.spyOn(performance, 'now').mockReturnValue(t + SILENCE_MS + 10); rec.onend();
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(l.onEnd).toHaveBeenCalledTimes(1);
  });
});

describe('recorder capture failures', () => {
  afterEach(() => { speechIn.stop(); resetSarvam(null); setSimulated(false); vi.useRealTimers(); vi.unstubAllGlobals(); });
  it.each(['stop throws', 'no stop event', 'device error'])('releases capture and offers a retry after %s', async (failure) => {
    fakeTimers(); resetSarvam({ sarvam: true, voices: [] }); setSimulated(false);
    const began = Date.now(), close = vi.fn(async () => {}), stopTrack = vi.fn(); let recorder: any;
    class Context {
      resume = async () => {}; close = close;
      createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData: (data: Float32Array) => data.fill(Date.now() - began < 1000 ? 0.12 : 0.005) }; }
      createMediaStreamSource() { return { connect() {} }; }
    }
    class Recorder {
      static isTypeSupported() { return true; }
      state = 'inactive'; mimeType = 'audio/webm'; onerror?: () => void; onstop?: () => void;
      constructor() { recorder = this; }
      start() { this.state = 'recording'; }
      stop() { if (failure === 'stop throws') throw new Error('cannot stop'); this.state = 'inactive'; if (failure !== 'no stop event') this.onstop?.(); }
    }
    vi.stubGlobal('AudioContext', Context); vi.stubGlobal('MediaRecorder', Recorder); vi.stubGlobal('window', { AudioContext: Context, setTimeout, setInterval });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }) } });
    const fetch = vi.fn(), onError = vi.fn(), onEnd = vi.fn(), onResult = vi.fn(), onSending = vi.fn(); vi.stubGlobal('fetch', fetch);
    speechIn.start('en', { onResult, onError, onEnd, onSending }); await vi.advanceTimersByTimeAsync(1000);
    if (failure === 'device error') { expect(typeof recorder.onerror).toBe('function'); recorder.onerror(); recorder.onerror(); }
    await vi.advanceTimersByTimeAsync(9000);
    expect(onError).toHaveBeenCalledTimes(1); expect(onError).toHaveBeenCalledWith('other'); expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled(); expect(speechIn.listening).toBe(false);
    expect(stopTrack).toHaveBeenCalledTimes(1); expect(close).toHaveBeenCalledTimes(1);
    expect(onSending).toHaveBeenCalledTimes(failure === 'device error' ? 0 : 1);
  });
});

describe('recorder startup recovery', () => {
  afterEach(() => { speechIn.stop(); resetSarvam(null); setSimulated(false); vi.unstubAllGlobals(); });
  const setup = (failure: string) => {
    resetSarvam({ sarvam: true, voices: [] }); setSimulated(false);
    const close = vi.fn(async () => {}), stopTrack = vi.fn(), browserStart = vi.fn();
    class Context {
      constructor() { if (failure === 'context') throw new Error('no context'); }
      close = close;
      resume() { return failure === 'resume' ? Promise.reject(new Error('suspended')) : Promise.resolve(); }
      createAnalyser() { if (failure === 'analyser') throw new Error('no analyser'); return { fftSize: 1024 }; }
      createMediaStreamSource() { return { connect() {} }; }
    }
    class Recorder {
      static isTypeSupported() { return true; }
      state = 'inactive';
      constructor() { if (failure === 'recorder') throw new Error('no recorder'); }
      start() { if (failure === 'start') throw new Error('cannot record'); this.state = 'recording'; }
      stop() { this.state = 'inactive'; }
    }
    class Browser { start = browserStart; stop() {} abort() {} }
    vi.stubGlobal('AudioContext', Context); vi.stubGlobal('MediaRecorder', Recorder);
    vi.stubGlobal('window', { AudioContext: Context, webkitSpeechRecognition: Browser, setTimeout, setInterval });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => {
      if (failure === 'capture') throw new Error('capture failed');
      if (failure === 'permission') return Promise.reject(new DOMException('denied', 'NotAllowedError'));
      return Promise.resolve({ getTracks: () => [{ stop: stopTrack }] });
    } } });
    return { close, stopTrack, browserStart };
  };

  it.each(['context', 'resume', 'capture', 'recorder', 'analyser', 'start'])('falls back after a %s failure and releases acquired resources', async (failure) => {
    const r = setup(failure), onError = vi.fn(), onEnd = vi.fn();
    expect(() => speechIn.start('en', { onResult() {}, onError, onEnd })).not.toThrow();
    await vi.waitFor(() => expect(r.browserStart).toHaveBeenCalledTimes(1));
    expect(onError).not.toHaveBeenCalled(); expect(onEnd).not.toHaveBeenCalled(); expect(speechIn.listening).toBe(true);
    if (failure !== 'context') expect(r.close).toHaveBeenCalled();
    if (['resume', 'recorder', 'analyser', 'start'].includes(failure)) expect(r.stopTrack).toHaveBeenCalledTimes(1);
  });

  it('reports denied permission once without starting another recogniser', async () => {
    const r = setup('permission'), onError = vi.fn(), onEnd = vi.fn();
    speechIn.start('en', { onResult() {}, onError, onEnd });
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
    expect(onError).toHaveBeenCalledTimes(1); expect(onError).toHaveBeenCalledWith('not-allowed');
    expect(r.browserStart).not.toHaveBeenCalled(); expect(r.close).toHaveBeenCalled(); expect(speechIn.listening).toBe(false);
  });
});

describe('noise measured through the recorder', () => {
  afterEach(() => { speechIn.stop(); resetSarvam(null); setSimulated(false); vi.useRealTimers(); vi.unstubAllGlobals(); });
  const record = async (levelAt: (ms: number) => number) => {
    fakeTimers(); resetSarvam({ sarvam: true, voices: [] }); setSimulated(false);
    const started = Date.now(), close = vi.fn(async () => {}), stopTrack = vi.fn();
    class Context {
      resume = async () => {}; close = close;
      createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData: (b: Float32Array) => b.fill(levelAt(Date.now() - started)) }; }
      createMediaStreamSource() { return { connect() {} }; }
    }
    class Recorder {
      static isTypeSupported() { return true; }
      state = 'inactive'; mimeType = 'audio/webm'; ondataavailable?: (e: { data: Blob }) => void; onstop?: () => void;
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['sample']) }); this.onstop?.(); }
    }
    vi.stubGlobal('AudioContext', Context); vi.stubGlobal('MediaRecorder', Recorder);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }) } });
    vi.stubGlobal('window', { AudioContext: Context, setInterval, setTimeout });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ transcript: '' })));
    const onQuiet = vi.fn(), onError = vi.fn(), onSending = vi.fn();
    speechIn.start('te', { onResult() {}, onEnd() {}, onError, onQuiet, onSending });
    await vi.advanceTimersByTimeAsync(26000);
    return { onQuiet, onError, onSending, close, stopTrack };
  };
  it('can actually report a loud room above the old 0.02 detector cap', async () => {
    const r = await record(() => 0.06);
    expect(r.onQuiet).toHaveBeenCalledWith('noisy');
    expect(r.onSending).toHaveBeenCalledTimes(1);
    expect(r.onError).toHaveBeenCalledWith('no-speech');
    expect(r.close).toHaveBeenCalled(); dropMic(); expect(r.stopTrack).toHaveBeenCalled();
  });
  it('does not call a loud opening word a noisy room after quiet frames arrive', async () => {
    const r = await record((ms) => ms < 800 ? 0.12 : 0.005);
    expect(r.onQuiet).not.toHaveBeenCalled();
    expect(r.onError).toHaveBeenCalledWith('no-speech');
    expect(r.stopTrack).toHaveBeenCalled();
  });
});

describe('mic level bar', () => {
  it('a quiet room lights none or one bar, a voice three or more, the noisy floor three', () => {
    expect(levelBars(0)).toBe(0);
    expect(levelBars(0.003)).toBe(0);
    expect(levelBars(0.012)).toBe(2);
    expect(levelBars(0.03)).toBe(3);
    expect(levelBars(LOUD)).toBe(3);
    expect(levelBars(0.05)).toBe(4);
    expect(levelBars(0.5)).toBe(5);
  });
  it('listeners can be added and removed', () => {
    const off = onMicLevel(() => {});
    expect(typeof off).toBe('function');
    off();
  });
});

describe('mic buzz', () => {
  afterEach(() => { vi.unstubAllGlobals(); setSimulated(false); });
  it('one pulse to open, two to close; none in the sample meeting, typed speech, before a tap or without vibrate', () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal('location', { search: '' });
    vi.stubGlobal('navigator', { vibrate, userActivation: { hasBeenActive: true } });
    expect(micBuzz('open')).toBe(true);
    expect(micBuzz('close')).toBe(true);
    expect(vibrate.mock.calls).toEqual([[30], [[20, 60, 20]]]);
    vi.stubGlobal('location', { search: '?play' });
    expect(micBuzz('open')).toBe(false);
    vi.stubGlobal('location', { search: '' });
    setSimulated(true);
    expect(micBuzz('open')).toBe(false);
    setSimulated(false);
    vi.stubGlobal('navigator', { vibrate, userActivation: { hasBeenActive: false } });
    expect(micBuzz('open')).toBe(false);
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
    expect(micBuzz('open')).toBe(false);
    expect(vibrate).toHaveBeenCalledTimes(2);
  });
});
