import { describe, it, expect } from 'vitest';
import { applyUtterance, amountsOf, overpayOf, namedIn, onlyDue, loneToDue, suspectOf, correctionCue, rememberTurn, requestTurnCorrection, takeTurnCorrection, RECENT_TURN_MS } from '../src/screens/turnLogic';
import { seal } from '../src/chain';
import { chooseAlternative, hasCmd, isLoanRequest, parseUtterance } from '../src/parser';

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

describe('correct the recently saved turn', () => {
  const entry = async () => seal([], { id: 'saved-turn', meetingId: 'meeting', member: 'member', time: 't', type: 'turn', values: { savings: 100, principal: 0, interest: 0, fine: 0 }, alternatives: [], chosenText: '', mode: 'voice', corrects: null });
  it('accepts explicit Telugu, Hindi and English cues, including punctuation', () => {
    for (const cue of ['kaadu', 'tappu', 'కాదు', 'తప్పు', 'no', 'wrong', 'correct it', 'Wrong!', 'गलत', 'नहीं']) expect(correctionCue(cue), cue).toBe(true);
    for (const text of ['no loan', 'wrong savings 200', 'savings 100', 'yes', '100 no 200', '']) expect(correctionCue(text), text).toBe(false);
  });
  it('returns to the saved member once and identifies the original entry for correction', async () => {
    const e = await entry(); rememberTurn(e, 3, 1000);
    expect(requestTurnCorrection('tappu', 'meeting', 1200)).toMatchObject({ entryId: e.id, member: e.member, index: 3 });
    expect(takeTurnCorrection('meeting', 'next-member')).toBeNull();
    expect(takeTurnCorrection('meeting', 'member')?.entryId).toBe(e.id);
    expect(takeTurnCorrection('meeting', 'member')).toBeNull();
    expect(requestTurnCorrection('no', 'meeting', 1300)).toBeNull();
    expect(e.corrects).toBeNull(); expect(e.values.savings).toBe(100);
  });
  it('never redirects another meeting or an expired cue', async () => {
    rememberTurn(await entry(), 0, 1000);
    expect(requestTurnCorrection('no', 'other', 1100)).toBeNull();
    expect(requestTurnCorrection('savings 200', 'meeting', 1100)).toBeNull();
    expect(requestTurnCorrection('no', 'meeting', 1000 + RECENT_TURN_MS + 1)).toBeNull();
    expect(requestTurnCorrection('no', 'meeting', 900)).toBeNull();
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
