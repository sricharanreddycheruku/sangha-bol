import { describe, expect, it } from 'vitest';
import { chooseAlternative, correctAtConfirm, hasCmd, isLoanRequest, matchName, parseLoanRequest, parseLoanSentence, parseMonths, setMemberNames, parseNumber, parseRate, parseUtterance } from '../src/parser';

describe('payment and loan intent', () => {
  it('reads anni as all due without turning it into consent', () => {
    expect(parseUtterance('anni').cmds).toEqual(['all']);
    expect(parseUtterance('అన్నీ.').cmds).toEqual(['all']);
  });

  it('distinguishes a new loan from repayments and keeps a bare loan amount ambiguous', () => {
    expect(isLoanRequest('Padma ki padi vela appu kavali')).toBe(true);
    expect(isLoanRequest('appu vaayida 500 kattindi')).toBe(false);
    expect(isLoanRequest('loan 500')).toBe(false);
  });

  it('asks about an ambiguous thousand in a correction', () => {
    const result = parseUtterance('జరిమానా పది కాదు ఐదు వేయి');
    expect(result.doubt).toContain('ambiguous-thousand');
    expect(result.fields).toEqual({});
    expect(result.corrections).toEqual([]);
    expect(parseNumber('ఐదు వేయి')).toBe(5000);
    expect(parseUtterance('జరిమానా పది కాదు ఐదు రూపాయలు వేయి').corrections)
      .toEqual([{ from: 10, to: 5, field: 'fine' }]);
  });
});

describe('competing payment amounts', () => {
  it.each([
    ['podupu 100, podupu 150', 'savings'],
    ['పొదుపు వంద, పొదుపు నూట యాభై', 'savings'],
    ['kisht 400, kisht 500', 'instalment'],
  ])('asks for a repeat when %s gives two amounts for one field', (heard, field) => {
    const parsed = parseUtterance(heard);
    expect(parsed.doubt).toContain('conflicting-amount');
    expect(parsed.fields).not.toHaveProperty(field);
  });

  it('accepts a repeated amount and preserves the other field during a correction', () => {
    expect(parseUtterance('podupu 100, podupu 100')).toMatchObject({ fields: { savings: 100 }, doubt: [] });
    const corrected = parseUtterance('savings 100 fine 100 kaadu 50');
    expect(corrected.fields).toEqual({ savings: 100 });
    expect(corrected.corrections).toEqual([{ from: 100, to: 50, field: 'fine' }]);
  });

  it('leaves an unnamed correction unresolved when two fields have the same amount', () => {
    const parsed = parseUtterance('savings 100 fine 100, 100 kaadu 50');
    expect(parsed.fields).toEqual({ savings: 100, fine: 100 });
    expect(parsed.corrections).toEqual([{ from: 100, to: 50 }]);
  });

  it('asks who paid when transcripts agree on the amount but name different people', () => {
    setMemberNames(['Padma', 'Lakshmi']);
    try {
      const result = chooseAlternative(['Padma savings 100', 'Lakshmi savings 100'], {});
      expect(result.ambiguous).toBe('amount');
      expect(result.choices).toEqual(['Padma savings 100', 'Lakshmi savings 100']);
      const varied = chooseAlternative([
        'Padma savings 100', 'Padma savings 200', 'Padma savings 300', 'Lakshmi savings 100',
      ], {});
      expect(varied.choices).toEqual(['Padma savings 100', 'Lakshmi savings 100', 'Padma savings 200']);
      expect(chooseAlternative(['Padma savings 100', 'పద్మ పొదుపు వంద'], {}).ambiguous).toBeNull();
      expect(chooseAlternative(['Lakshmi kaadu Padma savings 100', 'Padma savings 100'], {}).ambiguous).toBeNull();
    } finally {
      setMemberNames([]);
    }
  });

  it('asks about a bare recognition amount that conflicts with a labeled payment', () => {
    expect(chooseAlternative(['savings 100', '150'], {}).ambiguous).toBe('amount');
    expect(chooseAlternative(['150', 'savings 100'], {}).choices).toEqual(['150', 'savings 100']);
    expect(chooseAlternative(['vaayida 500 kaadu 400', '500'], {}).ambiguous).toBe('amount');
    expect(chooseAlternative(['savings 100 fine 20', '100'], {}).ambiguous).toBeNull();
  });
  it('compares what will be recorded even if one recognition alternative is a correction', () => {
    expect(chooseAlternative(['vaayida 500 kaadu 400', 'vaayida 500'], {}).ambiguous).toBe('amount');
    expect(chooseAlternative(['vaayida 500 kaadu 400', 'vaayida 400'], {}).ambiguous).toBeNull();
    expect(chooseAlternative(['fine 100 kaadu 50', 'savings 100 kaadu 50'], {}).ambiguous).toBe('amount');
    expect(chooseAlternative(['savings 100', 'fine 100'], {}).ambiguous).toBe('amount');
    expect(chooseAlternative(['savings 100', 'savings 100 fine 5'], {}).ambiguous).toBeNull();
  });
});

describe('negated payments', () => {
  it.each([
    "didn't pay the savings 100",
    'savings 100 was not paid',
    'paid no savings',
    'పొదుపు వంద కట్టలేదు',
    'వాయిదా 500 చెల్లించలేదు',
    'vaayida 500 kattaledu',
    'kisht 500 jama nahi kiya',
    'किस्त 500 जमा नहीं की',
    'sare, kattaledu',
  ])('asks for the actual payment after %s', (heard) => {
    expect(parseUtterance(heard)).toMatchObject({
      fields: {}, corrections: [], loose: [], cmds: [], doubt: ['negated-payment'],
    });
  });

  it('keeps an explicit zero and ordinary corrections usable', () => {
    expect(parseUtterance('podupu sunna').fields).toEqual({ savings: 0 });
    expect(parseUtterance('vaayida 500 kaadu 400').corrections).toEqual([{ from: 500, to: 400, field: 'instalment' }]);
  });

  it('asks when another transcript drops the payment denial', () => {
    for (const alternate of ['savings 100', 'anni', 'yes']) {
      expect(chooseAlternative(['savings 100 kattaledu', alternate], {}).ambiguous).toBe('amount');
    }
  });
});

describe('signed amounts and numeric ranges', () => {
  it.each(['savings ₹-50', 'savings:-50', 'పొదుపు −₹౫౦', 'savings Rs.-50'])(
    'does not interpret %s as a positive payment',
    (text) => {
      expect(parseUtterance(text)).toMatchObject({ fields: {}, doubt: expect.arrayContaining(['negative']) });
    },
  );

  it.each(['savings 100-150', 'పొదుపు ౧౦౦–౧౫౦', 'bachat ₹100 to ₹150'])(
    'asks for one actual amount after %s',
    (text) => {
      expect(parseUtterance(text)).toMatchObject({ fields: {}, loose: [], doubt: ['amount-range'] });
    },
  );

  it('rejects signed and ranged loans and terms while keeping whole positive values', () => {
    expect(parseLoanRequest('loan ₹-5000 for goats 10 months').amount).toBeNull();
    expect(parseLoanRequest('loan 5000-8000 for goats 10 months').amount).toBeNull();
    expect(parseLoanRequest('loan 5000 for goats 10-12 months').amount).toBeNull();
    expect(parseMonths('-10 months')).toBeNull();
    expect(parseMonths('10–12 months')).toBeNull();
    expect(parseRate('interest 1-2 percent')).toBeNull();
    expect(parseRate('vaddi −2 percent')).toBeNull();
    expect(parseMonths('1.5 years')).toBe(18);
    expect(parseLoanRequest('loan ₹5,000 for goats 10 months')).toMatchObject({ amount: 5000, months: 10 });
  });
});

describe('declined loan requests', () => {
  const names = ['Padma', 'Lakshmi'];
  it.each([
    "Padma doesn't need a loan of 5000 for goats 10 months",
    'Padma, I do not want a 5000 loan for goats',
    'పద్మకు 5000 అప్పు అవసరం లేదు',
    'Padma ki padi vela appu avasaram ledu',
    'Padma ko 5000 ka loan nahi chahiye',
    'पद्मा को 5000 का लोन नहीं चाहिए',
    'Padma loan 5000 for goats 10 months vaddu',
  ])('does not stage a request from %s', (text) => {
    expect(hasCmd(text, 'refuse')).toBe(true);
    expect(hasCmd(text, 'yes')).toBe(false);
    expect(isLoanRequest(text)).toBe(false);
    expect(parseLoanRequest(text)).toEqual({ amount: null, purpose: '' });
    expect(parseLoanSentence(text, names)).toMatchObject({ name: null, amount: null });
    expect(parseMonths(text)).toBeNull();
  });
  it('ignores a stated interest rate when the loan was declined', () => {
    expect(parseRate('Padma loan 5000 vaddu, 2 percent')).toBeNull();
    expect(parseRate("Padma doesn't need a loan of 5000 at 2 percent")).toBeNull();
    expect(parseRate('Padma needs a loan of 5000 at 2 percent')).toBe(0.02);
  });
  it('keeps positive and corrected loan requests usable', () => {
    const text = 'Padma needs a loan of 5000 kaadu 6000 for goats 10 months';
    expect(isLoanRequest(text)).toBe(true);
    expect(parseLoanSentence(text, names)).toMatchObject({ name: 'Padma', amount: 6000, months: 10 });
  });
});

describe('competing figures in a loan request', () => {
  it('leaves the amount empty when two different principals were stated', () => {
    expect(parseLoanRequest('loan 5000, 6000 for goats 10 months'))
      .toMatchObject({ amount: null, purpose: 'goats', months: 10 });
    expect(parseLoanRequest('loan 5000, 5000 for goats 10 months'))
      .toMatchObject({ amount: 5000, months: 10 });
  });

  it('preserves conventional thousands grouping and rejects unspaced competing figures', () => {
    expect(parseLoanRequest('loan 5000,6000 for goats 10 months').amount).toBeNull();
    expect(parseMonths('10,12 months')).toBeNull();
    expect(parseNumber('10,12')).toBeNull();
    expect(parseLoanRequest('loan ₹1,25,000 for goats 10 months').amount).toBe(125000);
    expect(parseLoanRequest('loan ₹125,000 for goats 10 months').amount).toBe(125000);
  });

  it('leaves fractional rupees and partial months for clarification', () => {
    expect(parseLoanRequest('loan 5000.5 for goats 10 months').amount).toBeNull();
    expect(parseLoanRequest('loan 5000 for goats 10.5 months').months).toBeUndefined();
    expect(parseLoanRequest('loan 5000 for goats 1.5 years').months).toBe(18);
  });

  it('asks for the term again when two different terms were stated', () => {
    expect(parseLoanRequest('loan 5000 for goats 10 months, 12 months'))
      .toEqual({ amount: 5000, purpose: 'goats' });
    expect(parseMonths('10 months, 12 months')).toBeNull();
    expect(parseMonths('10 months, 10 months')).toBe(10);
    expect(parseMonths('1 year, 12 months')).toBe(12);
  });
});

describe('competing monthly interest rates', () => {
  it('leaves a loan and term unstaged when conflicting rates are spoken', () => {
    expect(parseRate('1 percent, 2 percent')).toBeNull();
    expect(parseRate('1 percent 2 percent')).toBeNull();
    expect(parseRate('వడ్డీ ఒక రూపాయి, వడ్డీ రెండు రూపాయలు')).toBeNull();
    expect(parseRate('१ percent, २ percent')).toBeNull();
    expect(parseNumber('1 percent 2 percent')).toBeNull();
    expect(hasCmd('yes, 1 percent, 2 percent', 'yes')).toBe(false);
    expect(hasCmd('give, 1 percent, 2 percent', 'given')).toBe(false);
    expect(hasCmd('yes, 1 to 2 percent', 'yes')).toBe(false);
    expect(hasCmd('yes, minus 2 percent', 'yes')).toBe(false);
    expect(hasCmd('give 5000-6000', 'given')).toBe(false);
    expect(hasCmd('yes', 'yes')).toBe(true);
    expect(parseLoanRequest('loan 5000 for goats 10 months, 1 percent, 2 percent').amount).toBeNull();
    expect(parseMonths('10 months, 1 percent, 2 percent')).toBeNull();
    expect(parseUtterance('1 percent, 2 percent').doubt).toContain('conflicting-rate');
  });

  it('accepts repeated rates and a clearly stated replacement', () => {
    expect(parseRate('2 percent, 2 percent')).toBe(0.02);
    expect(parseRate('1 percent kaadu 2 percent')).toBe(0.02);
    expect(parseRate('1 percent kaadu')).toBeNull();
    expect(parseRate('1 percent, 8 percent')).toBeNull();
    expect(parseRate('8 percent kaadu 2 percent')).toBe(0.02);
    expect(parseLoanRequest('loan 5000 for goats 10 months at 1 percent kaadu 2 percent'))
      .toMatchObject({ amount: 5000, months: 10, rate: 0.02 });
  });
});

describe('loan request corrections', () => {
  it('uses the replacement loan amount and does not stage a rejected amount alone', () => {
    expect(parseLoanRequest('loan 5000 kaadu, 6000 for goats 10 months'))
      .toMatchObject({ amount: 6000, purpose: 'goats', months: 10 });
    expect(parseLoanRequest('loan 5000 kaadu').amount).toBeNull();
    expect(parseLoanRequest('loan 5000 or 8000 for goats').amount).toBeNull();
  });
  it('replaces a stated term instead of adding both versions', () => {
    expect(parseMonths('12 kaadu 10 months')).toBe(10);
    expect(parseMonths('1 year kaadu 10 months')).toBe(10);
    expect(parseMonths('12 months kaadu')).toBeNull();
    expect(parseMonths('no, 10 months')).toBe(10);
    expect(parseLoanRequest('loan 5000 for goats 12 months kaadu 10 months'))
      .toMatchObject({ amount: 5000, months: 10 });
    expect(parseLoanRequest('loan 5000 for goats 12 months kaadu'))
      .toMatchObject({ amount: 5000 });
    expect(parseLoanRequest('loan 5000 for goats 12 months kaadu').months).toBeUndefined();
  });
});

describe('loan decision and confirmation', () => {
  it.each(['sare ivvoddu', 'అవును, ఇవ్వొద్దు', "yes, don't give", 'haan, mat do'])(
    'treats %s as a refusal without confirming the pending loan',
    (text) => {
      expect(hasCmd(text, 'refuse')).toBe(true);
      expect(hasCmd(text, 'yes')).toBe(false);
    },
  );
  it('requires a fresh confirmation after deferring a loan', () => {
    for (const text of ['sare vachhe nela', 'yes, give next month', 'haan, agle mahine']) {
      expect(hasCmd(text, 'nextmonth'), text).toBe(true);
      expect(hasCmd(text, 'yes'), text).toBe(false);
      expect(hasCmd(text, 'given'), text).toBe(false);
    }
    expect(hasCmd('sare', 'yes')).toBe(true);
  });
  it('asks when separate alternatives disagree on the decision', () => {
    expect(chooseAlternative(['sare', 'ivvoddu'], {}).ambiguous).toBe('consent');
    expect(chooseAlternative(['ivvandi', 'vachhe nela'], {}).ambiguous).toBe('consent');
  });
});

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

describe('matching a heard name to the group', () => {
  const group = ['Lakshmi Devi', 'Venkayamma', 'Padma', 'Yellamma', 'Sridevi'];
  it('Telugu script and roman give the same member', () => {
    expect(matchName('పద్మ', group).best).toBe('Padma');
    expect(matchName('వెంకయమ్మ', group).best).toBe('Venkayamma');
    expect(matchName('పద్మ', ['పద్మ', 'లక్ష్మి']).best).toBe('పద్మ');
  });
  it('Hindi script', () => {
    expect(matchName('पद्मा', group).best).toBe('Padma');
    expect(matchName('येल्लम्मा', group).best).toBe('Yellamma');
  });
  it('sound-alikes of the same name', () => {
    for (const heard of ['Laxmi Devi', 'Latchmi Devi', 'Lakshmi Devi', 'Lakshmi Devi garu']) expect(matchName(heard, group).best).toBe('Lakshmi Devi');
    expect(matchName('Venkamma', group).best).toBe('Venkayamma');
    expect(matchName('Venkayamma', ['Venkamma', 'Padma']).best).toBe('Venkamma');
    expect(matchName('Padhma', group).best).toBe('Padma');
  });
  it('garu, akka, amma and other endings are dropped', () => {
    expect(matchName('Padma garu', group).best).toBe('Padma');
    expect(matchName('Padma akka', group).best).toBe('Padma');
    expect(matchName('పద్మ గారు', group).best).toBe('Padma');
    expect(matchName('Sridevi madam', group).best).toBe('Sridevi');
  });
  it('two close names: no best, both offered', () => {
    const two = ['Lakshmi Devi', 'Lakshmi Bai', 'Padma'];
    const r = matchName('Lakshmi', two);
    expect(r.best).toBeNull();
    expect(r.ambiguous).toBe(true);
    expect(r.close).toEqual(expect.arrayContaining(['Lakshmi Devi', 'Lakshmi Bai']));
    expect(r.close).not.toContain('Padma');
  });
  it('the full name settles it', () => {
    const r = matchName('Lakshmi Bai', ['Lakshmi Devi', 'Lakshmi Bai', 'Padma']);
    expect(r.best).toBe('Lakshmi Bai');
    expect(r.ambiguous).toBe(false);
  });
  it('"Chinna Lakshmi" said in full picks her, not the other Lakshmi, with or without more words', () => {
    for (const g of [['Lakshmi', 'Chinna Lakshmi', 'Padma'], ['Pedda Lakshmi', 'Chinna Lakshmi', 'Padma']]) {
      for (const h of ['Chinna Lakshmi', 'chinna lakshmi savings 100', 'చిన్న లక్ష్మి', 'చిన్న లక్ష్మి పొదుపు 100', 'चिन्ना लक्ष्मी बचत 100']) {
        const r = matchName(h, g);
        expect(r.best, h).toBe('Chinna Lakshmi');
        expect(r.ambiguous, h).toBe(false);
      }
    }
    expect(matchName('Pedda Lakshmi garu', ['Pedda Lakshmi', 'Chinna Lakshmi']).best).toBe('Pedda Lakshmi');
  });
  it('nobody close: no best, not ambiguous', () => {
    const r = matchName('Kamala', group);
    expect(r.best).toBeNull();
    expect(r.ambiguous).toBe(false);
  });
  it('nothing heard', () => { expect(matchName('', group).best).toBeNull(); });
});

describe('balance and loan words', () => {
  it('asking for the balance, in three languages', () => {
    expect(hasCmd('నా బ్యాలెన్స్ ఎంత', 'balance')).toBe(true);
    expect(hasCmd('naa balance entha', 'balance')).toBe(true);
    expect(hasCmd('मेरा बैलेंस कितना है', 'balance')).toBe(true);
    expect(hasCmd('what is my balance', 'balance')).toBe(true);
    expect(hasCmd('పొదుపు వంద', 'balance')).toBe(false);
  });
  it('shorthand amounts', () => {
    expect(parseNumber('two fifty')).toBe(250);
    expect(parseNumber('one twenty five')).toBe(125);
    expect(parseNumber('three hundred fifty')).toBe(350);
    expect(parseNumber('twenty five')).toBe(25);
  });
  it('number said before the money word', () => {
    expect(parseUtterance('100 savings 1000 instalment').fields).toEqual({ savings: 100, instalment: 1000 });
  });
});

describe('pause word', () => {
  it('is found in Telugu, Hindi and English', () => {
    for (const s of ['ఆగు', 'aagu', 'aapu', 'ఆపు', 'ruko', 'ruk jao', 'रुको', 'रुक जाओ', 'wait', 'stop', 'aagu aagu']) expect(hasCmd(s, 'pause'), s).toBe(true);
  });
  it('is not mixed up with loan, numbers, yes or start', () => {
    expect(hasCmd('appu kavali', 'pause')).toBe(false);
    expect(hasCmd('అప్పు', 'pause')).toBe(false);
    expect(hasCmd('start', 'pause')).toBe(false);
    expect(hasCmd('సరే', 'pause')).toBe(false);
    expect(hasCmd('meeting modalu pettu', 'pause')).toBe(false);
    expect(parseUtterance('savings 100 vaddi 20').cmds).not.toContain('pause');
  });
  it('does not change the amounts in an utterance', () => {
    const p = parseUtterance('aagu podupu 200');
    expect(p.cmds).toContain('pause');
    expect(p.fields.savings).toBe(200);
  });
});

describe('review fixes', () => {
  it('a loan amount followed by months is not summed with them', () => {
    expect(parseLoanRequest('naaku padi vela padi nelalu kavali')).toMatchObject({ amount: 10000, months: 10 });
    expect(parseLoanRequest('das hazaar das mahine')).toMatchObject({ amount: 10000, months: 10 });
    expect(parseLoanRequest('loan 20000 12 months')).toMatchObject({ amount: 20000, months: 12 });
    expect(parseLoanRequest('పది వేలు పది నెలలకు')).toMatchObject({ amount: 10000, months: 10 });
    expect(parseLoanRequest('five thousand two years')).toMatchObject({ amount: 5000, months: 24 });
    expect(parseMonths('aaru nelalu')).toBe(6);
  });
  it('"and", zero and half forms', () => {
    expect(parseNumber('two hundred and fifty')).toBe(250);
    expect(parseNumber('ainnooru')).toBe(500);
    expect(parseNumber('padi vela ainnooru')).toBe(10500);
    expect(parseNumber('sunna')).toBe(0);
    expect(parseUtterance('podupu sunna').fields).toEqual({ savings: 0 });
    expect(parseUtterance('savings zero').fields).toEqual({ savings: 0 });
    expect(parseNumber('saadhe teen sau')).toBe(350);
    expect(parseNumber('ఐదున్నర వేలు')).toBe(5500);
  });
  it('a repeated hundred is one hundred', () => {
    expect(parseNumber('vanda vanda')).toBe(100);
    expect(parseNumber('రెండు వందలు వందలు')).toBe(200);
  });
  it('absent in all its forms, and "not here" is never present', () => {
    for (const w of ['ledu', 'లేదు', 'raaledu', 'ivala raledu', 'she is not here', 'she did not come', 'not present']) {
      expect(hasCmd(w, 'absent')).toBe(true);
      expect(hasCmd(w, 'present')).toBe(false);
    }
    expect(hasCmd('she is here', 'present')).toBe(true);
  });
  it('skip words reach the loan steps as next, refuse or no', () => {
    expect(hasCmd('next', 'next')).toBe(true);
    expect(hasCmd('tarvati', 'next')).toBe(true);
    expect(hasCmd('vaddu', 'refuse')).toBe(true);
    expect(hasCmd('cancel', 'refuse')).toBe(true);
  });
  it('names: -amma and -garu are dropped, strangers match nobody', () => {
    const names = ['Saraswathi', 'Lakshmi', 'Padma', 'Ramanamma', 'Venkayamma', 'Sujatha', 'Kavitha', 'Anjamma', 'Rani', 'Mary', 'Fathima', 'Bhavani'];
    expect(matchName('Padmamma', names).best).toBe('Padma');
    expect(matchName('Ramanamma garu', names).best).toBe('Ramanamma');
    expect(matchName('మేరీ', names).best).toBe('Mary');
    for (const w of ['Kamalamma', 'కమలమ్మ', 'Sunitha', 'Lalitha', 'Anjali']) expect(matchName(w, names).best).toBeNull();
  });
});

describe('amount and months in one sentence', () => {
  const cases: [string, number, number][] = [
    ['loan 20000 12 months', 20000, 12],
    ['I need a loan of 20000 for 12 months', 20000, 12],
    ['naaku padi vela appu kavali padi nelalu', 10000, 10],
    ['నాకు పది వేలు అప్పు కావాలి పది నెలలు', 10000, 10],
    ['నాకు ఇరవై వేలు అప్పు కావాలి పన్నెండు నెలలు', 20000, 12],
    ['मुझे बीस हज़ार लोन चाहिए बारह महीने', 20000, 12],
  ];
  for (const [say, amount, months] of cases) it(say, () => expect(parseLoanRequest(say)).toMatchObject({ amount, months }));
});

describe('round 3 rules', () => {
  it('an amount said twice is one amount', () => {
    expect(parseNumber('ఐదు వందలు ఐదు వందలు')).toBe(500);
    expect(parseNumber('1000 1000')).toBe(1000);
    expect(parseNumber('ఇరవై ఇరవై')).toBe(20);
    expect(parseNumber('rendu vandalu rendu vandalu')).toBe(200);
    expect(parseNumber('padi vela ainooru')).toBe(10500);
  });
  it('"and a half" goes onto the number before it', () => {
    expect(parseNumber('one and a half thousand')).toBe(1500);
    expect(parseNumber('two and half thousand')).toBe(2500);
    expect(parseNumber('two thousand five hundred')).toBe(2500);
  });
  it('more ways to say repeat, wait and close', () => {
    expect(hasCmd('फिर से बोलिए', 'repeat')).toBe(true);
    expect(hasCmd('ఇంకోసారి చెప్పండి', 'repeat')).toBe(true);
    expect(hasCmd('say that again', 'repeat')).toBe(true);
    expect(hasCmd('ఆగండి', 'pause')).toBe(true);
    expect(hasCmd('hold on', 'pause')).toBe(true);
    expect(hasCmd('meeting ayipoyindi', 'close')).toBe(true);
    expect(hasCmd('meeting mugisindi', 'close')).toBe(true);
  });
  it('a name with another first sound or a cut-off end is not matched to a member', () => {
    const names = ['Saraswathi', 'Lakshmi', 'Kavitha', 'Bhavani', 'Rani'];
    expect(matchName('Parvathi', names).best).toBeNull();
    expect(matchName('Kavi', names).best).toBeNull();
    expect(matchName('Kavita', names).best).toBe('Kavitha');
    expect(matchName('ఎల్లమ్మ', ['Yellamma', 'Rani']).best).toBe('Yellamma');
  });
});

describe('review fixes', () => {
  it('a refusal is never read as give', () => {
    for (const say of ['do not give', "don't give", 'dont give', 'refuse', 'vaddu', 'ivvoddu', 'mat do', 'nahi dena', 'న दें'.replace('న', 'न'), 'వద్దు', "Don't give"]) {
      expect(hasCmd(say, 'refuse')).toBe(true);
      expect(hasCmd(say, 'given')).toBe(false);
    }
    for (const say of ['ఇవ్వండి', 'दें', 'Give', 'give', 'ivvandi']) {
      expect(hasCmd(say, 'given')).toBe(true);
      expect(hasCmd(say, 'refuse')).toBe(false);
    }
  });
  it('negated give forms are refusals, positive forms stay given', () => {
    const no = ['ivvakandi', 'ఇవ్వకండి', 'ivvaku', 'ఇవ్వొద్దు', 'ivvoddu', 'ivvandi kaadu', 'ఇవ్వండి కాదు', 'cant give', "can't give", 'cannot give', 'no give', 'give no', 'mat do', 'मत दो', 'nahi dena', 'नहीं देना', 'मत दीजिए', 'dijiye nahi'];
    for (const say of no) {
      expect([say, hasCmd(say, 'refuse')]).toEqual([say, true]);
      expect([say, hasCmd(say, 'given')]).toEqual([say, false]);
    }
    for (const say of ['ivvandi', 'ఇవ్వండి', 'ivvachu', 'give', 'give it', 'de do', 'दे दो', 'dijiye']) {
      expect([say, hasCmd(say, 'given')]).toEqual([say, true]);
      expect([say, hasCmd(say, 'refuse')]).toEqual([say, false]);
    }
  });
  it('a given and a refuse in one answer is asked about', () => {
    expect(chooseAlternative(['ivvandi', 'vaddu'], {}).ambiguous).toBe('consent');
    expect(chooseAlternative(['ivvandi vaddu'], {}).ambiguous).toBe('consent');
    expect(chooseAlternative(['ivvandi'], {}).ambiguous).toBeNull();
  });
  it('negation beside give does not flip roll call or consent words', () => {
    for (const say of ['sare', 'avunu']) { expect(hasCmd(say, 'yes')).toBe(true); expect(hasCmd(say, 'no')).toBe(false); expect(hasCmd(say, 'refuse')).toBe(false); }
    expect(hasCmd('kaadu', 'no')).toBe(true);
    expect(hasCmd('kaadu', 'refuse')).toBe(false);
    expect(hasCmd('unnanu', 'present')).toBe(true);
    expect(hasCmd('no', 'refuse')).toBe(false);
  });
  it('alternatives that disagree are reported, not settled by the amount due', () => {
    const a = chooseAlternative(['savings 50', 'savings 100'], { savings: 100 });
    expect(a.ambiguous).toBe('amount');
    expect(a.choices).toEqual(['savings 50', 'savings 100']);
    expect(chooseAlternative(['absent', 'present'], {}).ambiguous).toBe('attendance');
    expect(chooseAlternative(['no', 'yes'], {}).ambiguous).toBe('consent');
    expect(chooseAlternative(['savings 100', 'savings 100 rupees'], {}).ambiguous).toBeNull();
  });
  it('signs, paise and Devanagari digits', () => {
    expect(parseUtterance('savings -50').fields).toEqual({});
    expect(parseUtterance('savings -50').doubt).toContain('negative');
    expect(parseUtterance('savings minus 50').doubt).toContain('negative');
    expect(parseUtterance('savings 50 paise').fields).toEqual({});
    expect(parseUtterance('savings 50 paise').doubt).toContain('paise');
    const p = parseUtterance('savings 50 instalment ५००');
    expect(p.fields).toEqual({ savings: 50, instalment: 500 });
    expect(p.doubt).toEqual([]);
    expect(parseUtterance('savings 100 instalment').doubt).toContain('unresolved');
    expect(parseUtterance('savings 100 instalment 500').doubt).toEqual([]);
  });
  it('an unknown purpose is kept as text', () => {
    expect(parseLoanRequest('I need 10000 for repairs')).toMatchObject({ amount: 10000, purpose: 'repairs' });
    expect(parseLoanRequest('I need 10000 for goats').purpose).toBe('goats');
  });
  it('a correction keeps the other amounts and names its field only when it is known', () => {
    const p = parseUtterance('savings 50 instalment 300 interest 20 no 30');
    expect(p.fields).toEqual({ savings: 50, instalment: 300 });
    expect(p.corrections).toEqual([{ from: 20, to: 30, field: 'interest' }]);
    expect(parseUtterance('100 kaadu 200').corrections).toEqual([{ from: 100, to: 200 }]);
    expect(parseUtterance('999 kaadu 200').corrections).toEqual([{ from: 999, to: 200 }]);
  });
});

describe('loan in one sentence', () => {
  const names = ['Saraswathi', 'Lakshmi', 'Padma', 'Ramanamma', 'Venkayamma', 'Sujatha', 'Kavitha', 'Anjamma', 'Rani', 'Mary', 'Fathima', 'Bhavani'];
  const cases: [string, string | null, number | null, string, number?][] = [
    ['Padma wants a loan of 10000 for a buffalo', 'Padma', 10000, 'buffalo'],
    ['సరస్వతికి పది వేలు అప్పు గేదె కోసం', 'Saraswathi', 10000, 'buffalo'],
    ['సరస్వతి గారికి అప్పు', 'Saraswathi', null, ''],
    ['सरस्वती को दस हज़ार का लोन भैंस के लिए', 'Saraswathi', 10000, 'buffalo'],
    ['Saraswathi 5000 for school fees 5 months', 'Saraswathi', 5000, 'education', 5],
    ['రానికి ఐదు వేలు అప్పు', 'Rani', 5000, ''],
    ['Bhavani ko 8000 ka loan 10 mahine', 'Bhavani', 8000, '', 10],
    ['పది వేలు గేదె కోసం', null, 10000, 'buffalo'],
  ];
  for (const [say, name, amount, purpose, months] of cases) {
    it(say, () => {
      setMemberNames(names);
      const r = parseLoanSentence(say, names);
      expect([r.name, r.amount, r.purpose, r.months]).toEqual([name, amount, purpose, months]);
    });
  }
  it('uses the corrected member for a loan request', () => {
    expect(parseLoanSentence('Padma kaadu Lakshmi, 5000 appu kavali', names))
      .toMatchObject({ name: 'Lakshmi', amount: 5000 });
  });
  it('a bare amount offers no member as a close name', () => {
    expect(parseLoanSentence('పది వేలు', names).close).toEqual([]);
    expect(parseLoanSentence('అప్పు కావాలి', names).close).toEqual([]);
  });
  it('a name said badly still offers the close names', () => {
    expect(parseLoanSentence('Padmavathi', names).close).toContain('Padma');
  });
  it('a member name is never read as a number', () => {
    setMemberNames(names);
    expect(parseUtterance('Bhavani savings 100').fields).toEqual({ savings: 100 });
    expect(parseUtterance('భవాని పొదుపు వంద').fields).toEqual({ savings: 100 });
    setMemberNames([]);
  });
});

describe('audio run gaps', () => {
  it('kantu is the instalment', () => {
    expect(parseUtterance('కంతు మూడు వందలు పొదుపు వంద').fields).toEqual({ instalment: 300, savings: 100 });
    expect(parseUtterance('kanthu 700 vaddi 40').fields).toEqual({ instalment: 700, interest: 40 });
  });
  it('an amount that is not whole rupees is asked again', () => {
    const p = parseUtterance('किस्त 640.50 बचत 100');
    expect(p.fields).toEqual({ savings: 100 });
    expect(p.doubt).toContain('fraction');
    expect(parseUtterance('interest 7.5').doubt).toContain('fraction');
    expect(parseUtterance('పొదుపు ఒకటిన్నర వెయ్యి').fields).toEqual({ savings: 1500 });
  });
  it('a small number before a word not understood is asked again', () => {
    const p = parseUtterance('3 వన్నలు', 'instalment');
    expect(p.fields).toEqual({});
    expect(p.doubt).toContain('unclear');
    expect(parseUtterance('మూడు వందలు', 'instalment').fields).toEqual({ instalment: 300 });
    expect(parseUtterance('300', 'instalment').fields).toEqual({ instalment: 300 });
  });
  it('"came not" in Hindi word order is absent', () => {
    for (const s of ['वो आया नहीं', 'aayi nahi', 'Rani aaye nahi']) {
      expect(hasCmd(s, 'absent')).toBe(true);
      expect(hasCmd(s, 'present')).toBe(false);
    }
  });
  it('"no, 300" at the read-back fixes the one field she gave', () => {
    for (const s of ['కాదు, మూడు వందలు', 'नहीं, तीन सौ', 'No, 300']) {
      expect(correctAtConfirm(parseUtterance(s), 'instalment').fields).toEqual({ instalment: 300 });
    }
    // without one field to fix, or without the no, nothing changes
    expect(correctAtConfirm(parseUtterance('No, 300')).loose).toEqual([300]);
    expect(correctAtConfirm(parseUtterance('300'), 'savings').loose).toEqual([300]);
    expect(correctAtConfirm(parseUtterance('kaadu'), 'savings').cmds).toEqual(['no']);
  });
  it('"not 100, 200" and "no 100, savings 200": the first amount is the wrong one', () => {
    for (const s of ['not 100, 200', 'not hundred, two hundred', 'no 100, 200']) {
      const p = parseUtterance(s);
      expect(p.corrections, s).toEqual([{ from: 100, to: 200 }]);
      expect(p.loose, s).toEqual([]);
      expect(p.cmds, s).toEqual([]);
    }
    expect(parseUtterance('no 100, savings 200').corrections).toEqual([{ from: 100, to: 200, field: 'savings' }]);
    // one amount after the no is still the new amount, and "not here" is still absent
    expect(parseUtterance('no, 200')).toMatchObject({ loose: [200], cmds: ['no'], corrections: [] });
    expect(parseUtterance('no, savings 200')).toMatchObject({ fields: { savings: 200 }, cmds: ['no'] });
    expect(hasCmd('not here', 'absent')).toBe(true);
    expect(hasCmd('not here', 'no')).toBe(false);
    expect(hasCmd('she did not pay', 'no')).toBe(false);
  });
});

describe('number then money word after other words', () => {
  it('"she paid 100 savings and 1000 instalment" pairs each number with the word after it', () => {
    expect(parseUtterance('paid 100 savings')).toMatchObject({ fields: { savings: 100 }, loose: [], doubt: [] });
    expect(parseUtterance('she gave 100 savings')).toMatchObject({ fields: { savings: 100 }, loose: [], doubt: [] });
    expect(parseUtterance('paid 500 instalment')).toMatchObject({ fields: { instalment: 500 }, loose: [], doubt: [] });
    expect(parseUtterance('she paid 100 savings and 1000 instalment')).toMatchObject({ fields: { savings: 100, instalment: 1000 }, loose: [], doubt: [] });
    // the word-first order is unchanged
    expect(parseUtterance('she paid savings 100 and instalment 1000').fields).toEqual({ savings: 100, instalment: 1000 });
  });
});

describe('loan purpose', () => {
  it('filler words are never a purpose', () => {
    expect(parseLoanRequest('Saraswathi wants a loan of 5000 for a goat for 10 months')).toEqual({ amount: 5000, purpose: 'goats', months: 10 });
    expect(parseLoanRequest('a loan of 5000 for repairs').purpose).toBe('repairs');
    expect(parseLoanRequest('a loan of 5000 for the house').purpose).toBe('house');
  });
});


describe('who is left', () => {
  it('hears the question in te, hi and en', () => {
    for (const s of ['inka evaru migilaru', 'ఇంకా ఎవరు మిగిలారు', 'ఎవరెవరు మిగిలారు', 'kaun baaki hai', 'कौन बाकी है', 'who is left', 'who is still left'])
      expect(hasCmd(s, 'left'), s).toBe(true);
  });
  it('needs a who word, so money left over is not this question', () => {
    for (const s of ['kitna baaki hai', 'कितना बाकी है', 'loan entha migilindi', 'Lakshmi left early', 'balance', 'sare'])
      expect(hasCmd(s, 'left'), s).toBe(false);
  });
});

describe('a chat line is not an amount', () => {
  it('does not hear a number in "it rained today"', () => {
    for (const s of ['आज बारिश हुई थी', 'aaj baarish hui thi', 'कल बारिश होगी']) {
      const p = parseUtterance(s, 'savings');
      expect(p.fields).toEqual({});
      expect(p.loose).toEqual([]);
    }
  });
  it('still hears a real number word', () => {
    expect(parseUtterance('सौ रुपये बचत').fields).toEqual({ savings: 100 });
    expect(parseUtterance('बाईस', 'savings').fields).toEqual({ savings: 22 });
    expect(parseNumber('बारिश')).not.toBe(22);
  });
});

describe('English "not" after an amount, relative amounts, Hindi tens of thousands', () => {
  it('"200 not 100" in English keeps the amount before the not', () => {
    expect(parseUtterance('sorry savings two hundred not one hundred').corrections).toEqual([{ from: 100, to: 200, field: 'savings' }]);
    expect(parseUtterance('the instalment should be four hundred, not five hundred').corrections).toEqual([{ from: 500, to: 400, field: 'instalment' }]);
    expect(parseUtterance('interest forty rupees only madam, not fifty').corrections).toEqual([{ from: 50, to: 40, field: 'interest' }]);
    expect(parseUtterance('400 not 500').corrections).toEqual([{ from: 500, to: 400, field: undefined }]);
    expect(parseUtterance('savings 200 and not 100').corrections).toEqual([{ from: 100, to: 200, field: 'savings' }]);
  });
  it('"she gave two hundred, not one": the one is a hundred and nothing is saved as 1', () => {
    const p = parseUtterance('uh the savings, she gave two hundred, not one');
    expect(p.corrections).toEqual([{ from: 100, to: 200, field: 'savings' }]);
    expect(p.fields).toEqual({});
  });
  it('keeps the other orders: "not 500, 400", "500 kaadu 400", "500 nahi 400", "100 not 100 make 200"', () => {
    expect(parseUtterance('vaayida not 500, 400').corrections).toEqual([{ from: 500, to: 400, field: 'instalment' }]);
    expect(parseUtterance('vaayida 500 kaadu 400').corrections).toEqual([{ from: 500, to: 400, field: 'instalment' }]);
    expect(parseUtterance('kisht 500 nahi 400').corrections).toEqual([{ from: 500, to: 400, field: 'instalment' }]);
    expect(parseUtterance('bachat 100 not 100 make 200').corrections).toEqual([{ from: 100, to: 200, field: 'savings' }]);
  });
  it('"vanda takkuva", "sau kam karo", "50 more": a change, never saved as the bare number', () => {
    for (const s of ['vaayida lo vanda takkuva ichindi', 'kisht mein sau kam karo', 'savings 50 more', 'vaddi padi ekkuva', 'byaaj das zyada']) {
      const p = parseUtterance(s);
      expect(p.fields, s).toEqual({});
      expect(p.loose, s).toEqual([]);
      expect(p.doubt, s).toContain('relative');
    }
    expect(parseUtterance('no more, savings 100').doubt).toContain('relative');
    expect(parseUtterance('nothing more').doubt).toEqual([]);
  });
  it('"dus hazar" and the other tens of thousands', () => {
    expect(parseNumber('dus hazar')).toBe(10000);
    expect(parseNumber('das hazaar')).toBe(10000);
    expect(parseNumber('दस हज़ार')).toBe(10000);
    expect(parseNumber('bees hazar')).toBe(20000);
    expect(parseNumber('pachaas hazar')).toBe(50000);
    expect(parseNumber('dedh hazar')).toBe(1500);
    expect(parseNumber('dhai hazar')).toBe(2500);
    expect(parseNumber('padi velu')).toBe(10000);
    setMemberNames(['Fathima', 'Rani']);
    try {
      expect(parseLoanSentence('Fathima ji ko dus hazar chahiye, ek saal mein lautayengi', ['Fathima', 'Rani'])).toMatchObject({ name: 'Fathima', amount: 10000, months: 12 });
    } finally { setMemberNames([]); }
  });
});

describe('common words are never a member name', () => {
  const members = ['Rani', 'Anjamma', 'Padma', 'Mary'];
  it('raayandi, raayi, ani, andi, aaj do not match Rani or Anjamma', () => {
    for (const s of ['raayandi', 'రాయండి', 'raayi', 'ani raayi', 'ani raayandi', 'andi', 'aaj', 'rasuko', 'likho', 'garu']) expect(matchName(s, members).best, s).toBeNull();
    expect(matchName('Rani garu raayandi', members).best).toBe('Rani');
    expect(matchName('Anjamma aaj', members).best).toBe('Anjamma');
  });
  it('a member really called by such a word is still found', () => {
    expect(matchName('ani', ['Ani', 'Padma']).best).toBe('Ani');
  });
});

describe('commands heard in new ways', () => {
  it('give: icheyandi, approve, sanction; refusals stay refusals', () => {
    for (const s of ['ఇచ్చేయండి', 'ఇచ్చెయ్యండి', 'ichheyandi', 'icheyandi', 'approve', 'approved', 'sanction']) {
      expect(hasCmd(s, 'given'), s).toBe(true);
      expect(hasCmd(s, 'refuse'), s).toBe(false);
    }
    for (const s of ['ఇవ్వొద్దు', 'मत दो', 'ఇవ్వద్దు', 'do not approve', 'मादो।', 'मद्दो।']) {
      expect(hasCmd(s, 'refuse'), s).toBe(true);
      expect(hasCmd(s, 'given'), s).toBe(false);
    }
    // "make it 6000" is not a give
    expect(hasCmd('ఆరు వేలు చేయండి', 'given')).toBe(false);
  });
  it('"సయి." (heard for సరే) is a yes', () => {
    expect(hasCmd('సయి.', 'yes')).toBe(true);
  });
  it('a came word with a not-came word is never present', () => {
    expect(hasCmd('vachindi ledu', 'present')).toBe(false);
    expect(hasCmd('vachindi ledu', 'absent')).toBe(true);
    for (const s of ['nahi aa payi', 'nahi aayegi', 'raadu', 'nahi aayi aaj']) {
      expect(hasCmd(s, 'absent'), s).toBe(true);
      expect(hasCmd(s, 'present'), s).toBe(false);
    }
  });
});
