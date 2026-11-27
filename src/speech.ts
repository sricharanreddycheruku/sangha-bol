import type { Lang } from './ledger';
import { spoken } from './speechtest/numwords';

export type SpeechError = 'network' | 'not-allowed' | 'no-speech' | 'unsupported' | 'other';
export interface Listener {
  onResult(alts: string[]): void; onError(e: SpeechError): void; onEnd(): void;
  /** Words heard so far, before the speaker has paused. */
  onInterim?(text: string): void;
}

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

const IDLE_CAP_MS = 8000;
const HARD_MAX_MS = 30000;
/** Quiet after the last words before the session ends; long enough for a slow speaker to pause between fields. */
export const SILENCE_MS = 2500;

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
    const silence = () => { this.clear(1); this.timers[1] = window.setTimeout(() => r.stop(), SILENCE_MS); };
    let capTimer = () => {};
    r.onresult = (ev: any) => {
      if (this.rec !== r) return;
      silence();
      capTimer();
      const done: string[][] = [];
      const sofar: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        sofar.push(ev.results[i][0]?.transcript ?? '');
        if (ev.results[i].isFinal) done.push(Array.from(ev.results[i] as ArrayLike<any>).map((a: any) => a.transcript));
      }
      this.l?.onInterim?.(sofar.join(' ').trim());
      finals = joinFinals(done);
    };
    r.onerror = (ev: any) => {
      if (this.rec !== r) return;
      const map: Record<string, SpeechError> = { network: 'network', 'not-allowed': 'not-allowed', 'service-not-allowed': 'not-allowed', 'audio-capture': 'not-allowed', 'language-not-supported': 'unsupported', 'no-speech': 'no-speech' };
      this.fail(map[ev.error] ?? 'other');
    };
    r.onend = () => {
      if (this.rec !== r) return;
      const l2 = this.l;
      this.cleanup();
      if (!l2) return;
      if (finals.length) l2.onResult(finals); else l2.onError('no-speech');
      l2.onEnd();
    };
    // 8 s of quiet ends the session, but every new result restarts the count, up to a hard maximum
    const started = Date.now();
    capTimer = () => { this.clear(0); this.timers[0] = window.setTimeout(() => r.stop(), Math.max(0, Math.min(IDLE_CAP_MS, HARD_MAX_MS - (Date.now() - started)))); };
    capTimer();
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

// match on the language part, so an en-US voice counts as English
const langOf = (tag: string) => tag.replace('_', '-').split('-')[0].toLowerCase();
const hasLocale = (voices: SpeechSynthesisVoice[], l: Lang) => voices.some((v) => langOf(v.lang) === l);
const pickVoice = (voices: SpeechSynthesisVoice[], l: Lang) => voices.find((v) => v.lang.replace('_', '-') === LOCALE[l]) ?? voices.find((v) => langOf(v.lang) === l);

/** Languages this phone can speak, in the order Telugu, Hindi, English. Empty list means the voices have not loaded yet. */
export function voiceLangs(): Lang[] {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return (['te', 'hi', 'en'] as Lang[]).filter((l) => hasLocale(voices, l));
}

/** The language a voice will really speak: the chosen one, else Hindi, else English. */
export function voiceLang(lang: Lang): Lang {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return ([lang, 'hi', 'en'] as Lang[]).find((l) => hasLocale(voices, l)) ?? lang;
}

/** A little slower than normal speech, so a member can follow numbers. */
export const SPEECH_RATE = 0.8;

let utterSeq = 0;

/** True when nothing is being spoken or waiting to be spoken. */
export function speechIdle(): boolean {
  const synth = window.speechSynthesis;
  return !synth || (!synth.speaking && !synth.pending);
}

/**
 * Speak in the chosen language; fall back to Hindi or English voice. Amounts are said as words. Returns the language used.
 * onEnd runs once when this utterance finishes, or right away if there is nothing to speak with; an utterance replaced by a later one never calls it.
 */
export function speak(texts: Record<Lang, string>, lang: Lang, useLang?: Lang, onStart?: () => void, onEnd?: () => void): Lang | null {
  const synth = window.speechSynthesis;
  const seq = ++utterSeq;
  const end = onEnd ? () => { if (seq === utterSeq) onEnd(); } : undefined;
  if (!synth) { if (end) setTimeout(end, 0); return null; }
  const voices = synth.getVoices();
  const use = useLang ?? voiceLang(lang);
  synth.cancel();
  const text = spoken(texts[use], use);
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LOCALE[use];
  const v = pickVoice(voices, use);
  if (v) u.voice = v;
  u.rate = SPEECH_RATE;
  if (onStart) u.onstart = onStart;
  if (end) {
    // some phones never report the end (voice list not loaded yet): after a time estimated from the text,
    // keep checking while the phone still says it is speaking, and end once by 20 s at the latest
    let fired = false;
    const once = () => { if (!fired) { fired = true; end(); } };
    u.onend = once; u.onerror = once;
    const deadline = Date.now() + 20000;
    const check = () => {
      if (fired || seq !== utterSeq) return;
      if (!speechIdle() && Date.now() < deadline) { setTimeout(check, 400); return; }
      once();
    };
    setTimeout(check, Math.min(600 + 90 * text.length, 20000));
  }
  synth.speak(u);
  return use;
}

export type VoiceState = 'yes' | 'no' | 'unknown';

const VOICE_WAIT_MS = 3000;
const watched = new WeakMap<object, { waited: boolean }>();
const voiceListeners = new Set<() => void>();

// Chrome fills the voice list after the page loads and says so with "voiceschanged".
// Until then an empty list means "not known yet"; if nothing arrives within a few seconds it means "no voices".
function watchVoices(): { waited: boolean } | null {
  const synth = window.speechSynthesis;
  if (!synth) return null;
  let w = watched.get(synth);
  if (w) return w;
  w = { waited: false };
  watched.set(synth, w);
  const fire = () => voiceListeners.forEach((f) => f());
  synth.addEventListener?.('voiceschanged', fire);
  setTimeout(() => { w!.waited = true; fire(); }, VOICE_WAIT_MS);
  return w;
}

/** Whether a voice for this language exists; 'unknown' while the phone is still loading its voice list. */
export function voiceState(lang: Lang): VoiceState {
  const w = watchVoices();
  if (!w) return 'no';
  const v = window.speechSynthesis.getVoices();
  if (!v.length) return w.waited ? 'no' : 'unknown';
  return hasLocale(v, lang) ? 'yes' : 'no';
}

/** Call back when the voice list changes or the wait for it ends; returns the way to stop listening. */
export function onVoicesChanged(cb: () => void): () => void {
  watchVoices();
  voiceListeners.add(cb);
  return () => { voiceListeners.delete(cb); };
}

/** True only when a voice for this language is known to exist. */
export function hasVoice(lang: Lang): boolean {
  return voiceState(lang) === 'yes';
}
