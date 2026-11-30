import { describe, expect, it } from 'vitest';
import { parseUtterance } from '../src/parser';
import { movesOn } from '../src/screens/turnLogic';

describe('paying next week is a postponement, not a move-on', () => {
  for (const s of ['she will settle it next week', 'she will pay next week', 'वो अगले हफ्ते देगी', 'agle hafte dungi', 'వచ్చే వారం కడుతుంది']) {
    it(s, () => {
      const p = parseUtterance(s);
      expect(p.cmds).not.toContain('next');
      expect(p.cmds).toContain('nextmonth');
      expect(movesOn(p, { stage: 'idle', done: false, correcting: false })).toBe(false);
    });
  }
  it('a plain "next" still moves on', () => {
    expect(parseUtterance('next').cmds).toContain('next');
  });
});
