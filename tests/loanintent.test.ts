import { describe, expect, it } from 'vitest';
import { loanFor } from '../src/loanIntent';
import { sampleGroup } from '../src/sample';

const names = sampleGroup().members.map((m) => m.name);

describe('loan for a named member from a turn or Home', () => {
  it('routes a loan asked for someone in te, hi and en', () => {
    for (const s of ['Padma ki appu', 'Padma ku appu kavali', 'పద్మకి అప్పు కావాలి', 'పద్మకు అప్పు', 'पद्मा को कर्ज चाहिए', 'loan for Padma', 'Padma wants a loan'])
      expect(loanFor(s, names, 'Saraswathi'), s).toBe('Padma');
  });
  it('keeps the amount said with it for the loan screen', () => {
    expect(loanFor('Padma ki appu 5000 gede kosam 10 nelalu', names, 'Saraswathi')).toBe('Padma');
  });
  it('the member on her turn paying her loan is not a request', () => {
    expect(loanFor('Padma appu 500', names, 'Padma')).toBeNull();
    expect(loanFor('Padma ki appu kavali', names, 'Padma')).toBe('Padma');
  });
  it('no name, a payment, or a refusal is not a request', () => {
    expect(loanFor('appu kavali', names, 'Padma')).toBeNull();
    expect(loanFor('Padma podupu 100', names, 'Saraswathi')).toBeNull();
    expect(loanFor('Padma vaayida 500 appu', names, 'Saraswathi')).toBeNull();
    expect(loanFor('Padma ki appu vaddu', names, 'Saraswathi')).toBeNull();
  });
});
