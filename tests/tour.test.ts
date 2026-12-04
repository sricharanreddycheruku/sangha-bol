import { describe, expect, it } from 'vitest';
import { PLAY_SCRIPT, PLAY_SCRIPTS, TOUR_STEPS, playScript } from '../src/app/play';
import { UI } from '../src/app/uiStrings';

describe('judge tour over the sample meeting', () => {
  it('eight coach lines in script order, each in every language', () => {
    const keys = PLAY_SCRIPT.filter((s) => s.tour).map((s) => s.tour);
    expect(keys).toEqual(['tourStart', 'tourRoll', 'tourDue', 'tourFix', 'tourShort', 'tourFill', 'tourLoan', 'tourClose']);
    expect(TOUR_STEPS).toBe(8);
    for (const k of [...keys, 'tourDone'] as const) for (const l of ['te', 'hi', 'en'] as const) expect(UI[l]?.[k!], `${l} ${k}`).toBeTruthy();
  });
  it('plays in Hindi and English words with the same steps and coach lines', () => {
    for (const l of ['hi', 'en'] as const) {
      const sc = PLAY_SCRIPTS[l];
      expect(sc.map((x) => [x.wait, x.tour])).toEqual(PLAY_SCRIPT.map((x) => [x.wait, x.tour]));
      expect(sc.some((x) => /unnanu|sare|podupu/.test(x.say)), l).toBe(false);
    }
    expect(playScript('hi')).toBe(PLAY_SCRIPTS.hi);
    expect(playScript('ta')).toBe(PLAY_SCRIPT);
  });
});
