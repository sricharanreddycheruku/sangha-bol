import { describe, expect, it } from 'vitest';
import { parseBulkRoll } from '../src/rollcall';

const names = ['Lakshmi', 'Padma', 'Sunitha', 'Rani', 'Kavitha', 'Saraswathi', 'Venkamma'];
const members = names.map((name, i) => ({ id: 'm' + (i + 1), name }));
const nameOf = (ids: string[]) => ids.map((id) => members.find((m) => m.id === id)!.name);
const run = (s: string, named = false) => parseBulkRoll(s, members, { named });

describe('bulk roll call', () => {
  const everyone = ['all present', 'everyone present', 'andaru vachharu', 'అందరూ వచ్చారు', 'అందరూ ఉన్నారు', 'sab haazir', 'सब हाज़िर', 'सब आए हैं'];
  for (const s of everyone) {
    it(`marks all present: ${s}`, () => {
      const b = run(s)!;
      expect(b.present).toHaveLength(members.length);
      expect(b.absent).toEqual([]);
      expect(b.ask).toBeNull();
    });
  }
  const except: [string, string[]][] = [
    ['all present except Lakshmi and Padma', ['Lakshmi', 'Padma']],
    ['Lakshmi absent, rest present', ['Lakshmi']],
    ['అందరూ వచ్చారు లక్ష్మి తప్ప', ['Lakshmi']],
    ['लक्ष्मी को छोड़कर सब हाज़िर', ['Lakshmi']],
    ['sab hazir Rani aur Padma ko chhodkar', ['Padma', 'Rani']],
    ['Padma and Rani absent, everyone else present', ['Padma', 'Rani']],
    ['पद्मा और रानी नहीं आईं, बाकी सब हैं', ['Padma', 'Rani']],
    ['Padma nahi aayi, baaki sab hain', ['Padma']],
    ['सब हैं, रानी नहीं है', ['Rani']],
  ];
  for (const [s, absent] of except) {
    it(`marks the others absent: ${s}`, () => {
      const b = run(s)!;
      expect(nameOf(b.absent).sort()).toEqual(absent.sort());
      expect(b.present).toHaveLength(members.length - absent.length);
      expect(b.ask).toBeNull();
    });
  }
  it('asks about a name it cannot place instead of guessing', () => {
    const b = run('everyone present except Xavier')!;
    expect(b.ask?.heard).toBe('xavier');
  });
  it('asks when two members sound alike', () => {
    const two = [...members, { id: 'm8', name: 'Lakshmi Devi' }];
    const b = parseBulkRoll('all present except Lakshmi', two, {})!;
    expect(b.ask?.close).toEqual(expect.arrayContaining(['Lakshmi', 'Lakshmi Devi']));
    const chosen = parseBulkRoll('all present except Lakshmi', two, { chosen: { lakshmi: 'Lakshmi Devi' } })!;
    expect(chosen.ask).toBeNull();
    expect(chosen.absent).toEqual(['m8']);
  });
  it('is not a bulk mark without "all" or "rest", unless names are allowed', () => {
    expect(run('Padma absent')).toBeNull();
    expect(run('present')).toBeNull();
    const b = run('Padma absent', true)!;
    expect(nameOf(b.absent)).toEqual(['Padma']);
    expect(b.present).toEqual([]);
  });
});
