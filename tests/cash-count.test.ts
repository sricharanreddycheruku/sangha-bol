import { describe, it, expect } from 'vitest';
import { parseCountAmount } from '../src/reports/cash-count-parser';
import { chooseCount } from '../src/reports/cash-count.mjs';
describe('spoken closing count', () => {
  it('supports the number lexicon in Telugu, Hindi and English', () => {
    expect(chooseCount(['లెక్కించిన జమ వంద'], parseCountAmount)).toMatchObject({ kind: 'count', count: { amount: 100 } });
    expect(chooseCount(['गिनी जमा सौ'], parseCountAmount)).toMatchObject({ kind: 'count', count: { amount: 100 } });
    expect(chooseCount(['counted withdraw two hundred'], parseCountAmount)).toMatchObject({ kind: 'count', count: { amount: 200 } });
  });
  it.each(['minus 100', '100 paise', '100 not 200', '100 200', '1.5', 'unknown amount'])('rejects %s', text => expect(parseCountAmount(text)).toBeNull());
});
