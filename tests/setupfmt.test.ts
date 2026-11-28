import { describe, expect, it } from 'vitest';
import { fmtPct, moneyText, setupOk, splitNames, setupFields, typedNames, rateAnswer } from '../src/app/setup';
import { sampleGroup } from '../src/sample';

describe('setup helpers', () => {
  it('accepts typed names in all three languages without speech parsing', () => {
    expect(typedNames(' Lakshmi Devi, పద్మ;\n सुनीता, ')).toEqual(['Lakshmi Devi', 'పద్మ', 'सुनीता']);
    expect(typedNames(' , ; ')).toEqual([]);
    expect(rateAnswer('0')).toBe(0);
  });
  it('keeps the rate precision', () => {
    expect(fmtPct(0.015)).toBe('1.5');
    expect(fmtPct(0.01)).toBe('1');
    expect(fmtPct(0.0125)).toBe('1.25');
  });
  it('typed money drops signs and letters', () => {
    expect(moneyText('-50')).toBe(50);
    expect(moneyText('abc')).toBe(0);
    expect(moneyText('1,200')).toBe(1200);
  });
  it('uses the same check as restore: no negative money', () => {
    const g = sampleGroup();
    expect(setupOk(g)).toBe(true);
    expect(setupOk({ ...g, members: [{ ...g.members[0], openingSavings: -5 }] })).toBe(false);
    expect(setupOk({ ...g, rate: -0.01 })).toBe(false);
  });
});

describe('one sentence at setup', () => {
  it('adds every member named, whatever joins them', () => {
    expect(splitNames('Lakshmi, Sunitha, Padma, Rani')).toEqual(['Lakshmi', 'Sunitha', 'Padma', 'Rani']);
    expect(splitNames('lakshmi, sunitha and padma')).toEqual(['Lakshmi', 'Sunitha', 'Padma']);
    // a roll call sentence, a yes or an amount is never a member's name
    expect(splitNames('అందరూ వచ్చారు సీత తప్ప')).toEqual([]);
    expect(splitNames('సరే')).toEqual([]);
    expect(splitNames('savings 100')).toEqual([]);
    expect(splitNames('Bhavani, Lakshmi Devi')).toEqual(['Bhavani', 'Lakshmi Devi']);
    expect(splitNames('లక్ష్మి సునీత మరియు పద్మ')).toEqual(['లక్ష్మి సునీత', 'పద్మ']);
    expect(splitNames('लक्ष्मी, सुनीता और पद्मा')).toEqual(['लक्ष्मी', 'सुनीता', 'पद्मा']);
    // a pause between two results arrives as a comma
    expect(splitNames('Lakshmi , Sunitha , Padma')).toEqual(['Lakshmi', 'Sunitha', 'Padma']);
  });
  it('keeps a two word name together', () => {
    expect(splitNames('Lakshmi Devi, Padma')).toEqual(['Lakshmi Devi', 'Padma']);
  });
  it('one name is still one name', () => {
    expect(splitNames('Lakshmi')).toEqual(['Lakshmi']);
    expect(splitNames('')).toEqual([]);
  });
  it('sets savings and the rate from one sentence', () => {
    expect(setupFields('savings 100 interest 1 percent')).toEqual({ savings: 100, rate: 0.01 });
    expect(setupFields('పొదుపు 200 వడ్డీ 2 శాతం')).toEqual({ savings: 200, rate: 0.02 });
    expect(setupFields('बचत 50')).toEqual({ savings: 50 });
    expect(setupFields('Lakshmi, Padma')).toEqual({});
  });
});
