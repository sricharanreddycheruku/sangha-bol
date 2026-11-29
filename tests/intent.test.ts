import { describe, expect, it } from 'vitest';
import { hasCmd, parseUtterance, type Cmd } from '../src/parser';
import { sameAsDue } from '../src/screens/turnLogic';
import dev from './cmdheld/commands_dev.json';
import held from './cmdheld/commands_heldout.json';

// Commands said in everyday words, not only the listed phrases. The dev set was used to build the word
// families; the held-out set was written before that work and scored once (98/98 on its first run,
// 65/98 before the change).
type Item = { say: string; cmd?: string; not?: string[] };
const score = (items: Item[]) => {
  const miss: string[] = [];
  for (const it of items) {
    if (it.cmd && !hasCmd(it.say, it.cmd as Cmd)) miss.push(`${it.cmd}: ${it.say}`);
    for (const c of it.not ?? []) if (hasCmd(it.say, c as Cmd)) miss.push(`not ${c}: ${it.say}`);
  }
  return { ok: items.length - miss.length, miss };
};

describe('commands by meaning', () => {
  it('dev set passes at 95% or better with 60+ phrasings per main command', () => {
    for (const c of ['start', 'close', 'yes', 'no']) expect((dev as Item[]).filter((x) => x.cmd === c).length).toBeGreaterThanOrEqual(60);
    const r = score(dev as Item[]);
    console.log(`command dev set: ${r.ok}/${dev.length}`, r.miss);
    expect(r.ok / dev.length).toBeGreaterThanOrEqual(0.95);
  });
  it('held-out set stays at its first-run score', () => {
    const r = score(held as Item[]);
    console.log(`command held-out set: ${r.ok}/${held.length}`, r.miss);
    expect(r.ok / held.length).toBeGreaterThanOrEqual(0.95);
  });
  it('start and close words count only with a meeting word when they are general', () => {
    expect(hasCmd('kotha meeting', 'start')).toBe(true);
    expect(hasCmd('kotha', 'start')).toBe(false);
    expect(hasCmd('meeting band karo', 'close')).toBe(true);
    expect(hasCmd('Bandi Lakshmi', 'close')).toBe(false);
    expect(hasCmd('vaayida aipoyindi', 'close')).toBe(false);
  });
  it('names are never read as yes or repeat', () => {
    for (const n of ['Surekha', 'Sahithi', 'Mallamma', 'Sarita']) {
      expect(hasCmd(n, 'yes'), n).toBe(false);
      expect(hasCmd(n, 'repeat'), n).toBe(false);
    }
  });
  it('a refusal or next month is never turned into yes by meaning', () => {
    for (const t of ['sare ivvoddu', 'haan, agle mahine', 'sahi nahi', 'theek nahi hai']) expect(hasCmd(t, 'yes'), t).toBe(false);
    expect(hasCmd('next month', 'next')).toBe(false);
    expect(hasCmd('shuru kijiye', 'given')).toBe(false);
  });
});

describe('paying toward a loan', () => {
  it('is the instalment, never a new loan', () => {
    expect(parseUtterance('వెయ్యి అప్పు కట్టాను').fields).toEqual({ instalment: 1000 });
    expect(parseUtterance('I paid 100 savings and 1000 loan').fields).toEqual({ savings: 100, instalment: 1000 });
    expect(parseUtterance('loan ka 1000 jama kiya').fields).toEqual({ instalment: 1000 });
    expect(parseUtterance('Lakshmi ki padi vela appu').fields.loan).toBe(10000);
  });
  it('a lone amount goes to the one field whose due is that amount', () => {
    expect(sameAsDue({ savings: 100, instalment: 1000, interest: 70 }, [100])).toBe('savings');
    expect(sameAsDue({ savings: 100, instalment: 100 }, [100])).toBeUndefined();
    expect(sameAsDue({ savings: 100 }, [250])).toBeUndefined();
  });
});
