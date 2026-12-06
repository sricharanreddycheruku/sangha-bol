import { describe, it, expect } from 'vitest';
import { applyUtterance, amountsOf, overpayOf, namedIn, onlyDue, loneToDue, suspectOf, toLast, movesOn, bigOf, bigText, turnRisk, SURE_RISK, allAsDue, shortReadBack, saysUndo, saysNo, saysPrevious, FIX_MS, spansOf, missCount, textOf, focusLost, loanEdit, switchReply, saysSkip, saysRepeat, noneOf, dropsAsk, dropsPick, whileOn, lastSaveKept, savedLineOf, saveAge, plainCmd, missReply, aliasWord, learnAlias, withAlias, loadAliases, rememberAlias, ALIAS_MAX, amountChoice, choiceAnswer, choiceSay } from '../src/screens/turnLogic';
import { createElement } from 'react';
import { chooseAlternative, hasCmd, isLoanRequest, parseUtterance, parseLoanSentence } from '../src/parser';

const CH = [{ f: 'savings', pf: 'savings' }, { f: 'principal', pf: 'instalment' }, { f: 'interest', pf: 'interest' }, { f: 'fine', pf: 'fine' }] as const;
const due = { savings: 100, principal: 1000, interest: 20, fine: 0 };
const run = (say: string) => {
  const p = chooseAlternative([say], {}).parsed;
  return applyUtterance(due, p.fields, p.corrections, [...CH]);
};

describe('turn correction (review #5)', () => {
  it('applies every named field, then the correction to its own field', () => {
    const r = run('savings 50 instalment 300 interest 20 no 30');
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect([r.h.savings, r.h.principal, r.h.interest]).toEqual([50, 300, 30]);
  });
  it('asks on a tie', () => {
    const r = applyUtterance({ ...due, principal: 100 }, {}, [{ from: 100, to: 200 }], [...CH]);
    expect(r.kind).toBe('tie');
    if (r.kind === 'tie') expect(r.options.map((o) => o.f)).toEqual(['savings', 'principal']);
  });
  it('a single holder of the old amount is corrected', () => {
    const r = applyUtterance(due, {}, [{ from: 1000, to: 800 }], [...CH]);
    expect(r.kind === 'ok' && r.h.principal).toBe(800);
  });
  it('says no match and changes nothing', () => {
    const r = run('999 kaadu 200');
    expect(r.kind).toBe('nomatch');
  });
  it('refusal words are never a give', () => {
    for (const w of ['do not give', "don't give", 'వద్దు', 'न दें', "Don't give", 'ivvoddu']) {
      expect(hasCmd(w, 'refuse'), w).toBe(true);
      expect(hasCmd(w, 'given'), w).toBe(false);
    }
    for (const w of ['ఇవ్వండి', 'दें', 'Give']) expect(hasCmd(w, 'given'), w).toBe(true);
  });
});

describe('turn save guards (review fixes)', () => {
  it('a correction is built from the amounts only', () => {
    const old = { savings: 100, principal: 500, interest: 20, fine: 0, via: 'text', flags: ['typed'], applied: 500, expected: { savings: 100 } };
    expect(amountsOf(old)).toEqual({ savings: 100, principal: 500, interest: 20, fine: 0 });
  });
  it('principal above what is owed is an overpayment', () => {
    expect(overpayOf(600, 500)).toBe(100);
    expect(overpayOf(500, 500)).toBe(0);
    expect(overpayOf(100, 0)).toBe(100);
  });
});

describe('the member a turn sentence names', () => {
  const present = ['Saraswathi', 'Padma', 'Rani'], away = ['Lakshmi'];
  it('an absent member is reported, not given to the member on screen', () => {
    expect(namedIn('Lakshmi', present, away)).toEqual({ kind: 'absent', name: 'Lakshmi' });
    expect(namedIn('లక్ష్మి గారు', present, away)).toEqual({ kind: 'absent', name: 'Lakshmi' });
  });
  it('a present member is matched, nobody named gives null', () => {
    expect(namedIn('Padma', present, away)).toEqual({ kind: 'present', name: 'Padma' });
    expect(namedIn('', present, away)).toBeNull();
  });
});

describe('a loan asked for during turns', () => {
  const asks = ['Saraswathi wants a loan of 10000 for a buffalo for 10 months', 'Bhavani 5000 for school fees 5 months', 'సరస్వతికి పది వేలు అప్పు గేదె కోసం పది నెలలు', 'naaku padi vela appu kavali', 'मुझे दस हज़ार का कर्ज़ चाहिए'];
  const pays = ['appu 500', 'loan repayment 500', 'savings 100 instalment 500', 'అప్పు వాయిదా 500', 'ee nela podupu 100', 'sare'];
  it('is a loan request', () => { for (const s of asks) expect(isLoanRequest(s), s).toBe(true); });
  it('a payment is not', () => { for (const s of pays) expect(isLoanRequest(s), s).toBe(false); });
  it('treats anni alone as yes (all as due)', () => {
    for (const s of ['anni', 'అన్నీ', 'అన్ని']) expect(hasCmd(s, 'all'), s).toBe(true);
  });
});

describe('a lone amount when one field is due', () => {
  it('goes to that field', () => {
    const due = onlyDue({ savings: 100, instalment: 0, interest: 0, fine: 0 });
    expect(due).toBe('savings');
    expect(loneToDue(parseUtterance('Saraswathi paid 200'), due).fields).toEqual({ savings: 200 });
  });
  it('is still asked about when more than one field could take it', () => {
    expect(onlyDue({ savings: 100, instalment: 500, interest: 20, fine: 0 })).toBeUndefined();
    expect(loneToDue(parseUtterance('200'), undefined).loose).toEqual([200]);
    // two amounts, or a named field, are never moved
    expect(loneToDue(parseUtterance('200, 300'), 'savings').loose).toEqual([200, 300]);
    expect(loneToDue(parseUtterance('instalment 200'), 'savings').fields).toEqual({ instalment: 200 });
  });
});


describe('did you mean the amount due (suspectOf)', () => {
  const exp = { savings: 500, instalment: 150, interest: 50, fine: 0 };
  it('asks about a lost or added zero', () => {
    expect(suspectOf('savings', 5000, exp)).toBe(500);
    expect(suspectOf('savings', 50, exp)).toBe(500);
    expect(suspectOf('instalment', 1500, exp)).toBe(150);
    expect(suspectOf('instalment', 15, exp)).toBe(150);
  });
  it('asks about a dropped or added hundred or thousand', () => {
    expect(suspectOf('savings', 5, exp)).toBe(500);
    expect(suspectOf('savings', 500000, exp)).toBe(500);
    expect(suspectOf('instalment', 150000, exp)).toBe(150);
  });
  it('stays quiet otherwise', () => {
    expect(suspectOf('savings', 500, exp)).toBeNull();
    expect(suspectOf('savings', 400, exp)).toBeNull();
    expect(suspectOf('savings', 1000, exp)).toBeNull();
    expect(suspectOf('savings', 0, exp)).toBeNull();
    expect(suspectOf('savings', 5000000, exp)).toBeNull();
    expect(suspectOf('instalment', 510, exp)).toBeNull();
    expect(suspectOf('fine', 0, exp)).toBeNull();
    expect(suspectOf('fine', 100, { ...exp, fine: 10 })).toBeNull();
    expect(suspectOf('interest', 500, exp)).toBeNull();
    expect(suspectOf('instalment', 1500, { ...exp, instalment: 0 })).toBeNull();
    expect(suspectOf('savings', 50, {})).toBeNull();
  });
});

describe('correcting the member saved just before', () => {
  const parsed = (x: string) => chooseAlternative([x], {}).parsed;
  // Saraswathi was saved with savings 100, instalment 0, interest 70, fine 0
  const s = (over: Partial<{ age: number; empty: boolean }> = {}) => ({ age: 4000, saved: [100, 0, 70, 0], empty: true, ...over });
  it('a "previous" word in each language goes back', () => {
    for (const x of ['ఇంతకు ముందుది తప్పు', 'pichla wala galat hai', 'previous one is wrong', 'intaku mundudi']) expect(toLast(x, parsed(x), s())).toBe(true);
  });
  it('a correction of one of her saved amounts within a few seconds goes back', () => {
    expect(toLast('70 kaadu 80', parsed('70 kaadu 80'), s())).toBe(true);
    expect(toLast('debbai kaadu enabhai', parsed('debbai kaadu enabhai'), s())).toBe(true);
  });
  it('a correction word alone goes back: te, hi and en', () => {
    for (const x of ['kaadu', 'కాదు', 'tappu', 'తప్పు', 'wrong', 'no', 'correct it', 'नहीं', 'galat', 'गलत']) expect(toLast(x, parsed(x), s())).toBe(true);
  });
  it('too late, or after something was heard on this turn, it stays here', () => {
    expect(toLast('70 kaadu 80', parsed('70 kaadu 80'), s({ age: FIX_MS + 5000 }))).toBe(false);
    expect(toLast('kaadu', parsed('kaadu'), s({ age: 15000 }))).toBe(false);
    expect(toLast('70 kaadu 80', parsed('70 kaadu 80'), s({ empty: false }))).toBe(false);
    expect(toLast('previous', parsed('previous'), s({ empty: false }))).toBe(false);
  });
  it('an old amount she did not save stays with the member on screen', () => {
    expect(toLast('300 kaadu 400', parsed('300 kaadu 400'), s())).toBe(false);
  });
  it('an ordinary answer stays here', () => {
    for (const x of ['savings 200', 'sare', 'podupu vanda', 'yes']) expect(toLast(x, parsed(x), s())).toBe(false);
  });
  it('a field said as nothing is an answer for this member, not a correction', () => {
    for (const x of ['किस्त नहीं', 'kist nahi', 'बचत 100, किस्त नहीं', 'कुछ नहीं दिया', 'kuch nahi', 'savings 100 no fine', 'podupu ledu'])
      expect(toLast(x, parsed(x), s()), x).toBe(false);
    for (const x of ['नहीं', 'nahi, galat', 'no']) expect(toLast(x, parsed(x), s()), x).toBe(true);
  });
  it('word lists', () => {
    expect(saysUndo('savings 100')).toBe(false);
    expect(saysUndo('nota')).toBe(false);
    expect(saysPrevious('last one')).toBe(true);
    expect(saysPrevious('savings 100')).toBe(false);
  });
  it('a correction word is a no to the question on screen in every language', () => {
    for (const x of ['wrong', 'that is wrong', 'correct it', 'tappu', 'తప్పు', 'kaadu', 'కాదు', 'galat', 'गलत', 'nahi', 'नहीं', 'no']) expect(saysNo(x)).toBe(true);
    for (const x of ['yes', 'sare', 'హాజరు', 'savings 100', 'nota', 'present']) expect(saysNo(x)).toBe(false);
  });
  it('a yes on a reopened turn that was not changed keeps the saved entry and moves on', () => {
    const open = { stage: 'idle' as const, done: true, correcting: true };
    for (const x of ['हाँ', 'haan', 'sare', 'సరే', 'yes', 'agla', 'next']) expect(movesOn(parsed(x), open)).toBe(true);
    // an amount on the reopened turn is a correction, not a move
    for (const x of ['बचत तीन सौ', 'savings 300', 'सौ नहीं दो सौ']) expect(movesOn(parsed(x), open)).toBe(false);
    // at the read-back of a correction the yes saves it instead
    expect(movesOn(parsed('हाँ'), { ...open, stage: 'confirm' })).toBe(false);
    // a member with no saved turn: yes is the read-back of the amounts due, not a move
    expect(movesOn(parsed('हाँ'), { stage: 'idle', done: false, correcting: false })).toBe(false);
    expect(movesOn(parsed('हाँ'), { stage: 'idle', done: true, correcting: false })).toBe(true);
    expect(movesOn(parsed('next'), { stage: 'saved', done: false, correcting: false })).toBe(true);
  });
});

describe('spoken replies are filled in', () => {
  const exp = { savings: 100, instalment: 500, interest: 70, fine: 0 };
  const open = (x: Record<string, string>) => Object.values(x).filter((v) => /[{}]/.test(v));
  it('the big-amount question and its no name the field in each language', () => {
    for (const f of ['savings', 'instalment', 'interest', 'fine'] as const) {
      const q = bigText('bigAsk', f, 2_00_000, 100);
      expect(open(q)).toEqual([]);
      expect(q.en).toContain('2,00,000');
      expect(open(bigText('bigNo', f))).toEqual([]);
    }
    expect(bigText('bigAsk', 'savings', 2_00_000, 100).hi).toMatch(/^बचत ₹2,00,000/);
    expect(bigText('bigNo', 'fine').en).toBe('OK. How much fine?');
  });
  it('misheard replies never show a raw placeholder', () => {
    for (const said of ['podupu', 'vaddi', 'aaj baarish hui thi', 'podupu sava', 'sare ledu', ''])
      for (const c of [false, true]) {
        const r = missReply(said, chooseAlternative([said], {}).parsed, exp, c);
        expect(open(r.texts)).toEqual([]);
        expect(open(r.heard)).toEqual([]);
      }
  });
});

describe('unusual amount check', () => {
  const exp = { savings: 100, instalment: 500, interest: 70, fine: 10 };
  it('asks when savings or fine is five times what is due or more', () => {
    expect(bigOf('savings', 600, exp)).toBe(true);
    expect(bigOf('savings', 500, exp)).toBe(true);
    expect(bigOf('fine', 50, exp)).toBe(true);
  });
  it('does not ask for ordinary amounts', () => {
    expect(bigOf('savings', 400, exp)).toBe(false);
    expect(bigOf('savings', 100, exp)).toBe(false);
    expect(bigOf('fine', 20, exp)).toBe(false);
  });
  it('a lost or added zero is asked as a slip, not as big', () => {
    expect(bigOf('savings', 1000, exp)).toBe(false);
    expect(suspectOf('savings', 1000, exp)).toBe(100);
  });
  it('a field with nothing due asks above ten times the monthly savings', () => {
    const none = { ...exp, fine: 0, interest: 0 };
    expect(bigOf('fine', 500, none)).toBe(false);
    expect(bigOf('fine', 1000, none)).toBe(false);
    expect(bigOf('fine', 1010, none)).toBe(true);
    expect(bigOf('interest', 2_00_000, none)).toBe(true);
    expect(bigOf('fine', 900, { ...none, savings: 0 })).toBe(false);
    expect(bigOf('fine', 2_00_000, { ...none, savings: 0 })).toBe(true);
  });
  it('the tester slip: 2,00,000 savings on a 100 due is asked, 0 and the loan never', () => {
    expect(bigOf('savings', 2_00_000, exp)).toBe(true);
    expect(bigOf('savings', 0, exp)).toBe(false);
    expect(bigOf('loan', 2_00_000, exp)).toBe(false);
  });
  it('instalment and interest ask only above ten times the due', () => {
    expect(bigOf('instalment', 5000, exp)).toBe(false);
    expect(bigOf('interest', 700, exp)).toBe(false);
    expect(bigOf('instalment', 5010, exp)).toBe(true);
    expect(bigOf('interest', 2_00_000, exp)).toBe(true);
  });
});


describe('words behind each amount', () => {
  const marks = (text: string, fields: Parameters<typeof spansOf>[1]) => spansOf(text, fields).map((s) => [s.field, text.slice(s.from, s.to)]);
  it('marks the money word with its amount', () => {
    expect(marks('podupu 200 appu vayida 500', { savings: 200, instalment: 500 })).toEqual([['savings', 'podupu 200'], ['instalment', 'appu vayida 500']]);
  });
  it('works in Telugu script and with number words', () => {
    expect(marks('పొదుపు 200 వాయిదా 500', { savings: 200, instalment: 500 })).toEqual([['savings', 'పొదుపు 200'], ['instalment', 'వాయిదా 500']]);
    expect(marks('పొదుపు రెండు వందలు వాయిదా ఐదు వందలు', { savings: 200, instalment: 500 })).toEqual([['savings', 'పొదుపు రెండు వందలు'], ['instalment', 'వాయిదా ఐదు వందలు']]);
    expect(marks('podupu rendu vandalu vaddi iravai', { savings: 200, interest: 20 })).toEqual([['savings', 'podupu rendu vandalu'], ['interest', 'vaddi iravai']]);
  });
  it('takes a number said in words as one amount', () => {
    expect(marks('two hundred savings', { savings: 200 })).toEqual([['savings', 'two hundred']]);
    expect(marks('savings two hundred and fifty, interest 20.', { savings: 250, interest: 20 })).toEqual([['savings', 'savings two hundred and fifty'], ['interest', 'interest 20']]);
  });
  it('marks only the corrected amount', () => {
    expect(marks('savings 500 kaadu 400', { savings: 400 })).toEqual([['savings', '400']]);
  });
  it('uses the money word when two fields hold the same amount', () => {
    expect(marks('podupu 100 jarimana 100', { savings: 100, fine: 100 })).toEqual([['savings', 'podupu 100'], ['fine', 'jarimana 100']]);
    expect(marks('jarimana 100 podupu 100', { savings: 100, fine: 100 })).toEqual([['fine', 'jarimana 100'], ['savings', 'podupu 100']]);
  });
  it('gives nothing when no amount was said', () => {
    expect(spansOf('avunu', { savings: 100 })).toEqual([]);
    expect(spansOf('', {})).toEqual([]);
    expect(spansOf('podupu 300', { savings: 200 })).toEqual([]);
  });
  it('spans never overlap and stay inside the text', () => {
    for (const text of ['200 200', 'podupu 200 200', 'vaddi 20 podupu 20 jarimana 20', '₹200, ₹500!', 'savings two hundred two hundred']) {
      const sp = spansOf(text, { savings: 200, interest: 20, fine: 20, instalment: 500 });
      sp.forEach((s, k) => {
        expect(s.from).toBeGreaterThanOrEqual(0); expect(s.to).toBeLessThanOrEqual(text.length); expect(s.from).toBeLessThan(s.to);
        if (k) expect(s.from).toBeGreaterThanOrEqual(sp[k - 1].to);
      });
    }
  });
});

describe('misses in a row', () => {
  it('steers to the keypad or the buttons on the second miss in a row', () => {
    const a = missCount(0, false);
    expect(a).toEqual({ n: 1, steer: false });
    expect(missCount(a.n, false)).toEqual({ n: 2, steer: true });
  });
  it('an understood answer starts the count again', () => {
    const a = missCount(missCount(0, false).n, true);
    expect(a).toEqual({ n: 0, steer: false });
    expect(missCount(a.n, false).steer).toBe(false);
  });
});

describe('spoken label of a hint', () => {
  it('reads the words inside a warning element, never [object Object]', () => {
    const hint = createElement('span', { className: 'dwarn' }, '⚠ ', "Didn't understand. Try again");
    expect(textOf(hint)).toBe("⚠ Didn't understand. Try again");
    expect(textOf('Say "present"')).toBe('Say "present"');
    expect(textOf(null)).toBe('');
    expect(textOf(createElement('b', null, createElement('i', null, 'a'), 2))).toBe('a2');
  });
});

describe('focus after a tapped button goes away', () => {
  it('is lost when it sits on the page itself', () => {
    const body = {} as Element, btn = {} as Element;
    expect(focusLost(body, body)).toBe(true);
    expect(focusLost(null, body)).toBe(true);
    expect(focusLost(btn, body)).toBe(false);
  });
});

describe('loanEdit', () => {
  it('changes months or amount said before the decision, in te, hi and en', () => {
    expect(loanEdit('12 months')).toEqual({ months: 12 });
    expect(loanEdit('పన్నెండు నెలలు')).toEqual({ months: 12 });
    expect(loanEdit('बारह महीने')).toEqual({ months: 12 });
    expect(loanEdit('make it 6000')).toEqual({ amount: 6000 });
    expect(loanEdit('ఆరు వేలు చేయండి')).toEqual({ amount: 6000 });
    expect(loanEdit('छह हज़ार कर दो')).toEqual({ amount: 6000 });
    expect(loanEdit('6000 for house 12 months')).toEqual({ amount: 6000, months: 12, purpose: 'house' });
  });
  it('leaves decision words to the decision', () => {
    for (const x of ['give', '5000 ivvandi', 'ఇవ్వండి', 'दे दो', 'vaddu', 'next month', 'yes', 'the cat is blue']) expect(loanEdit(x)).toBeNull();
  });
});

describe('switchReply (another member at the loan decision)', () => {
  it('switches on a yes in te, hi and en', () => {
    for (const x of ['yes', 'ok', 'సరే', 'అవును', 'हाँ', 'ठीक है']) expect(switchReply(x)).toBe('yes');
  });
  it('keeps the loan on a no, a refusal or a wrong', () => {
    for (const x of ['no', 'wrong', 'కాదు', 'వద్దు', 'తప్పు', 'नहीं', 'गलत']) expect(switchReply(x)).toBe('no');
  });
  it('is neither for other words', () => {
    for (const x of ['the cat is blue', '12 months', 'Lakshmi']) expect(switchReply(x)).toBeNull();
  });
  it('a different member named at the decision is not an edit of the current request', () => {
    expect(parseLoanSentence('Lakshmi 90000 for house 20 months', ['Saraswathi', 'Lakshmi']).name).toBe('Lakshmi');
    expect(parseLoanSentence('లక్ష్మికి తొంభై వేలు ఇల్లు కోసం ఇరవై నెలలు', ['Saraswathi', 'Lakshmi']).name).toBe('Lakshmi');
  });
});

describe('skip and repeat by voice on a turn', () => {
  const p = (s: string) => chooseAlternative([s], {}).parsed;
  it('skips on natural te, hi and en words', () => {
    for (const s of ['తర్వాత చూద్దాం', 'తర్వాత చేద్దాం', 'tarvata chuddam', 'taruvata cheddam', 'skip', 'Skip her', 'बाद में', 'baad mein', 'come back later', 'later'])
      expect(saysSkip(s), s).toBe(true);
  });
  it('does not skip on a bare next, a yes, a no or amounts', () => {
    for (const s of ['తర్వాత', 'tarvata', 'next', 'agla', 'sare', 'kaadu', 'podupu 100', 'savings 200 instalment 500'])
      expect(saysSkip(s), s).toBe(false);
  });
  it('repeats on te, hi and en words', () => {
    for (const s of ['malli cheppu', 'మళ్ళీ చెప్పు', 'మళ్ళీ చెప్పండి', 'inkosari cheppandi', 'फिर से बोलो', 'phir se bolo', 'दोबारा बोलो', 'dobara', 'repeat', 'say that again'])
      expect(saysRepeat(s, p(s)), s).toBe(true);
  });
  it('a no or plain words are never a repeat', () => {
    for (const s of ['kaadu', 'no', 'galat', 'sare', 'podupu 100', 'tarvata chuddam'])
      expect(saysRepeat(s, p(s)), s).toBe(false);
  });
  it('a repeat word carries no amount, so nothing on screen changes', () => {
    for (const s of ['malli cheppu', 'phir se bolo', 'repeat']) {
      const x = p(s);
      expect([x.corrections.length, Object.keys(x.fields).length, x.loose.length], s).toEqual([0, 0, 0]);
    }
  });
});

describe('noneOf (a field said as none)', () => {
  it('sets the named field to 0 in te, hi and en', () => {
    expect(noneOf('పొదుపు లేదు')).toEqual({ savings: 0 });
    expect(noneOf('vayida ledu')).toEqual({ instalment: 0 });
    expect(noneOf('ఈ నెల వాయిదా లేదు')).toEqual({ instalment: 0 });
    expect(noneOf('bachat nahi')).toEqual({ savings: 0 });
    expect(noneOf('किस्त नहीं')).toEqual({ instalment: 0 });
    expect(noneOf('vaddi ledu jarimana ledu')).toEqual({ interest: 0, fine: 0 });
    expect(noneOf('appu vayida kattaledu')).toEqual({ instalment: 0 });
    // in Telugu "emi kattaledu" is "paid nothing", not the English EMI; the read-back still shows it
    expect(noneOf('emi kattaledu')).toEqual({ savings: 0, instalment: 0, interest: 0, fine: 0 });
  });
  it('sets all four to 0 for paid nothing', () => {
    const z = { savings: 0, instalment: 0, interest: 0, fine: 0 };
    for (const s of ['ఏమీ కట్టలేదు', 'कुछ नहीं दिया', 'kuch nahi', 'paid nothing', 'nothing', "didn't pay"]) expect(noneOf(s), s).toEqual(z);
  });
  it('leaves amounts, loans, a wrong and other words to the usual rules', () => {
    for (const s of ['podupu 100', 'savings ledu instalment 500', 'podupu kaadu', 'no savings', 'galat bachat', 'appu ledu', 'Lakshmi podupu ledu', 'podupu', 'sare', 'kaadu'])
      expect(noneOf(s), s).toBeNull();
  });
});

describe('dropsAsk', () => {
  const p = (s: string) => chooseAlternative([s], {}).parsed;
  it('drops "which one is ₹X?" or "which member?" on a bare no or vaddu', () => {
    for (const s of ['kaadu', 'కాదు', 'no', 'wrong', 'tappu', 'తప్పు', 'galat', 'गलत', 'nahi', 'नहीं', 'vaddu', 'వద్దు', 'cancel'])
      expect(dropsAsk(s, p(s)), s).toBe(true);
  });
  it('keeps an answer with an amount, a field or a yes', () => {
    for (const s of ['kaadu podupu 400', 'no, savings 100', 'kaadu 400', 'podupu', 'sare', 'avunu', 'yes', 'Lakshmi'])
      expect(dropsAsk(s, p(s)), s).toBe(false);
  });
});

describe('dropsPick', () => {
  const p = (x: string) => chooseAlternative([x], {}).parsed;
  it('a no drops "which one is right?" over amounts or present against absent', () => {
    for (const [s, c] of [['kaadu', ['savings 500', 'savings 5000']], ['नहीं', ['हाज़िर', 'नहीं आई']], ['no', ['5000', '50000']], ['వద్దు', ['ఉన్నారు', 'రాలేదు']]] as [string, string[]][])
      expect(dropsPick(s, p(s), c), s).toBe(true);
  });
  it('keeps a no that is one of the answers, an absent word, an amount and an empty question', () => {
    expect(dropsPick('kaadu', p('kaadu'), ['avunu', 'kaadu'])).toBe(false);
    expect(dropsPick('vaddu', p('vaddu'), ['ivvandi', 'vaddu'])).toBe(false);
    expect(dropsPick('नहीं आई', p('नहीं आई'), ['हाज़िर', 'नहीं आई'])).toBe(false);
    expect(dropsPick('kaadu 500', p('kaadu 500'), ['savings 500', 'savings 5000'])).toBe(false);
    expect(dropsPick('kaadu', p('kaadu'), [])).toBe(false);
  });
});

describe('a late AI answer and the member on screen', () => {
  it('is used only while the same member is still on screen', () => {
    const cur = { current: 'm1' as string | null };
    const got: string[][] = [];
    const cb = whileOn(cur, 'm1', (x) => got.push(x));
    cb(['5000 for a cow']);
    cur.current = 'm5';
    cb(['Sarsa 5000']);
    cur.current = null;
    cb(['Sarsa 5000']);
    expect(got).toEqual([['5000 for a cow']]);
    const none: string[][] = [];
    whileOn(cur, null, (x) => none.push(x))(['Lakshmi']);
    cur.current = 'm2';
    whileOn(cur, null, (x) => none.push(x))(['Lakshmi']);
    expect(none).toEqual([['Lakshmi']]);
  });
});

describe('correction window across a reload', () => {
  const at = Date.parse('2026-11-28T10:00:00Z');
  const k = { meetingId: 'mt', id: 'm1', entry: 'e1', at, saved: [100, 0, 0, 0] };
  const turns = { m1: { id: 'e1', seq: 5 }, m2: { id: 'e0', seq: 4 } };
  it('keeps the last save inside the window', () => {
    expect(lastSaveKept(k, 'mt', turns, at + 3000)).toBe(k);
  });
  it('drops it after the window, in another meeting, or when nothing was kept', () => {
    expect(lastSaveKept(k, 'mt', turns, at + FIX_MS + 1)).toBeNull();
    expect(lastSaveKept(k, 'other', turns, at + 1000)).toBeNull();
    expect(lastSaveKept(null, 'mt', turns, at)).toBeNull();
    expect(lastSaveKept(k, 'mt', turns, at - 5000)).toBeNull();
  });
  it('never reaches across a member saved since, or a newer entry of hers', () => {
    expect(lastSaveKept(k, 'mt', { ...turns, m3: { id: 'e2', seq: 6 } }, at + 3000)).toBeNull();
    expect(lastSaveKept(k, 'mt', { ...turns, m1: { id: 'e9', seq: 7 } }, at + 3000)).toBeNull();
    expect(lastSaveKept(k, 'mt', { m2: turns.m2 }, at + 3000)).toBeNull();
  });
  it('keeps it when the phone clock stepped back a little since the save', () => {
    expect(lastSaveKept(k, 'mt', turns, at - 700)).toBe(k);
    expect(lastSaveKept(k, 'mt', turns, at - 2001)).toBeNull();
  });
  it('on the same page uses the page clock, so a wall clock step back or forward does not move the window', () => {
    const kp = { ...k, page: 77, t: 1000 };
    expect(saveAge(kp, at - 2000, 77, 5000)).toBe(4000);
    expect(saveAge(kp, at + 60000, 77, 5000)).toBe(4000);
    expect(lastSaveKept(kp, 'mt', turns, at - 2000, 77, 5000)).toBe(kp);
    expect(lastSaveKept(kp, 'mt', turns, at, 77, 1000 + FIX_MS + 1)).toBeNull();
    expect(toLast('kaadu', chooseAlternative(['kaadu'], {}).parsed, { age: saveAge(kp, at - 2000, 77, 5000), saved: k.saved, empty: true })).toBe(true);
  });
  it('after a reload uses the wall clock, where a step back of up to 2 s counts as no time', () => {
    const kp = { ...k, page: 77, t: 1000 };
    expect(saveAge(kp, at + 3000, 78, 10)).toBe(3000);
    expect(saveAge(kp, at - 1500, 78, 10)).toBe(0);
    expect(savedLineOf({ ...kp, line: { text: 'x', flags: {} } }, 'en', saveAge(kp, at - 1500, 78, 10))?.left).toBe(FIX_MS);
    expect(saveAge(kp, at - 2500, 78, 10)).toBe(-2500);
  });
  it('ignores a damaged stored value', () => {
    expect(lastSaveKept({ ...k, saved: 'x' } as never, 'mt', turns, at + 1000)).toBeNull();
  });
  it('brings back her saved line in the language on screen, until the window ends', () => {
    const kl = { ...k, line: { text: 'Lakshmi ₹100', flags: { te: 'కిస్తీ తక్కువ', en: 'instalment short', hi: '' } } };
    expect(savedLineOf(kl, 'en')).toEqual({ text: 'Lakshmi ₹100', flags: 'instalment short', id: 'm1', left: FIX_MS });
    expect(savedLineOf(kl, 'en', 4000)?.left).toBe(FIX_MS - 4000);
    expect(savedLineOf(kl, 'en', FIX_MS + 1)?.left).toBe(0);
    expect(savedLineOf(kl, 'te')?.flags).toBe('కిస్తీ తక్కువ');
    expect(savedLineOf(kl, 'hi')?.flags).toBe('');
  });
  it('shows no line when none was kept or the stored line is damaged', () => {
    expect(savedLineOf(null, 'te')).toBeNull();
    expect(savedLineOf(k, 'te')).toBeNull();
    expect(savedLineOf({ ...k, line: { text: 5 } } as never, 'te')).toBeNull();
    expect(savedLineOf({ ...k, line: { text: 'Lakshmi ₹100' } } as never, 'te')?.flags).toBe('');
  });
});

describe('short answers kept from the echo word rule (roll call, loan, turn)', () => {
  const pc = (x: string) => plainCmd(x, chooseAlternative([x], {}).parsed);
  it('treats a lone yes, no, wrong, present, absent or give as a command', () => {
    for (const x of ['yes', 'no', 'wrong', 'present', 'absent', 'give', 'అవును', 'हाज़िर', 'नहीं आई']) expect(pc(x), x).toBe(true);
  });
  it('treats a sentence with an amount as more than a command', () => {
    for (const x of ['savings 300', 'Saraswathi 5000 for buffalo 10 months', 'no 300']) expect(pc(x), x).toBe(false);
  });
});

describe('learned name words', () => {
  const NAMES = ['Saraswathi', 'Lakshmi', 'Padma', 'Ramanamma', 'Rani', 'Mary'];
  const MEM = NAMES.map((name, i) => ({ id: 'm' + (i + 1), name }));
  const store = (throws = false) => {
    const m = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => { if (throws) throw new Error('blocked'); return m.get(k) ?? null; },
      setItem: (k: string, v: string) => { if (throws) throw new Error('blocked'); m.set(k, v); },
    };
    return m;
  };

  it('learns the one unknown word of what was said for the member picked', () => {
    expect(aliasWord('ranamma 100', NAMES, 'Ramanamma')).toBe('ranamma');
    expect(aliasWord('lacchiki 5000 gede kosam', NAMES, 'Lakshmi')).toBe('lacchi');
    expect(aliasWord('లచ్చి వంద', NAMES, 'Lakshmi')).toBe('లచ్చి');
    expect(aliasWord('लच्छी को पाँच हज़ार', NAMES, 'Lakshmi')).toBe('लच्छी');
    expect(aliasWord('లచ్చికి ఐదు వేలు', NAMES, 'Lakshmi')).toBe('లచ్చి');
  });

  it('never learns a number, command, field or purpose word, or an honorific', () => {
    expect(aliasWord('500', NAMES, 'Lakshmi')).toBeNull();
    expect(aliasWord('aidu vandalu podupu', NAMES, 'Lakshmi')).toBeNull();
    expect(aliasWord('yes', NAMES, 'Lakshmi')).toBeNull();
    expect(aliasWord('gede', NAMES, 'Lakshmi')).toBeNull();
    expect(aliasWord('garu', NAMES, 'Lakshmi')).toBeNull();
    expect(aliasWord('గారు', NAMES, 'Lakshmi')).toBeNull();
    expect(aliasWord('जी', NAMES, 'Lakshmi')).toBeNull();
  });

  it('never learns another member\'s name or a word that matches another member better', () => {
    expect(aliasWord('padma', NAMES, 'Lakshmi')).toBeNull();
    expect(aliasWord('padmaki', NAMES, 'Lakshmi')).toBeNull();
    expect(aliasWord('laxmi', NAMES, 'Padma')).toBeNull();
    // a sentence that names someone clearly is not a misheard name
    expect(aliasWord('laxmi ranamma', NAMES, 'Ramanamma')).toBeNull();
  });

  it('with two unknown words, takes the one that sounds closest to her, else none', () => {
    expect(aliasWord('lacchi pinni', NAMES, 'Lakshmi')).toBe('lacchi');
    expect(aliasWord('lacchi lalli', NAMES, 'Lakshmi')).toBeNull();
  });

  it('applies a learned word, but never over a name said in full or heard clearly', () => {
    const map = { ranamma: 'm4', lacchi: 'm2' };
    expect(withAlias('ranamma', MEM, map)).toBe('Ramanamma');
    expect(withAlias('lacchiki 5000', MEM, map)).toBe('Lakshmi 5000');
    expect(namedIn(withAlias('ranamma', MEM, map), NAMES, [])).toEqual({ kind: 'present', name: 'Ramanamma' });
    expect(withAlias('rani', MEM, map)).toBe('rani');
    expect(withAlias('padma ranamma', MEM, map)).toBe('padma ranamma');
    expect(withAlias('pinni', MEM, map)).toBe('pinni');
    // a member who is not in the list (left the group, or not here today) is not used
    expect(withAlias('ranamma', MEM.filter((m) => m.id !== 'm4'), map)).toBe('ranamma');
  });

  it('keeps at most ALIAS_MAX words, newest last, and a word learned again moves to the end', () => {
    let map = {};
    for (let i = 0; i < ALIAS_MAX + 5; i++) map = learnAlias(map, 'w' + i, 'm1');
    expect(Object.keys(map)).toHaveLength(ALIAS_MAX);
    expect(Object.keys(map)[0]).toBe('w5');
    map = learnAlias(map, 'w5', 'm2');
    expect(Object.keys(map).at(-1)).toBe('w5');
    expect((map as Record<string, string>).w5).toBe('m2');
  });

  it('stores per group, and ignores storage that is blocked or holds something else', () => {
    const m = store();
    expect(rememberAlias('G1', 'ranamma 100', MEM, 'm4')).toBe('ranamma');
    expect(loadAliases('G1')).toEqual({ ranamma: 'm4' });
    expect(loadAliases('G2')).toEqual({});
    expect(rememberAlias('G1', 'padma 100', MEM, 'm2')).toBeNull();
    m.set('sb-names-G3', '[1,2]');
    expect(loadAliases('G3')).toEqual({});
    m.set('sb-names-G4', 'not json');
    expect(loadAliases('G4')).toEqual({});
    store(true);
    expect(loadAliases('G1')).toEqual({});
    expect(rememberAlias('G1', 'ranamma 100', MEM, 'm4')).toBeNull();
    delete (globalThis as { localStorage?: unknown }).localStorage;
    expect(loadAliases('G1')).toEqual({});
  });
});

describe('missReply', () => {
  const ex = { savings: 100, instalment: 1000, interest: 20, fine: 0 };
  const reply = (x: string) => missReply(x, chooseAlternative([x], {}).parsed, ex);
  it('asks for the amount when only the field word was heard', () => {
    const r = reply('podupu');
    expect(r.ask).toBe('savings');
    expect(r.texts.en).toBe('Heard: "podupu". How much Savings?');
    expect(r.texts.te).toContain('పొదుపు ఎంత');
  });
  it('guesses all as due for words it cannot place', () => {
    const r = reply('ammayi ikkada ledu');
    expect(r.ask).toBeUndefined();
    expect(r.texts.en).toBe('Heard: "ammayi ikkada ledu". All as due? Say yes');
  });
  it('asks for one whole amount when the amount was in doubt', () => {
    const x = 'savings 100 or 200';
    const p = chooseAlternative([x], {}).parsed;
    const r = missReply(x, { ...p, doubt: p.doubt.length ? p.doubt : ['unclear'] }, ex);
    expect(r.texts.en).toContain('Say one whole amount, like "savings 100"');
  });
  it('says every language and cuts long text short', () => {
    const r = reply('one two three four five six seven eight');
    expect(r.texts.en).toContain('"one two three four five six…"');
    expect(r.texts.te && r.texts.hi).toBeTruthy();
  });
});

describe('missReply at the read-back', () => {
  it('offers to save what is shown, not all as due', () => {
    const r = missReply('ammayi ikkada ledu', chooseAlternative(['ammayi ikkada ledu'], {}).parsed, { savings: 100 }, true);
    expect(r.texts.en).toBe('Heard: "ammayi ikkada ledu". Save this? Say yes, or say it again');
    expect(r.heard.en).toBe('Heard: "ammayi ikkada ledu".');
  });
});

describe('a short word does not move the turn', () => {
  const names = ['Saraswathi', 'Lakshmi', 'Padma', 'Anjamma', 'Rani', 'Mary'];
  it('does not take "aaj" for Anjamma', () => {
    for (const s of ['आज बारिश हुई थी', 'aaj baarish hui thi']) expect(namedIn(parseUtterance(s).words.join(' '), names, [])).toBeNull();
  });
  it('still moves on a name said in any script', () => {
    expect(namedIn('अंजम्मा', names, [])).toEqual({ kind: 'present', name: 'Anjamma' });
    expect(namedIn('Rani', names, [])).toEqual({ kind: 'present', name: 'Rani' });
    expect(namedIn('మేరీ', names, [])).toEqual({ kind: 'present', name: 'Mary' });
  });
});

describe('short read-back for a sure turn as due', () => {
  const due = { savings: 100, principal: 1000, interest: 70, fine: 0 };
  it('is sure only when every guess reads the same and every word is understood', () => {
    const one = (s: string[]) => turnRisk(s, chooseAlternative(s, {}).parsed);
    expect(one(['savings 100 instalment 1000 interest 70'])).toBeLessThan(SURE_RISK);
    expect(one(['savings 100', 'savings 1000'])).toBeGreaterThanOrEqual(SURE_RISK);
    expect(one(['savings 100 abracadabra'])).toBeGreaterThanOrEqual(SURE_RISK);
  });
  it('needs every field to be what is due', () => {
    expect(allAsDue(due, due)).toBe(true);
    expect(allAsDue({ ...due, interest: 0 }, due)).toBe(false);
    expect(allAsDue({ savings: 0, principal: 0, interest: 0, fine: 0 }, { savings: 0, principal: 0, interest: 0, fine: 0 })).toBe(false);
  });
  it('names the member and the amounts in each language', () => {
    const tx = shortReadBack('Lakshmi', due);
    expect(tx.en).toBe('All as due, Lakshmi, 100, 1,000, 70. Correct?');
    for (const l of ['te', 'hi', 'en'] as const) { expect(tx[l]).toContain('Lakshmi'); expect(tx[l]).not.toMatch(/[{}]/); }
  });
});

describe('"40 aa, 140 aa?" when the guesses differ in one amount', () => {
  it('asks between the two amounts of the same field, first guess first', () => {
    expect(amountChoice(['savings 40', 'savings 140'])).toEqual({ field: 'savings', a: 40, b: 140, texts: ['savings 40', 'savings 140'] });
    expect(amountChoice(['podupu nalabhai', 'podupu nuta nalabhai'])?.field).toBe('savings');
    expect(amountChoice(['40', '140'])).toMatchObject({ field: null, a: 40, b: 140 });
    expect(choiceSay(amountChoice(['savings 40', 'savings 140'])!)).toMatchObject({ en: 'Savings: 40 or 140?', te: 'పొదుపు: 40 ఆ, 140 ఆ?', hi: 'बचत: 40 या 140?' });
  });
  it('never for names, two amounts, corrections or three guesses', () => {
    expect(amountChoice(['Lakshmi 40', 'Padma 140'])).toBeNull();
    expect(amountChoice(['savings 40 interest 70', 'savings 140 interest 170'])).toBeNull();
    expect(amountChoice(['savings 40 kaadu 50', 'savings 140 kaadu 50'])).toBeNull();
    expect(amountChoice(['savings 40', 'savings 140', 'savings 400'])).toBeNull();
  });
  it('an amount picks its guess, a yes picks the first, anything else is no answer', () => {
    const c = amountChoice(['savings 40', 'savings 140'])!;
    expect(choiceAnswer(c, 'నూట నలభై')).toBe('savings 140');
    expect(choiceAnswer(c, 'chalis')).toBe('savings 40');
    expect(choiceAnswer(c, 'avunu')).toBe('savings 40');
    expect(choiceAnswer(c, 'kaadu')).toBeNull();
    expect(choiceAnswer(c, '400')).toBeNull();
  });
});

describe('totals rows light up as they are read', () => {
  it('one start time per sentence, in order, later after a lead and when slower', async () => {
    const { litTimes } = await import('../src/screens/turnLogic');
    const { say } = await import('../src/i18n');
    const x = { present: 10, savings: 1000, principal: 500, interest: 50, fines: 0, loansGiven: 0, cash: 1550 };
    for (const l of ['te', 'hi', 'en'] as const) {
      const at = litTimes(say.totals(x)[l]);
      expect(at, l).toHaveLength(7);
      expect(at[0]).toBe(0);
      for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1]);
      expect(litTimes(say.totals(x)[l], 40)[0]).toBeGreaterThan(0);
      expect(litTimes(say.totals(x)[l], 0, 0.6)[3]).toBeGreaterThan(at[3]);
    }
  });
});

describe('sound-alike amounts are asked, not guessed', () => {
  const due = (f: string) => (f === 'savings' ? 100 : f === 'interest' ? 30 : 0);
  it('fifty or fifteen, pachaas or pachees, debbai or tombhai: one short question with digits', async () => {
    const { soundAlike } = await import('../src/screens/turnLogic');
    expect(soundAlike('savings fifty', undefined, due)).toEqual({ field: 'savings', a: 50, b: 15, texts: ['savings 50', 'savings 15'] });
    expect(soundAlike('बचत पचास', undefined, due)).toMatchObject({ field: 'savings', a: 50, b: 25 });
    expect(soundAlike('పొదుపు డెబ్బై', undefined, due)).toMatchObject({ field: 'savings', a: 70, b: 90 });
    expect(soundAlike('vaddi padihenu', undefined, due)).toMatchObject({ field: 'interest', a: 15, b: 16 });
  });
  it('not asked when it is the amount due, part of a bigger number, a correction, or said in digits', async () => {
    const { soundAlike } = await import('../src/screens/turnLogic');
    expect(soundAlike('interest thirty', undefined, due)).toBeNull();
    expect(soundAlike('fifty thousand', undefined, due)).toBeNull();
    expect(soundAlike('savings fifty kaadu sixty', undefined, due)).toBeNull();
    expect(soundAlike('savings 50', undefined, due)).toBeNull();
  });
});

describe('what did it hear: rule used', () => {
  it('names the rule behind the amounts', async () => {
    const { heardRule } = await import('../src/screens/turnLogic');
    const words = parseUtterance('podupu 200');
    expect(heardRule(words, words, false)).toBe('ruleWords');
    const lone = parseUtterance('200');
    expect(heardRule(lone, { ...lone, fields: { savings: 200 }, loose: [] }, false)).toBe('ruleDue');
    expect(heardRule(lone, lone, true)).toBe('ruleNone');
    const fix = parseUtterance('kaadu 300');
    expect(heardRule(fix, { ...fix, corrections: [{ from: 200, to: 300 }] }, false)).toBe('ruleFix');
    expect(heardRule(parseUtterance('avunu'), parseUtterance('avunu'), false)).toBe('ruleCmd');
  });
});

describe('one read-back holds every doubt (foldDoubts)', () => {
  const exp = { savings: 100, instalment: 1000, interest: 50, fine: 0 };
  const v = (x: Partial<{ savings: number; principal: number; interest: number; fine: number }>) => ({ savings: 100, principal: 1000, interest: 50, fine: 0, ...x });
  it('"podupu vanda, vaddi debbai" off the due: the sound-alike is one line in the read-back, so the turn is the amounts and one yes', async () => {
    const { soundAlike, foldDoubts } = await import('../src/screens/turnLogic');
    const c = soundAlike('పొదుపు వంద వడ్డీ డెబ్బై', undefined, (f) => (f === 'loan' ? undefined : exp[f]))!;
    expect(c).toMatchObject({ field: 'interest', a: 70, b: 90 });
    const p = parseUtterance(c.texts[0]);
    const r = foldDoubts(v({ savings: p.fields.savings, interest: p.fields.interest }), exp, 5000, { field: c.field, a: c.a, b: c.b });
    expect(r.v).toEqual(v({ interest: 70 }));
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0].en).toBe('Interest ₹70, not ₹90.');
    expect(r.notes[0].te).toContain('₹90 కాదు');
  });
  it('no loan: the instalment is cut to 0 and said, not asked', async () => {
    const { foldDoubts } = await import('../src/screens/turnLogic');
    const r = foldDoubts(v({ principal: 500 }), { ...exp, instalment: 0 }, 0);
    expect(r.v.principal).toBe(0);
    expect(r.notes.map((n) => n.en)).toEqual(['No loan, so no instalment.']);
    const o = foldDoubts(v({ principal: 1000 }), exp, 300);
    expect(o.v.principal).toBe(300);
    expect(o.notes[0].en).toBe('Only ₹300 loan left, so instalment ₹300.');
  });
  it('a slip of a zero and a far-above amount are lines too; all doubts of one turn come back together', async () => {
    const { foldDoubts } = await import('../src/screens/turnLogic');
    const r = foldDoubts(v({ savings: 1000, fine: 50_000, principal: 2000 }), exp, 1000, null);
    expect(r.v).toEqual(v({ savings: 1000, fine: 50_000, principal: 1000 }));
    expect(r.notes.map((n) => n.en)).toEqual(['Only ₹1,000 loan left, so instalment ₹1,000.', 'Savings ₹1,000? Usually ₹100.', 'Fine ₹50,000? Usually ₹0.']);
    expect(r.big).toEqual(['fine']);
  });
  it('a turn as due has no doubt lines', async () => {
    const { foldDoubts } = await import('../src/screens/turnLogic');
    expect(foldDoubts(v({}), exp, 5000).notes).toEqual([]);
    expect(foldDoubts(v({ interest: 70 }), exp, 5000).notes).toEqual([]);
  });
});
