import { describe, expect, it } from 'vitest';
import { PHRASES } from '../src/speechtest/phrases';
import { evaluate, firstTry, override, tally, toCsv, understood, unheard, type Meta } from '../src/speechtest/results';

const meta: Meta = { tester: 'Anitha', phone: 'Redmi 9, "old"', chrome: true, sim: false, at: '2025-11-27T10:00:00.000Z' };

describe('speech-test phrases', () => {
  it('there are nine, numbered in order', () => {
    expect(PHRASES.map((p) => p.no)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it('each phrase passes its own text', () => {
    for (const p of PHRASES) expect(p.ok(p.text), p.text).toBe(true);
  });
  it('each phrase passes the usual spellings the recogniser gives', () => {
    const heard: Record<number, string[]> = {
      1: ['మీటింగ్ మొదలుపెట్టు', 'meeting start', 'మీటింగ్ స్టార్ట్'],
      2: ['ఉన్నాను', 'unnanu', 'ఉన్నాను అండి'],
      3: ['రాలేదు', 'raaledu'],
      4: ['సరే', 'sare', 'సరే అండి'],
      5: ['పొదుపు 100 వాయిదా 1000 వడ్డీ 70', 'podupu vanda vayida veyyi vaddi debbai'],
      6: ['వంద కాదు రెండు వందలు', '100 కాదు 200'],
      7: ['నా బ్యాలెన్స్ ఎంత', 'naa balance entha'],
      8: ['నాకు పది వేల అప్పు కావాలి', 'naku 10000 appu kavali', 'నాకు పదివేలు అప్పు కావాలి'],
      9: ['మీటింగ్ ముగింపు', 'meeting close', 'మీటింగ్ క్లోజ్'],
    };
    for (const p of PHRASES) for (const h of heard[p.no]) expect(p.ok(h), `${p.no}: ${h}`).toBe(true);
  });
  it('wrong words do not pass', () => {
    expect(PHRASES[0].ok('నా బ్యాలెన్స్ ఎంత')).toBe(false);
    expect(PHRASES[1].ok('రాలేదు')).toBe(false);
    expect(PHRASES[2].ok('ఉన్నాను')).toBe(false);
    expect(PHRASES[4].ok('పొదుపు వంద')).toBe(false);
    expect(PHRASES[5].ok('రెండు వందలు')).toBe(false);
    expect(PHRASES[7].ok('నాకు పది వేల అప్పు')).toBe(true);
    expect(PHRASES[7].ok('నాకు ఐదు వేలు అప్పు కావాలి')).toBe(false);
    for (const p of PHRASES) expect(p.ok(''), `empty for ${p.no}`).toBe(false);
  });
});

describe('judging a result', () => {
  it('top guess right is a first-try pass', () => {
    const r = evaluate(4, ['సరే', 'సారే']);
    expect(r).toMatchObject({ heard: 'సరే', alts: ['సారే'], auto: true, viaAlt: false });
    expect(understood(r)).toBe(true);
  });
  it('only a lower guess right is a miss, and says so', () => {
    const r = evaluate(3, ['ఉన్నాను', 'రాలేదు']);
    expect(r.auto).toBe(false);
    expect(r.viaAlt).toBe(true);
    expect(understood(r)).toBe(false);
  });
  it('the tester can overrule the parser, and undo it', () => {
    let r = evaluate(1, ['మీటింగ్']);
    expect(understood(r)).toBe(false);
    r = override(r, true);
    expect(r.manual).toBe(true);
    expect(understood(r)).toBe(true);
    r = override(r, false);
    expect(r.manual).toBeNull();
    expect(understood(r)).toBe(false);
  });
  it('an override that agrees with the parser leaves no override', () => {
    expect(override(evaluate(4, ['సరే']), true).manual).toBeNull();
  });
  it('the headline counts first tries by the parser; overrides and retries are reported apart', () => {
    const rs = [evaluate(1, ['మీటింగ్ మొదలు పెట్టు']), evaluate(2, ['రాలేదు']), override(evaluate(3, ['రాలే']), true), unheard(4, 'no-speech'), evaluate(1, ['మీటింగ్ మొదలు పెట్టు'], null, 2)];
    const t = tally(rs);
    expect(t).toMatchObject({ tried: 5, ok: 2, final: 3, overrides: 0, retried: 1 });
    expect(t.misses.map((m) => m.no)).toEqual([2, 4]);
  });
  it('a phrase that needed a second listen is not a first-try success', () => {
    expect(firstTry(evaluate(1, ['మీటింగ్ మొదలు పెట్టు'], null, 1))).toBe(true);
    expect(firstTry(evaluate(1, ['మీటింగ్ మొదలు పెట్టు'], null, 2))).toBe(false);
  });
  it('phrases not yet tried are not counted', () => {
    const rs: any[] = []; rs[2] = evaluate(3, ['రాలేదు']);
    expect(tally(rs)).toMatchObject({ tried: 1, ok: 1 });
  });
});

describe('csv export', () => {
  it('starts with a BOM so Excel reads Telugu, one header and one row per phrase tried', () => {
    const rs: any[] = []; rs[0] = evaluate(1, ['మీటింగ్ మొదలు పెట్టు']); rs[3] = unheard(4, 'no-speech');
    const csv = toCsv(rs, meta);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0].replace('﻿', '')).toBe('tester,phone,chrome,phrase_no,phrase,understood_first_try,'
      + 'heard,other_guesses,auto_check,manual_override,worked_on_other_guess,tries,listen_ms,understand_ms,error,mode,time,engine');
    expect(lines[1]).toContain('Anitha,"Redmi 9, ""old""",yes,1,మీటింగ్ మొదలు పెట్టు,yes,మీటింగ్ మొదలు పెట్టు');
    expect(lines[2]).toContain(',4,సరే,no,,,no,,no,1,,,no-speech');
    expect(lines[2]).toContain('no-speech,voice,2025-11-27T10:00:00.000Z');
  });
  it('writes listening and understanding milliseconds, empty when not measured', () => {
    const timed = { ...evaluate(2, ['ఉన్నాను'], 1234.6), understandMs: 0.25 };
    const rs: any[] = [timed, evaluate(3, ['రాలేదు'])];
    const [, a, b] = toCsv(rs, meta).trim().split('\r\n');
    expect(a).toContain(',no,1,1235,0.3,,voice,');
    expect(b).toContain(',no,1,,,,voice,');
    expect(evaluate(2, ['ఉన్నాను'], 10).understandMs).toBeGreaterThanOrEqual(0);
    expect(evaluate(2, ['ఉన్నాను']).listenMs).toBeNull();
  });
  it('writes which engine heard the phrase, empty when unknown', () => {
    const rs: any[] = [{ ...evaluate(1, ['మీటింగ్ మొదలు పెట్టు']), engine: 'pack' }, evaluate(2, ['ఉన్నాను'])];
    const [, a, b] = toCsv(rs, meta).trim().split('\r\n');
    expect(a.endsWith(',pack')).toBe(true);
    expect(b.endsWith('Z,')).toBe(true);
  });
  it('guesses and overrides are written out', () => {
    const r = override(evaluate(3, ['ఉన్నాను', 'రాలేదు']), true);
    const row = toCsv([undefined, undefined, r], { ...meta, sim: true }).trim().split('\r\n')[1];
    expect(row).toContain('ఉన్నాను,రాలేదు,no,yes,yes,1,,,,typed');
  });
});
