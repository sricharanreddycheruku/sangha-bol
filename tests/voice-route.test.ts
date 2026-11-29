import { describe, expect, it } from 'vitest';
import { voiceRoute } from '../src/app/voice-route';
const names = ['Lakshmi', 'Padma', 'Saraswathi'];
describe('voice navigation alternative safety', () => {
  it('does not concatenate contradictory balance requests', () => {
    expect(voiceRoute(['Lakshmi balance', 'Padma balance'], names, 'home')).toEqual({kind:'choose',names:['Lakshmi','Padma']});
    expect(voiceRoute(['Lakshmi','Padma'], names, 'records')).toEqual({kind:'choose',names:['Lakshmi','Padma']});
  });
  it('requires agreement before opening a meeting', () => {
    expect(voiceRoute(['start meeting','Lakshmi balance'], names, 'home').kind).toBe('retry');
    expect(voiceRoute(['start meeting'], names, 'home').kind).toBe('start');
  });
  it('keeps consistent requests fast', () => {
    expect(voiceRoute(['Lakshmi balance'], names, 'home')).toEqual({kind:'member',names:['Lakshmi']});
    expect(voiceRoute(['Lakshmi','Lakshmi'], names, 'records')).toEqual({kind:'member',names:['Lakshmi']});
  });
});
