import { describe, expect, it } from 'vitest';
import { parseBulkRoll, namedRoll } from '../src/rollcall';
import { DEFAULT_SYNONYMS } from '../src/parser';
import { sampleGroup } from '../src/sample';
import { replay, type Entry } from '../src/ledger';
import { goodValues } from '../src/validate';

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
  it('two names with no "and" between them are two members', () => {
    expect(nameOf(run('Rani Kavitha absent', true)!.absent).sort()).toEqual(['Kavitha', 'Rani']);
    const b = run('all present except Padma Saraswathi')!;
    expect(nameOf(b.absent).sort()).toEqual(['Padma', 'Saraswathi']);
    expect(b.present).toHaveLength(members.length - 2);
  });
  it('a full name in two words stays one member', () => {
    const two = [...members, { id: 'm8', name: 'Lakshmi Devi' }];
    const b = parseBulkRoll('Lakshmi Devi absent, rest present', two, {})!;
    expect(b.absent).toEqual(['m8']);
    expect(b.ask).toBeNull();
  });
  it('is not a bulk mark without "all" or "rest", unless names are allowed', () => {
    expect(run('Padma absent')).toBeNull();
    expect(run('present')).toBeNull();
    const b = run('Padma absent', true)!;
    expect(nameOf(b.absent)).toEqual(['Padma']);
    expect(b.present).toEqual([]);
  });
});

describe('a name said during the roll call', () => {
  const sample = sampleGroup().members;
  const of = (ids: string[]) => ids.map((id) => sample.find((m) => m.id === id)!.name);
  const cases: [string, string[], string[]][] = [
    ['Mary absent', [], ['Mary']],
    ['Mary Fathima absent', [], ['Mary', 'Fathima']],
    ['మేరీ ఫాతిమా రాలేదు', [], ['Mary', 'Fathima']],
    ['Padma nahi aayi', [], ['Padma']],
    ['Rani vachharu', ['Rani'], []],
  ];
  for (const [s, present, absent] of cases) {
    it(`marks the named member: ${s}`, () => {
      const b = namedRoll(s, sample)!;
      expect(of(b.present)).toEqual(present);
      expect(of(b.absent)).toEqual(absent);
      expect(b.ask).toBeNull();
    });
  }
  it('asks when the name fits two members', () => {
    const b = namedRoll('Lakshmi absent', [{ id: 'a', name: 'Lakshmi' }, { id: 'b', name: 'Laxmi' }])!;
    expect(b.ask?.close).toEqual(expect.arrayContaining(['Lakshmi', 'Laxmi']));
    expect(b.absent).toEqual([]);
  });
  const plain = DEFAULT_SYNONYMS.filter((x) => x.kind === 'cmd' && (x.key === 'present' || x.key === 'absent')).flatMap((x) => x.words);
  it('a plain answer names nobody, so it is for the name on screen', () => {
    for (const s of [...plain, 'she is absent', 'she is not here', 'ఆమె రాలేదు', 'absent amma']) expect(namedRoll(s, sample), s).toBeNull();
  });
});

describe('one-sentence roll call said with no pauses', () => {
  const g = sampleGroup();
  const said = 'Saraswathi Lakshmi Padma Ramanamma Venkayamma Sujatha Kavitha Anjamma Rani Mary Gopamma present';
  it('marks the ten members it names and leaves the other two unheard', () => {
    const b = namedRoll(said, g.members)!;
    const got = b.present.map((id) => g.members.find((m) => m.id === id)!.name);
    expect(got).toEqual(['Saraswathi', 'Lakshmi', 'Padma', 'Ramanamma', 'Venkayamma', 'Sujatha', 'Kavitha', 'Anjamma', 'Rani', 'Mary']);
    expect(b.absent).toEqual([]);
  });
  it('the unknown name is asked about in a whole-group sentence, never guessed', () => {
    expect(parseBulkRoll(said, g.members, { named: true })!.ask?.heard).toBe('gopamma');
  });
  it('a single name with a second word still reads as one name', () => {
    expect(nameOf(run('Lakshmi Devi absent', true)!.absent)).toEqual(['Lakshmi']);
  });
});

describe('taking back a mark', () => {
  const g = sampleGroup();
  const e = (seq: number, type: Entry['type'], member: string | null, values: Entry['values']): Entry =>
    ({ id: 'e' + seq, seq, meetingId: 'mt', time: '', type, member, values, alternatives: [], chosenText: '', mode: 'voice', corrects: null, hash: '', prevHash: '' });
  it('an unmarked entry clears the mark, and is a valid entry', () => {
    const log = [e(1, 'start', null, { date: '2026-11-27' }), e(2, 'attendance', 'm1', { status: 'present' }), e(3, 'attendance', 'm1', { status: 'unmarked' })];
    expect(replay(g, log).meetings[0].attendance).toEqual({});
    expect(goodValues(log[2], new Set(g.members.map((m) => m.id)))).toBe(true);
    expect(goodValues(e(4, 'attendance', 'm1', { status: 'maybe' }), new Set(['m1']))).toBe(false);
  });
});

describe('negated came words in a roll call', () => {
  const group = ['Bhavani', 'Mary', 'Anjamma', 'Rani'].map((name, i) => ({ id: 'b' + i, name }));
  const who = (ids: string[]) => ids.map((id) => group.find((m) => m.id === id)!.name);
  it('"nahi aayi aaj" names nobody, so the member on screen is marked', () => {
    expect(namedRoll('nahi aayi aaj', group)).toBeNull();
  });
  it('"Bhavani didi bimaar hai, nahi aa payi" and "Mary aaj nahi aayegi" are absent', () => {
    const b = namedRoll('Bhavani didi bimaar hai, nahi aa payi', group)!;
    expect(who(b.absent)).toEqual(['Bhavani']);
    expect(b.present).toEqual([]);
    expect(who(namedRoll('Mary aaj nahi aayegi', group)!.absent)).toEqual(['Mary']);
    expect(who(namedRoll('Rani vachindi ledu', group)!.absent)).toEqual(['Rani']);
  });
  it('"Lakshmi hai" still marks present', () => {
    expect(nameOf(namedRoll('Lakshmi hai', members)!.present)).toEqual(['Lakshmi']);
  });
});

describe('nobody came and a plain yes on the roll call', () => {
  for (const s of ['evaru raaledu', 'ఎవరూ రాలేదు', 'कोई नहीं आया', 'koi nahi aaya', 'nobody came', 'no one came']) {
    it(`marks every member absent: ${s}`, () => {
      const b = run(s)!;
      expect(b.absent).toHaveLength(members.length);
      expect(b.present).toEqual([]);
      expect(b.ask).toBeNull();
    });
  }
  it('keeps the named member present: Lakshmi tappa evaru raaledu', () => {
    const b = run('Lakshmi tappa evaru raaledu')!;
    expect(nameOf(b.present)).toEqual(['Lakshmi']);
    expect(b.absent).toHaveLength(members.length - 1);
  });
  // the summary goes on to turns only when a yes marks no member
  for (const s of ['ठीक है', 'theek hai', 'haan', 'हाँ', 'sare', 'avunu', 'ok', 'yes', 'okay']) {
    it(`a yes names no member: ${s}`, () => {
      const b = namedRoll(s, members);
      expect(b?.present ?? []).toEqual([]);
      expect(b?.absent ?? []).toEqual([]);
    });
  }
});

describe('a member named with her own status keeps it in an except sentence', () => {
  const cases: [string, string[]][] = [
    ['Padma vachindi, Lakshmi kakunda andaru vachharu', ['Lakshmi']],
    ['పద్మ వచ్చింది, లక్ష్మి కాకుండా అందరూ వచ్చారు', ['Lakshmi']],
    ['all present except Lakshmi, Padma also present', ['Lakshmi']],
    ['Padma present, all others present except Rani', ['Rani']],
    ['पद्मा आई, लक्ष्मी को छोड़कर सब आए', ['Lakshmi']],
    ['padma aayi, lakshmi ko chhodkar sab aaye', ['Lakshmi']],
    ['Padma raaledu, Lakshmi kakunda andaru vachharu', ['Lakshmi', 'Padma']],
    ['all present except Lakshmi and Padma', ['Lakshmi', 'Padma']],
    ['everyone except Lakshmi, Padma and Rani is present', ['Lakshmi', 'Padma', 'Rani']],
  ];
  for (const [s, gone] of cases) {
    it(s, () => {
      const b = run(s)!;
      expect(nameOf(b.absent).sort()).toEqual([...gone].sort());
      expect(b.present).toHaveLength(members.length - gone.length);
    });
  }
});
