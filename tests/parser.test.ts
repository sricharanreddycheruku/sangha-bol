import { describe, expect, it } from 'vitest';
import { chooseAlternative, hasCmd, matchName, parseLoanRequest, parseMonths, parseNumber, parseRate, parseUtterance } from '../src/parser';

describe('numbers', () => {
  it('compressed speech', () => {
    expect(parseNumber('rendu vandala yabhai')).toBe(250);
    expect(parseNumber('padi vela')).toBe(10000);
    expect(parseNumber('రెండు వందల యాభై')).toBe(250);
    expect(parseNumber('పది వేలు')).toBe(10000);
  });
  it('single words and digits', () => {
    expect(parseNumber('vanda')).toBe(100);
    expect(parseNumber('veyyi')).toBe(1000);
    expect(parseNumber('debbai')).toBe(70);
    expect(parseNumber('laksha')).toBe(100000);
    expect(parseNumber('₹1,000')).toBe(1000);
    expect(parseNumber('moodu vela naalugu vandalu')).toBe(3400);
  });
});

describe('Hindi and English numbers', () => {
  it('Hindi and English words', () => {
    expect(parseNumber('do sau pachaas')).toBe(250);
    expect(parseNumber('ek hazaar')).toBe(1000);
    expect(parseNumber('two hundred fifty')).toBe(250);
    expect(parseNumber('ten thousand')).toBe(10000);
  });
  it('tens and units add up', () => {
    expect(parseNumber('muppai aidu')).toBe(35);
    expect(parseNumber('aidu vandalu')).toBe(500);
    expect(parseNumber('rendu velu')).toBe(2000);
  });
  it('Hindi money words', () => {
    expect(parseUtterance('bachat sau, kisht hazaar, byaaj sattar').fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
  });
});

describe('fields', () => {
  it("Lakshmi's turn, romanised", () => {
    expect(parseUtterance('podupu vanda, vaayida veyyi, vaddi debbai').fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
  });
  it("Lakshmi's turn, Telugu script", () => {
    expect(parseUtterance('పొదుపు వంద, వాయిదా వెయ్యి, వడ్డీ డెబ్బై').fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
  });
  it('Telugu script with digits', () => {
    expect(parseUtterance('పొదుపు 100 వాయిదా 1000 వడ్డీ 70').fields).toEqual({ savings: 100, instalment: 1000, interest: 70 });
  });
  it('code-mixing', () => {
    expect(parseUtterance('savings hundred, EMI veyyi').fields).toEqual({ savings: 100, instalment: 1000 });
  });
  it('a number with no money word is rejected unless one field was asked', () => {
    expect(parseUtterance('vanda').fields).toEqual({});
    expect(parseUtterance('vanda', 'savings').fields).toEqual({ savings: 100 });
  });
  it('spoken correction', () => {
    const p = parseUtterance('vanda kaadu, rendu vandalu');
    expect(p.corrections).toEqual([{ from: 100, to: 200, field: undefined }]);
  });
  it('commands in all forms', () => {
    for (const w of ['ఉన్నాను', 'unnanu', 'haazir', 'present']) expect(hasCmd(w, 'present')).toBe(true);
    for (const w of ['రాలేదు', 'raaledu', 'absent']) expect(hasCmd(w, 'absent')).toBe(true);
    for (const w of ['సరే', 'sare', 'haan', 'yes']) expect(hasCmd(w, 'yes')).toBe(true);
    for (const w of ['కాదు', 'kaadu', 'nahi', 'no']) expect(hasCmd(w, 'no')).toBe(true);
    expect(hasCmd('malli cheppu', 'repeat')).toBe(true);
    expect(hasCmd('naa balance entha?', 'balance')).toBe(true);
    expect(hasCmd('meeting modalu pettu', 'start')).toBe(true);
    expect(hasCmd('vachhe nela', 'nextmonth')).toBe(true);
    expect(hasCmd('vaddu', 'refuse')).toBe(true);
    expect(hasCmd('vaddi', 'refuse')).toBe(false);
  });
  it('picks the guess that matches expected amounts', () => {
    const r = chooseAlternative(['podupu vanda vaayida veyyi vaddi debba', 'podupu vanda vaayida veyyi vaddi debbai'], { savings: 100, instalment: 1000, interest: 70 });
    expect(r.parsed.fields.interest).toBe(70);
  });
});

describe('loan and setup', () => {
  it('loan request', () => {
    expect(parseLoanRequest('naaku padi vela appu kavali, mekala kosam')).toEqual({ amount: 10000, purpose: 'goats' });
    expect(parseMonths('padi nelalu')).toBe(10);
  });
  it('rate', () => { expect(parseRate('rupaayi vaddi')).toBe(0.01); });
  it('names in either script', () => {
    const names = ['Saraswathi', 'Lakshmi', 'Padma'];
    expect(matchName('Lakshmi passbook', names).best).toBe('Lakshmi');
    expect(matchName('లక్ష్మి పాస్బుక్', names).best).toBe('Lakshmi');
  });
});

describe('yes and no, balance', () => {
  it('sare alone is a yes with no fields', () => {
    const p = parseUtterance('sare');
    expect(p.cmds).toContain('yes');
    expect(p.fields).toEqual({});
  });
  it('balance question in three languages', () => {
    expect(hasCmd('naa balance entha?', 'balance')).toBe(true);
    expect(hasCmd('నా బ్యాలెన్స్ ఎంత', 'balance')).toBe(true);
    expect(hasCmd('mera balance kitna hai', 'balance')).toBe(true);
  });
  it('a correction without a money word keeps the field it fixes', () => {
    const p = parseUtterance('podupu vanda, vanda kaadu, rendu vandalu');
    expect(p.corrections).toEqual([{ from: 100, to: 200, field: 'savings' }]);
  });
});

describe('forms a recogniser really returns', () => {
  it('start meeting', () => {
    for (const w of ['మీటింగ్ మొదలుపెట్టు', 'మొదలు పెట్టండి', 'మీటింగ్ మొదలు పెట్టు']) expect(hasCmd(w, 'start')).toBe(true);
  });
  it('joined number words', () => {
    expect(parseNumber('పదివేల')).toBe(10000);
    expect(parseNumber('రెండువందలు')).toBe(200);
    expect(parseNumber('ఐదువందలు')).toBe(500);
    expect(parseNumber('హండ్రెడ్')).toBe(100);
    expect(parseNumber('padivela')).toBe(10000);
    expect(parseLoanRequest('నాకు పదివేల అప్పు కావాలి మేకల కోసం')).toEqual({ amount: 10000, purpose: 'goats' });
  });
  it('words that are not numbers are not split', () => {
    expect(parseNumber('Saraswathi Lakshmi Padma')).toBeNull();
  });
  it('present, absent, close', () => {
    for (const w of ['ఉన్నా', 'వచ్చాను', 'హాజరు']) expect(hasCmd(w, 'present')).toBe(true);
    for (const w of ['రాలేదండి', 'రాలేదు']) expect(hasCmd(w, 'absent')).toBe(true);
    expect(hasCmd('మీటింగ్ ముగిద్దాం', 'close')).toBe(true);
  });
  it('a turn with joined numbers', () => {
    expect(parseUtterance('పొదుపు వంద వాయిదా పదివేల').fields).toEqual({ savings: 100, instalment: 10000 });
  });
});
