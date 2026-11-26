import type { Lang } from './ledger';

export type SpeechError = 'network' | 'not-allowed' | 'no-speech' | 'unsupported' | 'other';
export interface Listener { onResult(alts: string[]): void; onError(e: SpeechError): void; onEnd(): void }

const LOCALE: Record<Lang, string> = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };

/**
 * One final result per pause. Earlier results are joined in front of each
 * guess of the last result, so nothing said before a pause is lost.
 */
export function joinFinals(results: string[][]): string[] {
  if (!results.length) return [];
  const head = results.slice(0, -1).map((r) => r[0]).join(' ');
  return results[results.length - 1].map((a) => (head ? head + ' ' + a : a));
}

/** Tap-to-talk recogniser. Simulated input goes through the same handler. */
class SpeechIn {
  private rec: any = null;
  private l: Listener | null = null;
  private timers: number[] = [];
  forcedError: SpeechError | null = null;

  get supported() {
    return !!((window as any).webkitSpeechRecognition || (window as any).SpeechRecognition);
  }
  get listening() { return !!this.l; }

  start(lang: Lang, l: Listener) {
    this.stop();
    window.speechSynthesis?.cancel();
    this.l = l;
    if (this.forcedError) { const e = this.forcedError; queueMicrotask(() => this.fail(e)); return; }
    if (simulated) return;
    const C = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    if (!C) { queueMicrotask(() => this.fail('unsupported')); return; }
    const r = new C();
    r.lang = LOCALE[lang];
    r.maxAlternatives = 5;
    r.interimResults = true;
    r.continuous = true;
    let finals: string[] = [];
    const silence = () => { this.clear(1); this.timers[1] = window.setTimeout(() => r.stop(), 1500); };
    r.onresult = (ev: any) => {
      silence();
      const done: string[][] = [];
      for (let i = 0; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) done.push(Array.from(ev.results[i] as ArrayLike<any>).map((a: any) => a.transcript));
      }
      finals = joinFinals(done);
    };
    r.onerror = (ev: any) => {
      const map: Record<string, SpeechError> = { network: 'network', 'not-allowed': 'not-allowed', 'service-not-allowed': 'not-allowed', 'audio-capture': 'not-allowed', 'language-not-supported': 'unsupported', 'no-speech': 'no-speech' };
      this.fail(map[ev.error] ?? 'other');
    };
    r.onend = () => {
      const l2 = this.l;
      this.cleanup();
      if (!l2) return;
      if (finals.length) l2.onResult(finals); else l2.onError('no-speech');
      l2.onEnd();
    };
    this.timers[0] = window.setTimeout(() => r.stop(), 8000);
    this.rec = r;
    try { r.start(); } catch { this.fail('other'); }
  }

  /** Feed typed text as if heard; "a | b" gives two alternatives. */
  simulate(text: string) {
    const l = this.l;
    this.cleanup();
    if (!l) return false;
    l.onResult(text.split('|').map((s) => s.trim()).filter(Boolean));
    l.onEnd();
    return true;
  }

  stop() { try { this.rec?.abort(); } catch { /* already stopped */ } this.cleanup(); }
  private clear(i: number) { if (this.timers[i]) clearTimeout(this.timers[i]); }
  private cleanup() { this.timers.forEach((t) => clearTimeout(t)); this.timers = []; this.rec = null; this.l = null; }
  private fail(e: SpeechError) { const l = this.l; this.stop(); l?.onError(e); l?.onEnd(); }
}

export let simulated = false;
export const setSimulated = (v: boolean) => { simulated = v; };
export const speechIn = new SpeechIn();

/** Speak in the chosen language; fall back to Hindi or English voice. Returns the language used. */
export function speak(texts: Record<Lang, string>, lang: Lang): Lang | null {
  const synth = window.speechSynthesis;
  if (!synth) return null;
  const voices = synth.getVoices();
  const order: Lang[] = [lang, 'hi', 'en'];
  const use = order.find((l) => voices.some((v) => v.lang.replace('_', '-').startsWith(LOCALE[l]))) ?? lang;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(texts[use]);
  u.lang = LOCALE[use];
  const v = voices.find((x) => x.lang.replace('_', '-').startsWith(LOCALE[use]));
  if (v) u.voice = v;
  u.rate = 0.9;
  synth.speak(u);
  return use;
}

export function hasVoice(lang: Lang): boolean {
  const v = window.speechSynthesis?.getVoices() ?? [];
  return v.length === 0 ? true : v.some((x) => x.lang.replace('_', '-').startsWith(LOCALE[lang]));
}
