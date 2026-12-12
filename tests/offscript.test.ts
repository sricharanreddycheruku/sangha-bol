import { describe, expect, it } from 'vitest';
import { backAsk, backToWho, cancelAsk, hasCmd, heardAsk, langAsk, parseUtterance } from '../src/parser';
import { asksDue, dueAnswer, isNextOnly, saysAllPaid } from '../src/screens/turnLogic';
import { voteCount } from '../src/loanRules';

// Lines a visitor says on a member's turn without being told what to say.
const due = { savings: 100, instalment: 1000, interest: 70 };

describe('off-script lines on a turn', () => {
  it('a question about what she owes gets her dues, with no amount taken', () => {
    for (const t of ['how much does she owe', 'how much should she pay', 'what is due', 'ఎంత కట్టాలి', 'entha kattali', 'कितना देना है']) {
      expect(asksDue(t, parseUtterance(t)), t).toBe(true);
    }
    for (const t of ['savings 100', 'interest 70 how much', 'yes']) expect(asksDue(t, parseUtterance(t)), t).toBe(false);
  });

  it('the dues answer names the member, every amount due, and ends on the yes question in her language', () => {
    const a = dueAnswer('Lakshmi', due);
    expect(a.en).toBe('Lakshmi: savings 100 instalment 1000 interest 70. All as due? Say yes');
    expect(a.te).toContain('Lakshmi: పొదుపు 100, వాయిదా 1000, వడ్డీ 70.');
    expect(a.te).toContain('"సరే"');
    expect(a.hi).toBe('Lakshmi: बचत 100, किस्त 1000, ब्याज 70। सब देय जितना? तो "हाँ" बोलिए');
    for (const l of Object.keys(a)) expect(a[l as keyof typeof a], l).toMatch(/^Lakshmi: \S/);
  });

  it('"all paid" and its kin mean everything as due; a no or an amount does not', () => {
    for (const t of ['all paid', 'paid in full', 'same as usual', 'everything paid', 'सब दे दिया', 'anni kattindi', 'అన్నీ కట్టింది']) {
      expect(saysAllPaid(t, parseUtterance(t)), t).toBe(true);
    }
    for (const t of ['not all paid no', 'all paid savings 200', 'savings 100']) expect(saysAllPaid(t, parseUtterance(t)), t).toBe(false);
  });

  it('"she is not here", "didn\'t come" and "vo nahi aayi" say absent, never present', () => {
    for (const t of ['she is not here', "she didn't come", "she hasn't come", 'वो नहीं आई', 'vo nahi aayi', 'ఆమె రాలేదు']) {
      expect(hasCmd(t, 'absent'), t).toBe(true);
      expect(hasCmd(t, 'present'), t).toBe(false);
    }
    expect(hasCmd('present here', 'present')).toBe(true);
    // "vo nahi, do sau" is still a correction
    expect(hasCmd('वो नहीं, दो सौ', 'no')).toBe(true);
  });

  it('"ఏమిటి ఇది" (what is this) is not heard as 80; ఎనభై still is', () => {
    expect(parseUtterance('ఏమిటి ఇది').loose).toEqual([]);
    expect(parseUtterance('పొదుపు ఎనభై').fields.savings).toBe(80);
  });

  it('"no wait" inside a payment keeps the correction', () => {
    const p = parseUtterance('savings hundred no wait two hundred');
    expect(p.corrections).toEqual([{ from: 100, to: 200, field: 'savings' }]);
  });
});

describe('asking for another language by voice', () => {
  it('names the language asked for, in any of the three main languages', () => {
    const cases: [string, string][] = [
      ['change language to hindi', 'hi'], ['switch to Telugu', 'te'], ['speak in english please', 'en'], ['tamil language', 'ta'],
      ['హిందీలో మాట్లాడు', 'hi'], ['ఇంగ్లీష్ లో చెప్పండి', 'en'], ['hindi lo matladandi', 'hi'], ['భాష తెలుగు', 'te'],
      ['हिंदी में बोलो', 'hi'], ['तेलुगु में बोलिए', 'te'], ['english mein bolo', 'en'], ['भाषा मराठी', 'mr'],
    ];
    for (const [t, l] of cases) expect(langAsk(t), t).toBe(l);
  });

  it('a payment line, a name or a plain word is never a language request', () => {
    for (const t of ['savings 100', 'Lakshmi', 'yes', 'hindi', 'telugu lo savings vanda', 'speak slowly', 'change savings to 200']) expect(langAsk(t), t).toBe(null);
  });
});

describe('going back by voice', () => {
  it('a step back is heard in Telugu, Hindi and English', () => {
    for (const t of ['go back', 'Back.', 'previous member', 'the previous one', 'last member', 'వెనక్కి', 'వెనక్కి వెళ్ళు', 'ముందు మనిషి', 'ఇంతకు ముందుది',
      'venakki vellu', 'वापस जाओ', 'पीछे चलो', 'पिछली वाली', 'vapas jao', 'pichla']) expect(backAsk(t), t).toBe('back');
  });
  it('taking back the last save is heard in all three', () => {
    for (const t of ['undo', 'undo that', 'Undo the last one.', 'తీసేయ్', 'తీసెయ్యండి', 'రద్దు చేయి', 'हटाओ', 'हटा दो', 'रद्द करो', 'hata do']) expect(backAsk(t), t).toBe('undo');
  });
  it('payment lines, names and other words are never a step back', () => {
    for (const t of ['savings 100', 'Lakshmi', 'yes', 'ముందుకు వెళ్ళు', 'ముందు నెల పొదుపు వంద', 'पिछला बकाया सौ', 'come back later', 'back pay 100', 'Venkayamma', 'next'])
      expect(backAsk(t), t).toBe(null);
  });
  it('the member to go back to is taken from the sentence', () => {
    expect(backToWho('go back to Lakshmi')).toBe('lakshmi');
    expect(backToWho('Lakshmi దగ్గరికి వెళ్ళు')).toBe('lakshmi');
    expect(backToWho('लक्ष्मी पर वापस जाओ')).toBe('लक्ष्मी');
    expect(backToWho('go back')).toBe(null);
    expect(backToWho('savings 100')).toBe(null);
  });
});

describe('cancel, what was heard, next, vote count', () => {
  it('reads cancel only as a whole sentence', () => {
    for (const t of ['cancel', 'Cancel that.', 'forget it', 'వద్దు', 'క్యాన్సిల్ చేయి', 'रहने दो', 'छोड़ो', 'cancel karo']) expect(cancelAsk(t), t).toBe(true);
    for (const t of ['loan vaddu', 'savings 100', 'వడ్డీ వద్దు', 'yes', 'cancel the loan for Lakshmi']) expect(cancelAsk(t), t).toBe(false);
  });
  it('knows "what did you hear"', () => {
    for (const t of ['What did you hear?', 'ఏమి విన్నావు', 'ఏం విన్నావు', 'क्या सुना', 'kya suna']) expect(heardAsk(t), t).toBe(true);
    expect(heardAsk('savings 100')).toBe(false);
  });
  it('treats a bare next as the Next button only', () => {
    for (const t of ['next', 'తర్వాతి', 'अगला', 'next member']) expect(isNextOnly(parseUtterance(t)), t).toBe(true);
    for (const t of ['yes next', 'savings 100 next', 'ok next']) expect(isNextOnly(parseUtterance(t)), t).toBe(false);
  });
  it('reads a spoken vote count, never as a loan amount', () => {
    expect(voteCount('ఎనిమిది మంది అవును')).toBe(8);
    expect(voteCount('eight people yes')).toBe(8);
    expect(voteCount('आठ लोग हाँ')).toBe(8);
    expect(voteCount('10 members')).toBe(10);
    expect(voteCount('500 rs 3 members')).toBeNull();
    expect(voteCount('ఐదు వేలు')).toBeNull();
    expect(voteCount('ఇవ్వండి')).toBeNull();
    expect(voteCount('పది మంది అప్పు')).toBeNull();
  });
});
