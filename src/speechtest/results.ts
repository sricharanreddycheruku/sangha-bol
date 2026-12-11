import { csvCell as cell } from '../ledger';
import { PHRASES } from './phrases';

/** What happened for one phrase. "auto" is the parser's verdict on the top guess; "manual" is the tester's override. */
export interface Result {
  no: number;
  heard: string;
  alts: string[];
  auto: boolean;
  manual: boolean | null;
  /** a lower-ranked guess would have worked, though the first one did not */
  viaAlt: boolean;
  /** how many listens this phrase took; only 1 counts as a first try */
  tries: number;
  /** ms from mic start to the final result, and ms the parser took; null when not measured */
  listenMs: number | null;
  understandMs: number | null;
  error?: string;
  /** what heard it: sarvam / wispr (online service), browser, on-phone (Chrome's own offline pack) or pack (the voice pack) */
  engine?: string;
}

export interface Meta { tester: string; phone: string; chrome: boolean; sim: boolean; at: string }

/** Judge what the recogniser gave back. Only the top guess counts as a first-try success. */
export function evaluate(no: number, alts: string[], listenMs: number | null = null, tries = 1): Result {
  const p = PHRASES[no - 1];
  const heard = alts[0] ?? '';
  const t0 = performance.now();
  const auto = !!heard && p.ok(heard);
  const viaAlt = !auto && alts.slice(1).some((a) => p.ok(a));
  const understandMs = listenMs === null ? null : performance.now() - t0;
  return { no, heard, alts: alts.slice(1), auto, manual: null, viaAlt, tries, listenMs, understandMs };
}

/** A phrase where the recogniser gave nothing: counted as missed. */
export const unheard = (no: number, error: string, tries = 1): Result => ({ no, heard: '', alts: [], auto: false, manual: null, viaAlt: false, tries, listenMs: null, understandMs: null, error });

export const understood = (r: Result) => r.manual ?? r.auto;
/** The headline measure: the first listen, judged by the parser alone (retries and the tester's override do not change it). */
export const firstTry = (r: Result) => r.tries === 1 && r.auto;

/** Set the tester's verdict; choosing what the parser already said clears the override. */
export const override = (r: Result, value: boolean): Result => ({ ...r, manual: value === r.auto ? null : value });

export function tally(results: (Result | undefined)[]) {
  const done = results.filter((r): r is Result => !!r);
  return {
    tried: done.length,
    /** understood on the first listen, by the parser's own check */
    ok: done.filter(firstTry).length,
    /** understood after the tester's check */
    final: done.filter(understood).length,
    overrides: done.filter((r) => r.manual !== null).length,
    retried: done.filter((r) => r.tries > 1).length,
    misses: done.filter((r) => !understood(r)),
  };
}

/** whole ms for listening, one decimal for the parser (it takes under a millisecond) */
const ms = (v: number | null, d = 0) => (v === null ? '' : v.toFixed(d));
const yn = (b: boolean) => (b ? 'yes' : 'no');

/** One row per phrase tried, in the columns of the results table in the test kit. */
export function toCsv(results: (Result | undefined)[], meta: Meta): string {
  const head = ['tester', 'phone', 'chrome', 'phrase_no', 'phrase', 'understood_first_try', 'heard', 'other_guesses', 'auto_check', 'manual_override', 'worked_on_other_guess', 'tries',
    'listen_ms', 'understand_ms', 'error', 'mode', 'time', 'engine'];
  const rows = results.filter((r): r is Result => !!r).map((r) => [
    meta.tester, meta.phone, yn(meta.chrome), r.no, PHRASES[r.no - 1].text, yn(firstTry(r)), r.heard, r.alts.join(' | '),
    yn(r.auto), r.manual === null ? '' : yn(r.manual), yn(r.viaAlt), r.tries, ms(r.listenMs), ms(r.understandMs, 1), r.error ?? '', meta.sim ? 'typed' : 'voice', meta.at, r.engine ?? '',
  ]);
  return '﻿' + [head, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
