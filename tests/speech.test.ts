import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickVoice, joinFinals, voiceLang, voiceLangs, hasVoice, voiceState, onVoicesChanged, speechIn, speak, speechIdle, SILENCE_MS, quietTake, roomFloor, NOISY_FLOOR, setSimulated } from '../src/speech';
import { resetSarvam } from '../src/sarvam';
import { amountWords, spoken } from '../src/speechtest/numwords';
import { say, shortfalls } from '../src/i18n';

describe('joining recogniser results', () => {
  it('one result keeps all its guesses', () => {
    expect(joinFinals([['a b', 'a c']])).toEqual(['a b', 'a c']);
  });
  it('earlier results are kept in front of the last guesses', () => {
    expect(joinFinals([['podupu vanda'], ['vaayida veyyi', 'vaayida veyyi x']])).toEqual(['podupu vanda , vaayida veyyi', 'podupu vanda , vaayida veyyi x']);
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

  it('waits 2.5 seconds of quiet after the last words', () => {
    expect(SILENCE_MS).toBe(2500);
    setup();
    heard();
    vi.advanceTimersByTime(2400);
    expect(rec.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(rec.stop).toHaveBeenCalled();
  });

  it('ignores events from a recogniser that was already stopped', () => {
    const onResult = vi.fn();
    vi.useFakeTimers();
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
    class Rec { stop = vi.fn(); abort = vi.fn(); start = vi.fn(); constructor() { rec = this; } }
    vi.stubGlobal('window', { webkitSpeechRecognition: Rec, setTimeout, speechSynthesis: undefined });
    const events: string[] = [];
    speechIn.start('en', { onSending: () => events.push('sending'), onResult: () => events.push('result'), onError: () => events.push('error'), onEnd: () => events.push('end') });
    return events;
  };
  it('reports Sending while the captured audio waits for final recognition, once per take', () => {
    const events = setup(); rec.onaudioend(); rec.onaudioend();
    expect(events).toEqual(['sending']);
    rec.onresult({ results: [Object.assign([{ transcript: 'savings 100' }], { isFinal: true })] }); rec.onend();
    expect(events).toEqual(['sending', 'result', 'end']);
  });
  it('reports Sending when a silence timer ends capture, and finishes a miss once', () => {
    const events = setup(); vi.advanceTimersByTime(8100);
    expect(rec.stop).toHaveBeenCalledTimes(1); expect(events).toEqual(['sending']);
    rec.onend(); rec.onend(); expect(events).toEqual(['sending', 'error', 'end']);
  });
  it('ignores late Sending and final-result events from a cancelled take', () => {
    const events = setup(), old = rec; speechIn.stop();
    old.onaudioend(); old.onend(); expect(events).toEqual([]);
  });

  it('finishes a take with final words even when the native end event never arrives', () => {
    const events = setup(); rec.onaudioend();
    rec.onresult({ results: [Object.assign([{ transcript: 'savings 100' }], { isFinal: true })] });
    vi.advanceTimersByTime(4900); expect(events).toEqual(['sending']);
    vi.advanceTimersByTime(200); expect(events).toEqual(['sending', 'result', 'end']); expect(rec.abort).toHaveBeenCalledTimes(1);
    rec.onend(); expect(events).toEqual(['sending', 'result', 'end']); expect(speechIn.listening).toBe(false);
  });

  it.each(['audioend', 'capture cap'])('offers a retry after %s when there are no final words and no end event', (path) => {
    const events = setup();
    if (path === 'audioend') rec.onaudioend(); else vi.advanceTimersByTime(8100);
    vi.advanceTimersByTime(5100);
    expect(events).toEqual(['sending', 'error', 'end']); expect(rec.abort).toHaveBeenCalledTimes(1); expect(speechIn.listening).toBe(false);
  });

  it('does not let the pending final-result timer cancel a newer listen', () => {
    const events = setup(); rec.onaudioend(); speechIn.stop();
    const next = vi.fn(); speechIn.start('en', { onResult() {}, onError: next, onEnd() {} });
    vi.advanceTimersByTime(5100); expect(events).toEqual(['sending']); expect(next).not.toHaveBeenCalled(); expect(speechIn.listening).toBe(true);
  });

  it('offers a retry if the native stop method throws', () => {
    const events = setup(); rec.stop.mockImplementation(() => { throw new Error('already stopped'); });
    expect(() => vi.advanceTimersByTime(8100)).not.toThrow(); expect(events).toEqual(['sending', 'error', 'end']); expect(speechIn.listening).toBe(false);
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
    vi.useFakeTimers();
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
    vi.useFakeTimers();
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
    vi.useFakeTimers();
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
    vi.useFakeTimers();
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
  it('falls back to a local voice, then the same language in another country', () => {
    expect(pickVoice([v('Local', 'te-IN'), v('Other', 'te-US')], 'te')?.name).toBe('Local');
    expect(pickVoice([v('Neural', 'en-US'), v('Plain', 'en-GB')], 'en')?.name).toBe('Neural');
    expect(pickVoice([v('Plain', 'hi-IN')], 'te')).toBeUndefined();
  });
});

describe('soft voice or loud room on a recording', () => {
  it('measures uncapped background levels separately from a loud word at the tap', () => {
    expect(roomFloor([])).toBe(0);
    expect(roomFloor([0.2, 0.2, ...Array(20).fill(0.005)])).toBe(0.005);
    expect(quietTake(roomFloor(Array(20).fill(0.06)), 0.2)).toBe('noisy');
  });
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
    expect(say.retry('noisy').te).toBe('కొంచెం ఫోన్ దగ్గరగా మాట్లాడండి');
    expect(say.retry('noisy').hi).toBe('थोड़ा पास आकर बोलिए');
  });
});

describe('recorder capture failures', () => {
  afterEach(() => { speechIn.stop(); resetSarvam(null); setSimulated(false); vi.useRealTimers(); vi.unstubAllGlobals(); });
  it.each(['stop throws', 'no stop event', 'device error'])('releases capture and offers a retry after %s', async (failure) => {
    vi.useFakeTimers(); resetSarvam({ sarvam: true, voices: [] }); setSimulated(false);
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
    vi.useFakeTimers(); resetSarvam({ sarvam: true, voices: [] }); setSimulated(false);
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
    expect(r.close).toHaveBeenCalled(); expect(r.stopTrack).toHaveBeenCalled();
  });
  it('does not call a loud opening word a noisy room after quiet frames arrive', async () => {
    const r = await record((ms) => ms < 800 ? 0.12 : 0.005);
    expect(r.onQuiet).not.toHaveBeenCalled();
    expect(r.onError).toHaveBeenCalledWith('no-speech');
    expect(r.stopTrack).toHaveBeenCalled();
  });
});
