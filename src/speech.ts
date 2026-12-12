import type { Lang } from './ledger';
import { LANGS, LOCALE, isoOf, pickText, type Texts } from './lang';
import { spoken } from './speechtest/numwords';
import { hasCmd, tokenize } from './parser';
import { wisprDown, wisprUp } from './wispr';
import { localReady, useLocal } from './ondevice';
import { packReady } from './voicepack/store';
import { onVoicePackChange, scanVoicePacks, voicePackReady } from './voicepack/sayStore';
import { sayOffline, warmVoicePack } from './voicepack/say';
import { VOICES } from './voicepack/piper';
import { capsKnown, clipFor, fetchTts, ttsReady, sttVia, serverCached, getVoiceChoice, hasClips, loadCaps, loadClips, markDown, onCaps, sarvamUp, sarvamVoices,
  setVoiceChoice, transcribe, wrongScript, VOICE_LABELS, type VoicePath } from './sarvam';

export { getVoiceChoice, setVoiceChoice };
// in the browser, ask the server whether the Sarvam voice is on and look for recorded clips and offline voices,
// once the page has loaded so the first screen paints sooner
const inBrowser = typeof location !== 'undefined';
if (inBrowser) {
  const ask = () => setTimeout(() => { loadCaps(); loadClips(); void scanVoicePacks(); }, 0);
  if (document.readyState === 'complete') ask(); else addEventListener('load', ask, { once: true });
  // loading the offline voice takes seconds, so it is loaded as soon as it would be used, not at the first read-back
  const warm = () => (Object.keys(VOICES) as Lang[]).forEach((l) => { if (offlineVoiceFirst(l)) void warmVoicePack(l); });
  onVoicePackChange(warm);
  addEventListener('offline', warm);
}

export type SpeechError = 'network' | 'not-allowed' | 'no-speech' | 'unsupported' | 'other';
export interface Listener {
  onResult(alts: string[]): void; onError(e: SpeechError): void; onEnd(): void;
  /** Words heard so far, before the speaker has paused. */
  onInterim?(text: string): void;
  /** The recorder measured a soft voice or a loud room on this take; called before onResult or onError. */
  onQuiet?(level: 'quiet' | 'noisy'): void;
  /** The recording has stopped and is being turned into words. */
  onSending?(): void;
  /** Audio is really being captured now; the listening indicator waits for this. */
  onOpen?(): void;
}

export type TakeLevel = 'ok' | 'quiet' | 'noisy';
/**
 * Room level (rms, after the browser's noise suppression) at or above which the room itself is too loud, as with a
 * fan close by or many voices. A loud fan measured 0.039 in a headless test, a moderate one 0.005, a quiet room 0.003.
 */
export const NOISY_FLOOR = 0.03;
/** Voice peak (rms) below which speech that was heard is still too soft. */
export const SOFT_PEAK = 0.03;
/** The level that counts as speech over a room with this noise level. */
export const speechLevel = (floor: number) => Math.max(0.015, floor * 2.5);

/**
 * How one recording sounded, from the level at the start, the loudest moment and the room level measured
 * over the whole take: 'noisy' when the room is loud, 'quiet' when speech was heard but stayed soft, else 'ok'.
 */
export function quietTake(floor: number, peak: number, room = floor): TakeLevel {
  if (room >= NOISY_FLOOR) return 'noisy';
  if (peak > speechLevel(floor) && peak < Math.max(SOFT_PEAK, floor * 4)) return 'quiet';
  return 'ok';
}

/**
 * The room's own level over a take: the quietest tenth of the 100 ms levels, which falls between words.
 * The first 300 ms alone cannot tell, because noise suppression has not settled yet and a voice may start at the tap.
 */
export function roomLevel(levels: number[]): number {
  if (!levels.length) return 0;
  const s = [...levels].sort((a, b) => a - b);
  return s[Math.floor(s.length / 10)];
}


/**
 * One final result per pause. Earlier results are joined in front of each
 * guess of the last result, so nothing said before a pause is lost. A pause is kept
 * as a comma, so a list of names said with pauses still comes out as a list.
 * Chrome on Android can give the same final twice, or again with more words on the end: a result that repeats
 * or grows the one before it replaces it, so "100" never becomes "100 , 100".
 */
export function joinFinals(results: string[][]): string[] {
  const kept: string[][] = [];
  for (const r of results) {
    const prev = kept[kept.length - 1];
    if (prev) {
      const a = wordsOf(prev[0] ?? ''), b = wordsOf(r[0] ?? '');
      if (startsWithWords(b, a)) { kept[kept.length - 1] = r; continue; }
      if (startsWithWords(a, b)) continue;
    }
    kept.push(r);
  }
  if (!kept.length) return [];
  const head = kept.slice(0, -1).map((r) => r[0]).join(' , ');
  return kept[kept.length - 1].map((a) => (head ? head + ' , ' + a : a));
}
const wordsOf = (s: string) => s.toLowerCase().replace(/[.,!?।|]/g, ' ').split(/\s+/).filter(Boolean);
const startsWithWords = (a: string[], b: string[]) => b.length <= a.length && b.every((w, i) => a[i] === w);

/** Sound over the speech line for this long, within the last half second, before a recording counts as speech. */
export const VOICED_MS = 250;
const TICK_MS = 100;
/** True when the recent level checks (one per 100 ms, true when over the line) hold enough sound to be a voice, not a tap or a knock. */
export function voiced(loud: boolean[]): boolean {
  return loud.slice(-5).filter(Boolean).length * TICK_MS >= VOICED_MS;
}

/** An answer whose first words came this soon after a read-back ended is the phone hearing itself. */
export const ECHO_MS = 800;
/**
 * True when what was heard is the read-back just spoken coming back: first words within ECHO_MS of its end, or
 * 60% or more of the words heard are in it. A short yes, no or wrong (cmd) is only dropped by the time rule,
 * since it is often a word of the question itself.
 */
export function isEcho(heard: string, spokenWords: string[], gapMs: number, cmd = false): boolean {
  if (gapMs >= 0 && gapMs < ECHO_MS) return true;
  if (cmd) return false;
  const w = wordsOf(heard);
  if (!w.length) return false;
  const said = new Set(spokenWords);
  return w.filter((x) => said.has(x)).length / w.length >= 0.6;
}
// time for in-page intervals: never steps back when the phone sets its wall clock
const mono = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
// the read-back that just ended, until the next take has been heard
let lastSpoke: { words: string[]; at: number } | null = null;
const spokeEnded = (texts: string[]) => { lastSpoke = { words: texts.flatMap(wordsOf), at: mono() }; };

const IDLE_CAP_MS = 8000;
const HARD_MAX_MS = 30000;
const RESULT_WAIT_MS = 5000;
/** The recorder's own wait for the words: the audio goes to a server, which may need a second provider. */
const REC_RESULT_WAIT_MS = 8000;
// the offline pack loads its model on the first take, which can take a while on a slow phone
const PACK_RESULT_WAIT_MS = 20000;
/** Quiet after speech made of several separate bursts: a slow speaker pausing between answers. */
export const REC_SILENCE_BURSTS_MS = 1400;
/** Quiet after the last words before the session ends; long enough for a slow speaker to pause between fields. */
export const SILENCE_MS = 1600;
/** Quiet after a final "yes" or "no" alone: nothing more follows such a reply, so it is sent sooner. */
export const QUICK_SILENCE_MS = 1000;
const quickReply = (t: string) => t.split(/\s+/).length <= 3 && (hasCmd(t, 'yes') || hasCmd(t, 'no'));
/** Quiet after a final that is one complete attendance answer ("present", "Lakshmi absent"). */
export const ANSWER_SILENCE_MS = 700;
/** Quiet after a final with several answers: the next member's answer may still follow. */
export const ANSWERS_SILENCE_MS = 1100;
/** Quiet after any other final: the recogniser has settled the words, only a continuation is awaited. */
export const FINAL_SILENCE_MS = 1300;
const answerCount = (t: string) => tokenize(t).filter((k) => k.t === 'cmd' && (k.c === 'present' || k.c === 'absent')).length;
/** How long to wait after a settled final before ending the take. */
export function finalSilence(text: string): number {
  if (quickReply(text)) return QUICK_SILENCE_MS - 200;
  const n = answerCount(text);
  if (n === 1) return ANSWER_SILENCE_MS;
  if (n > 1) return ANSWERS_SILENCE_MS;
  return FINAL_SILENCE_MS;
}

/** Latin results in a row with no number, field or command word before Telugu or Hindi is judged not heard. */
export const LATIN_MISS_LIMIT = 3;
let latinMisses = 0;
/**
 * Telugu speech often comes back in Latin letters ("OK", "meeting modalu pettu") and the parser reads it,
 * so such a result is always passed on. Only several Latin results in a row that carry nothing the app
 * knows mean the browser cannot hear this language.
 */
export function latinUnheard(finals: string[], lang: Lang): boolean {
  if (!finals.length || !wrongScript(finals, lang)) { latinMisses = 0; return false; }
  if (finals.some((x) => tokenize(x).some((k) => k.t !== 'word' && k.t !== 'sep'))) { latinMisses = 0; return false; }
  if (++latinMisses < LATIN_MISS_LIMIT) return false;
  latinMisses = 0;
  return true;
}
/** Quiet after speech before a Sarvam recording is sent. */
export const REC_SILENCE_MS = 1000;
/** A mic kept open this long after a take, so the next answer starts recording at once. */
const MIC_LINGER_MS = 12000;
/** Highest room level the recorder will assume; above it a loud voice at the tap would hide all speech. */
const ROOM_CAP = 0.02;
const REC_MAX_MS = 25000;

// the last take's mic, kept open for a short while: opening a mic can take a second on some phones
let parked: { s: MediaStream; t: number } | null = null;
export function dropMic() {
  if (!parked) return;
  clearTimeout(parked.t);
  parked.s.getTracks().forEach((t) => t.stop());
  parked = null;
}
function parkMic(s: MediaStream) {
  dropMic();
  // releasing a mic while the app is speaking can switch the phone's audio route and clip the voice: it waits
  const lapse = () => { if (audioBusy || !speechIdle()) { if (parked) parked.t = setTimeout(lapse, 1000) as unknown as number; return; } dropMic(); };
  parked = { s, t: setTimeout(lapse, MIC_LINGER_MS) as unknown as number };
}
function takeMic(): MediaStream | null {
  const p = parked;
  if (!p) return null;
  clearTimeout(p.t); parked = null;
  if (p.s.getTracks().every((t) => t.readyState !== 'ended')) return p.s;
  p.s.getTracks().forEach((t) => t.stop());
  return null;
}

// browsers name Odia or-IN; Sarvam calls it od-IN
const webLocale = (l: Lang) => (l === 'od' ? 'or-IN' : LOCALE[l]);

const recSupported = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  && typeof (window as any).AudioContext !== 'undefined';
const REC_TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];

// with Gemini as the server's listener, Hindi and English stay on the browser's own recogniser, which hears them
// well and costs no quota; the other eight languages go to Gemini first. Sarvam hears all ten.
const webSpeech = () => typeof window !== 'undefined' && !!((window as any).webkitSpeechRecognition || (window as any).SpeechRecognition);
/** Which recogniser the next listen in this language uses. */
export function micPath(lang?: Lang): 'sarvam' | 'wispr' | 'browser' | 'pack' {
  if (simulated || !recSupported()) return 'browser';
  // with no internet only the phone can hear: Chrome's own on-phone pack, else the downloaded voice pack
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return lang && !localReady(lang) && packReady(lang) ? 'pack' : 'browser';
  }
  const server = sarvamUp('stt') && !(sttVia() === 'gemini' && (lang === 'hi' || lang === 'en') && webSpeech());
  return server ? 'sarvam' : wisprUp() ? 'wispr' : 'browser';
}

// the words of the last take, shown on screen so a mishearing is plain to see, until the next take or the next member
let heardText = '';
const heardSubs = new Set<() => void>();
export const lastHeard = () => heardText;
export function onHeard(cb: () => void): () => void { heardSubs.add(cb); return () => { heardSubs.delete(cb); }; }
const setHeard = (t: string) => { if (t === heardText) return; heardText = t; heardSubs.forEach((f) => f()); };
export const clearHeard = () => setHeard('');
// counts every outside stop of the phone's speech (the mic opened, the stop button), so lines queued after it are dropped
let hushed = 0;

/** Length of the mic tones, and the wait after the open tone before the mic is used, so the tone is never recorded. */
// the mic level for the bar beside the mic: rms on the recorder path; the browser recogniser only says when sound
// and speech start and stop, so that path shows a steady middle level while she speaks
const levelSubs = new Set<(v: number) => void>();
export function onMicLevel(cb: (v: number) => void): () => void { levelSubs.add(cb); return () => { levelSubs.delete(cb); }; }
const micLevel = (v: number) => levelSubs.forEach((cb) => cb(v));
/** rms levels that light one more of the five bars */
export const LEVEL_STEPS = [0.004, 0.01, 0.02, 0.04, 0.08];
export const levelBars = (v: number) => LEVEL_STEPS.filter((x) => v >= x).length;

export const TONE_MS = 70;
export const TONE_GAP_MS = TONE_MS + 60;
let toneCtx: AudioContext | null = null;
// the sample meeting (?play) and typed speech (?sim) stay silent
const quietPage = () => typeof location !== 'undefined' && /[?&](play|sim)(=|&|$)/.test(location.search);
// Chrome on Android plays its own sounds when its recogniser starts and stops
const ownBeeps = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent ?? '');

/**
 * A short soft beep: 880 Hz when the mic opens, 520 Hz when it closes. Silent in the sample meeting, with typed
 * speech, while the app is speaking and where Web Audio is missing. Returns true when it played; never throws.
 */
export function tone(kind: 'open' | 'close'): boolean {
  try {
    if (quietPage() || simulated || !speechIdle()) return false;
    const C = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
    if (!C) return false;
    if (!toneCtx || toneCtx.state === 'closed') toneCtx = new C() as AudioContext;
    const c = toneCtx;
    c.resume?.().catch(() => {});
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = kind === 'open' ? 880 : 520;
    const t0 = c.currentTime, t1 = t0 + TONE_MS / 1000;
    // a quick fade in and out, so the beep does not click
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.08, t0 + 0.01);
    g.gain.linearRampToValueAtTime(0, t1);
    o.connect(g).connect(c.destination);
    o.start(t0); o.stop(t1);
    return true;
  } catch { return false; }
}

/**
 * A short buzz when the mic opens (one pulse) and closes (two), so she can feel it in a loud room. Same silence rules as
 * the tone, and only after the page has been tapped (Chrome refuses it before). Returns true when it buzzed.
 */
export function micBuzz(kind: 'open' | 'close'): boolean {
  try {
    if (quietPage() || simulated || navigator.userActivation?.hasBeenActive === false || !navigator.vibrate) return false;
    return navigator.vibrate(kind === 'open' ? 30 : [20, 60, 20]);
  } catch { return false; }
}

// the line saying the voice goes to the speech service, shown on the recorder path until the first take is sent
const NOTICE_KEY = 'sb-voice-notice';
let noticeMem = false;
const noticeSubs = new Set<() => void>();
const noticeSeen = () => { if (noticeMem) return true; try { return localStorage.getItem(NOTICE_KEY) === '1'; } catch { return false; } };
/**
 * True while the voice notice should be on screen: nothing was sent yet, and the recorder sends audio to the server
 * or the browser's own recogniser sends it to its speech service.
 */
export function noticeDue(): boolean {
  return !quietPage() && !simulated && (typeof navigator === 'undefined' || navigator.onLine !== false)
    && (micPath() !== 'browser' || (typeof window !== 'undefined' && speechIn.supported)) && !noticeSeen();
}
/** Call back when the notice may have changed (first take sent, server answer arrived); returns the way to stop. */
export function onNotice(cb: () => void): () => void {
  noticeSubs.add(cb);
  const off = onCaps(cb);
  return () => { noticeSubs.delete(cb); off(); };
}
function noticeDone() {
  if (noticeSeen()) return;
  // a private window that blocks storage still keeps it for this visit
  try { localStorage.setItem(NOTICE_KEY, '1'); } catch { noticeMem = true; }
  noticeSubs.forEach((f) => f());
}

/** Tap-to-talk recogniser. Simulated input goes through the same handler. */
class SpeechIn {
  private rec: any = null;
  private l: Listener | null = null;
  private timers: number[] = [];
  // the open tone played for this listen, so the close tone follows when the mic is let go
  private opened = false;
  // ends this take now and sends what was heard; false when nothing was heard yet
  private now: (() => boolean) | null = null;
  private generation = 0;
  forcedError: SpeechError | null = null;
  // the read-back the last browser take followed, kept for one check of the answer it gave
  private echo: { words: string[]; gap: number; at: number } | null = null;
  private openedAt = 0;

  /**
   * True when the answer just heard is the app's own read-back coming back through the mic; checked once per take.
   * cmd: the answer is only a yes, no or wrong.
   */
  echoOf(text: string, cmd: boolean): boolean {
    const e = this.echo;
    this.echo = null;
    return !!e && mono() - e.at < 1000 && isEcho(text, e.words, e.gap, cmd);
  }

  /** The mic opened less than 300 ms ago, so a tap now was meant to open it, not to end the take. */
  get fresh() { return !!this.l && mono() - this.openedAt < 300; }

  get supported() {
    return !!((window as any).webkitSpeechRecognition || (window as any).SpeechRecognition);
  }
  get listening() { return !!this.l; }

  start(lang: Lang, l: Listener) {
    this.stop();
    hushed++;
    window.speechSynthesis?.cancel();
    // never opens while the app is in the background: the take ends at once, with nothing heard
    if (pageHidden()) { queueMicrotask(() => l.onEnd()); return; }
    this.l = l;
    this.echo = null;
    this.openedAt = mono();
    if (this.forcedError) { this.failLater(this.forcedError); return; }
    if (simulated) { l.onOpen?.(); return; }
    const path = micPath(lang);
    if (path !== 'browser') { this.record(lang, l, path); return; }
    this.startBrowser(lang, l);
  }

  /** Records with the mic, ends after a pause, and sends the audio to Sarvam in the app's language. */
  private record(lang: Lang, l: Listener, path: 'sarvam' | 'wispr' | 'pack' = 'sarvam') {
    let stream: MediaStream | null = null, ctx: AudioContext | null = null, mr: MediaRecorder | null = null;
    let tick = 0;
    let sending = false;
    let level: TakeLevel = 'ok';
    const tell = (l2: Listener) => { if (level !== 'ok') l2.onQuiet?.(level); };
    // the line this take follows: an answer made mostly of its words is the phone hearing itself
    const after = lastSpoke;
    lastSpoke = null;
    const release = () => {
      clearInterval(tick);
      try { if (mr && mr.state !== 'inactive') mr.stop(); } catch { /* already stopped */ }
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      stream = null; ctx = null;
    };
    // stop() and a new start() call abort(); the mic is always released, so two mics are never open
    const token = { abort: release };
    this.rec = token;
    const recover = (e: any) => {
      if (this.rec !== token) return;
      if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') { this.fail('not-allowed'); return; }
      token.abort(); this.rec = null;
      if (this.browserDeaf(lang)) { this.fail('network'); return; }
      this.startBrowser(lang, l);
    };
    // made inside the tap, so the browser lets it run; it measures the level for the pause check
    try { ctx = new AudioContext(); ctx.resume().catch(recover); }
    catch (e) { recover(e); return; }
    let capture: Promise<MediaStream>;
    try { const warm = takeMic(); capture = warm ? Promise.resolve(warm) : navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { recover(e); return; }
    capture.then((s) => {
      if (this.rec !== token) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      const type = REC_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
      mr = type ? new MediaRecorder(s, { mimeType: type }) : new MediaRecorder(s);
      const chunks: Blob[] = [];
      mr.onerror = () => { if (this.rec === token) this.fail('other'); };
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = () => {
        if (this.rec !== token || !sending) return;
        this.clear(0);
        const blob = new Blob(chunks, { type: mr?.mimeType || type || 'audio/webm' });
        if (path !== 'pack') noticeDone();
        (path === 'wispr' ? import('./wisprStream').then((m) => m.wisprTranscribe(blob, lang))
          : path === 'pack' ? import('./voicepack/listen').then((m) => m.packTranscribe(blob, lang))
          // Gemini alone answers in 1-3 s; a take still waiting after 7 s goes to the browser recogniser
          : transcribe(blob, lang, sttVia() === 'gemini' ? 7000 : 12000)).then((text) => {
          if (this.rec !== token) return;
          const l2 = this.l; this.cleanup();
          if (!l2) return;
          tell(l2);
          this.echo = after && text ? { words: after.words, gap: -1, at: mono() } : null;
          if (text) { setHeard(text); l2.onResult([text]); } else l2.onError('no-speech');
          l2.onEnd();
        }, (e) => {
          if (this.rec !== token) return;
          // the next listen uses the browser recogniser: for a minute, or for the session if the server refused
          if (path === 'wispr') wisprDown(e); else if (path === 'sarvam') markDown('stt', e);
          // a busy or failed server (a 429 on the free tier) hands this take to the browser recogniser without a word
          if (this.supported && this.l && !this.browserDeaf(lang)) { const l2 = this.l; this.clear(0); this.rec = null; this.startBrowser(lang, l2); return; }
          this.fail(this.browserDeaf(lang) ? 'network' : 'other');
        });
      };
      if (!ctx) return;
      const meter = ctx;
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(s).connect(an);
      const buf = new Float32Array(an.fftSize);
      let started = mono();
      let floor = 0, heard = false, loudAt = 0, peak = 0, bursts = 0, lastOver = 0, wasOver = false;
      const levels: number[] = [];
      // the levels of the first 300 ms, and one over-the-line check per tick after them
      let early: number[] | null = [];
      const loud: boolean[] = [];
      const finish = () => {
        if (this.rec !== token || sending) return;
        level = quietTake(floor, peak, roomLevel(levels)); sending = true;
        // no answer from the recogniser in time: the take fails and the screen offers a retry
        this.timers[0] = window.setTimeout(() => { if (this.rec === token) this.fail('other'); }, path === 'pack' ? PACK_RESULT_WAIT_MS : REC_RESULT_WAIT_MS);
        this.l?.onInterim?.(''); this.l?.onSending?.();
        if (this.rec !== token) return;
        clearInterval(tick);
        try { mr?.stop(); } catch { this.fail('other'); return; }
        const keep = stream; stream = null;
        release(); this.shut();
        if (keep) parkMic(keep);
      };
      const rec = mr;
      const begin = () => {
        if (this.rec !== token) return;
        // the open tone plays alongside the recording; level checks begin once it is over
        started = mono() + (this.opened ? TONE_GAP_MS : 0);
        const clock = meter.currentTime;
        this.now = () => { if (sending) return true; if (!heard) return false; finish(); return true; };
        try { rec.start(250); } catch (e) { recover(e); return; }
        this.l?.onOpen?.();
        tick = window.setInterval(() => {
          an.getFloatTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += v * v;
          const rms = Math.sqrt(sum / buf.length);
          micLevel(rms);
          const now = mono();
          if (now < started) return;
          // the first 300 ms give the room's noise level: their quietest moment, capped, so a voice that starts at the
          // tap is not taken for the room; that voice is then checked against the line like any later sound
          if (now - started < 300) { early?.push(rms); return; }
          const check = (v: number) => {
            peak = Math.max(peak, v);
            const over = v > speechLevel(floor);
            loud.push(over);
            // a soft word ending still counts as speech, so a take is not cut inside a sentence
            if (over || v > Math.max(0.008, floor * 1.6)) loudAt = now;
            if (over && !wasOver && now - lastOver > 250) bursts++;
            wasOver = over;
            if (over) lastOver = now;
            // one loud moment is a tap or a knock; speech holds for about 250 ms
            if (!heard && voiced(loud)) heard = true;
            if (heard && over) this.l?.onInterim?.('…');
          };
          if (early) {
            floor = early.length ? Math.min(ROOM_CAP, ...early) : 0;
            early.forEach(check);
            early = null;
          }
          levels.push(rms);
          check(rms);
          if (heard && now - loudAt > (bursts >= 2 ? REC_SILENCE_BURSTS_MS : REC_SILENCE_MS)) finish();
          // some sound came in but never crossed the speech line, or the level meter's clock stood still for over a
          // second (it started late, as after a phone call, or never ran) so it may have missed the voice: send it
          // anyway, the recogniser decides
          else if (!heard && now - started > IDLE_CAP_MS && (peak > 0.01 || meter.currentTime - clock < (now - started) / 1000 - 1)) finish();
          else if (!heard && now - started > IDLE_CAP_MS) {
            level = quietTake(floor, peak, roomLevel(levels));
            const l2 = this.l; token.abort(); this.cleanup();
            if (l2) tell(l2);
            l2?.onError('no-speech'); l2?.onEnd();
          }
          else if (now - started > REC_MAX_MS) finish();
        }, 100);
      };
      this.opened = tone('open'); micBuzz('open');
      begin();
    }).catch(recover);
  }

  /** With no internet the browser recogniser hears nothing unless Chrome's on-phone pack is in: the keypad is better. */
  private browserDeaf(lang: Lang) { return navigator.onLine === false && !localReady(lang); }

  private startBrowser(lang: Lang, l: Listener) {
    this.l = l;
    const C = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    if (!C) { this.failLater('unsupported'); return; }
    let r: any;
    try { r = new C(); } catch { this.fail('other'); return; }
    r.lang = webLocale(lang);
    // offline, Chrome's on-phone pack does the hearing
    if (navigator.onLine === false && localReady(lang)) useLocal(r);
    r.maxAlternatives = 5;
    r.interimResults = true;
    r.continuous = true;
    let finals: string[] = [];
    let words = false;
    // Chrome on Android can end the session on its own mid-answer: it is started once more, keeping the finals so far
    let before: string[][] = [], doneNow: string[][] = [], partial = false, lastAt = 0, ours = false, again = false;
    // the read-back this take follows, and how soon after its end the first words came
    const after = lastSpoke;
    lastSpoke = null;
    let gap = -1;
    // the session is ending after words were heard: the last words are still being turned into text
    const end = () => {
      if (this.rec !== r || ours) return;
      ours = true;
      if (words) this.l?.onSending?.();
      // the recogniser never ends on its own: what was heard so far is used
      this.timers[2] = window.setTimeout(() => { if (this.rec !== r) return; try { r.abort(); } catch { /* ended */ } deliver(); }, RESULT_WAIT_MS);
      try { r.stop(); } catch { this.fail('other'); }
    };
    const silence = (ms = SILENCE_MS) => { this.clear(1); this.timers[1] = window.setTimeout(end, ms); };
    let capTimer = () => {};
    this.now = () => { if (!words) return false; this.clear(0); this.clear(1); end(); return true; };
    r.onsoundstart = () => { if (this.rec === r) micLevel(0.012); };
    r.onspeechstart = () => { if (this.rec === r) micLevel(0.03); };
    r.onspeechend = () => { if (this.rec === r) micLevel(0.004); };
    r.onresult = (ev: any) => {
      if (this.rec !== r) return;
      capTimer();
      const done: string[][] = [];
      const sofar: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        sofar.push(ev.results[i][0]?.transcript ?? '');
        if (ev.results[i].isFinal) done.push(Array.from(ev.results[i] as ArrayLike<any>).map((a: any) => a.transcript));
      }
      const now = sofar.join(' ').trim();
      if (now && !words && after) gap = mono() - after.at;
      if (now) { words = true; opened(); }
      this.l?.onInterim?.(now);
      doneNow = done; partial = done.length < ev.results.length; lastAt = mono();
      finals = joinFinals([...before, ...done]);
      silence(!partial && finals.length ? finalSilence(finals[0]) : SILENCE_MS);
    };
    r.onerror = (ev: any) => {
      if (this.rec !== r) return;
      const map: Record<string, SpeechError> = { network: 'network', 'not-allowed': 'not-allowed', 'service-not-allowed': 'not-allowed', 'audio-capture': 'not-allowed', 'language-not-supported': 'unsupported', 'no-speech': 'no-speech' };
      const e = map[ev.error] ?? 'other';
      // the signal dropped after some words were already turned into text: those words are still used
      if (finals.length && (e === 'network' || e === 'other' || e === 'no-speech')) { try { r.abort(); } catch { /* stopped */ } deliver(); return; }
      this.fail(e);
    };
    const deliver = () => {
      const l2 = this.l;
      this.cleanup();
      if (words && navigator.onLine !== false) noticeDone();
      if (!l2) return;
      this.echo = after && finals.length ? { words: after.words, gap, at: mono() } : null;
      if (latinUnheard(finals, lang)) l2.onError('unsupported');
      else if (finals.length) { setHeard(finals[0]); l2.onResult(finals); } else l2.onError('no-speech');
      l2.onEnd();
    };
    r.onend = () => {
      if (this.rec !== r) return;
      if (!ours && !again && words && partial && mono() - lastAt < SILENCE_MS) {
        again = true; before = [...before, ...doneNow]; doneNow = []; partial = false;
        try { r.start(); return; } catch { /* could not start again: use what was heard */ }
      }
      deliver();
    };
    // 8 s of quiet ends the session, but every new result restarts the count, up to a hard maximum
    const started = mono();
    capTimer = () => { this.clear(0); this.timers[0] = window.setTimeout(end, Math.max(0, Math.min(IDLE_CAP_MS, HARD_MAX_MS - (mono() - started)))); };
    capTimer();
    this.rec = r;
    // the indicator shows when the browser says it is listening; a browser without the event counts from the start call
    let open = false;
    const opened = () => { if (open || this.rec !== r) return; open = true; this.clear(3); this.l?.onOpen?.(); };
    const noEvent = !('onaudiostart' in r);
    r.onaudiostart = opened;
    // capture starts at once; the short open tone plays alongside it
    try { r.start(); } catch { this.fail('other'); return; }
    this.opened = !ownBeeps() && tone('open'); micBuzz('open');
    if (noEvent) opened(); else this.timers[3] = window.setTimeout(opened, 2500);
  }

  /** Feed typed text as if heard; "a | b" gives two alternatives. */
  simulate(text: string) {
    const l = this.l;
    this.stop();
    this.echo = null;
    if (!l) return false;
    const alts = text.split('|').map((s) => s.trim()).filter(Boolean);
    setHeard(alts[0] ?? '');
    l.onResult(alts);
    l.onEnd();
    return true;
  }

  /** The speaker tapped the mic when done: send what was heard now. False when nothing was heard yet. */
  done(): boolean { return this.now?.() ?? false; }

  stop() {
    const rec = this.rec;
    this.generation++; this.cleanup();
    try { rec?.abort(); } catch { /* already stopped */ }
  }
  /** The app went to the background: the take is dropped unsent and ends, so the screen shows the tap button again. */
  leave() { const l = this.l; this.stop(); l?.onEnd(); }
  private clear(i: number) { if (this.timers[i]) clearTimeout(this.timers[i]); }
  private cleanup() { this.timers.forEach((t) => clearTimeout(t)); this.timers = []; this.rec = null; this.l = null; this.now = null; this.shut(); micLevel(0); }
  /** The close tone, once, when an open tone was played for this listen. */
  private shut() { if (this.opened) { this.opened = false; tone('close'); micBuzz('close'); } }
  private failLater(e: SpeechError) {
    const generation = this.generation;
    queueMicrotask(() => { if (generation === this.generation) this.fail(e); });
  }
  private fail(e: SpeechError) { const l = this.l; this.stop(); dropMic(); l?.onError(e); l?.onEnd(); }
}

export let simulated = false;
export const setSimulated = (v: boolean) => { simulated = v; };
export const speechIn = new SpeechIn();

function pageHidden() { return typeof document !== 'undefined' && document.visibilityState === 'hidden'; }
// an app switch or a phone call: whatever the mic hears meanwhile is never used, and the phone stops speaking
if (typeof document !== 'undefined' && typeof window !== 'undefined' && window.addEventListener) {
  const away = (e: Event) => {
    if (e.type !== 'pagehide' && !pageHidden()) return;
    speechIn.leave();
    dropMic();
    window.speechSynthesis?.cancel();
  };
  document.addEventListener('visibilitychange', away);
  window.addEventListener('pagehide', away);
}

// match on the language part, so an en-US voice counts as English
const langOf = (tag: string) => tag.replace('_', '-').split('-')[0].toLowerCase();
const hasLocale = (voices: SpeechSynthesisVoice[], l: Lang) => voices.some((v) => langOf(v.lang) === isoOf(l));
// Natural, online and neural voices (Edge "Online (Natural)", Google) sound far less robotic than the local ones
const NICE = /natural|online|neural|google/i;
/** Best voice for the language: natural or online, then Google, then any voice of the exact locale, then the language in another country. */
export function pickVoice(voices: SpeechSynthesisVoice[], l: Lang): SpeechSynthesisVoice | undefined {
  const exact = voices.filter((v) => v.lang.replace('_', '-') === webLocale(l));
  const same = voices.filter((v) => langOf(v.lang) === isoOf(l));
  const nice = (v: SpeechSynthesisVoice) => NICE.test(v.name ?? '');
  const natural = (v: SpeechSynthesisVoice) => /natural|online|neural/i.test(v.name ?? '');
  return exact.find(natural) ?? same.find(natural) ?? exact.find(nice) ?? same.find(nice) ?? exact[0] ?? same[0];
}

/** Languages this phone can speak, in the order Telugu, Hindi, English. Empty list means the voices have not loaded yet. */
export function voiceLangs(): Lang[] {
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return LANGS.filter((l) => hasLocale(voices, l));
}

/**
 * The language the phone voice speaks: always the chosen one. Another language is used only when the
 * secretary picked it for this phone (the no-voice banner), and that choice is passed in as useLang.
 * null: the voice list has loaded and has no voice for it, so nothing is said and the screen carries the words.
 */
export function voiceLang(lang: Lang, useLang?: Lang): Lang | null {
  const want = useLang ?? lang;
  const voices = window.speechSynthesis?.getVoices() ?? [];
  return !voices.length || hasLocale(voices, want) ? want : null;
}

/** A little slower than normal speech, so a member can follow numbers, but not so slow that it drags. */
export const SPEECH_RATE = 0.9;
/** Speed steps for "slower" and the setting: normal, slow, slower. The choice is kept on the phone. */
export const RATES = [SPEECH_RATE, 0.75, 0.6];
const RATE_KEY = 'sb-rate';
export function getRate(): number {
  try { const r = Number(localStorage.getItem(RATE_KEY)); return RATES.includes(r) ? r : SPEECH_RATE; } catch { return SPEECH_RATE; }
}
export function setRate(r: number) {
  try { localStorage.setItem(RATE_KEY, String(r)); } catch { /* private window */ }
}
/** "Slower": one step down, staying at the slowest. Returns the new rate. */
export function slowDown(): number {
  const r = RATES[Math.min(RATES.length - 1, RATES.indexOf(getRate()) + 1)];
  setRate(r);
  return r;
}

let utterSeq = 0;

// Sarvam or recorded audio being fetched or played; the stop button and the mic see it as speaking
let audio: HTMLAudioElement | null = null;
let audioUrl = '';
let audioBusy = false;
// ends the audio now playing as finished, the way a cancelled browser utterance reports its end
let audioDone: (() => void) | null = null;
function stopAudio() {
  audioBusy = false; audioDone = null;
  if (audio) { audio.onended = audio.onerror = audio.onplaying = null; audio.pause(); audio = null; }
  if (audioUrl) { URL.revokeObjectURL(audioUrl); audioUrl = ''; }
}
let realCancel: (() => void) | null = null;
/**
 * The screens stop speech with speechSynthesis.cancel() and show the stop button while it is speaking;
 * in a real browser both are made to cover the Sarvam audio too.
 */
function bindSynth() {
  const synth = window.speechSynthesis;
  if (realCancel || typeof SpeechSynthesis === 'undefined' || !(synth instanceof SpeechSynthesis)) return;
  realCancel = synth.cancel.bind(synth);
  synth.cancel = () => { hushed++; audioDone?.(); stopAudio(); realCancel!(); };
  const proto = Object.getPrototypeOf(synth);
  for (const k of ['speaking', 'pending'] as const) {
    const get = Object.getOwnPropertyDescriptor(proto, k)?.get;
    if (get) Object.defineProperty(synth, k, { configurable: true, get: () => audioBusy || get.call(synth) });
  }
}

/** True when nothing is being spoken or waiting to be spoken. */
export function speechIdle(): boolean {
  const synth = window.speechSynthesis;
  return !audioBusy && (!synth || (!synth.speaking && !synth.pending));
}

/** Where the next read-back in this language comes from, given the voice chosen in Settings. */
export function voicePath(lang: Lang, text?: string): VoicePath {
  const c = getVoiceChoice(lang);
  if (c?.startsWith('browser:')) return 'browser';
  if (c !== 'clips' && (sarvamUp('tts') || (text !== undefined && serverCached(text, lang)))) return 'sarvam';
  if (hasClips(lang) && (text === undefined || clipFor(text, lang))) return 'clips';
  return 'browser';
}

/** Voices for the Settings picker: Sarvam voices when the server has a key, recorded clips if present, then the phone's own voices. */
export function listVoices(lang: Lang): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [{ id: 'auto', label: VOICE_LABELS.auto[lang] }];
  if (sarvamUp('tts')) for (const v of sarvamVoices()) out.push({ id: 'sarvam:' + v, label: `${VOICE_LABELS.sarvam[lang]} ${v[0].toUpperCase()}${v.slice(1)}` });
  if (hasClips(lang)) out.push({ id: 'clips', label: VOICE_LABELS.clips[lang] });
  const voices = window.speechSynthesis?.getVoices() ?? [];
  for (const v of voices.filter((x) => langOf(x.lang) === isoOf(lang))) out.push({ id: 'browser:' + v.voiceURI, label: v.name });
  return out;
}

const serverVoice = (lang: Lang) => {
  const choice = getVoiceChoice(lang);
  return choice?.startsWith('sarvam:') ? choice.slice(7) : sarvamVoices()[0] ?? 'priya';
};

/** Fetches the server voice for lines about to be said, one after another, so they start at once later. Never blocks or fails. */
export function warmVoice(list: Texts[], lang: Lang): Promise<void> {
  if (voicePath(lang) !== 'sarvam') return Promise.resolve();
  const voice = serverVoice(lang);
  // the first failure (busy, refused) stops the rest and rests the server voice, so warming never adds to a rate limit
  return list.reduce<Promise<void>>((p, x) => p.then(async () => { if (sarvamUp('tts')) await fetchTts(spoken(pickText(x, lang), lang), lang, voice).then(() => {}, (e) => markDown('tts', e)); }), Promise.resolve());
}

/**
 * Longest wait for server speech that is not on the phone yet, when the phone has its own voice for the language.
 * A line the server has cached comes well inside it; a line the model must still speak (3 to 5 s) is said by the
 * phone's voice instead, and the server's audio is kept for the next time.
 */
export const FIRST_AUDIO_MS = 1200;
const slow = () => new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), FIRST_AUDIO_MS));

/** Plays Sarvam or recorded audio; calls back with false when it cannot, so the browser voice takes over. */
function playAudio(text: string, lang: Lang, path: 'sarvam' | 'clips', seq: number, onStart: (() => void) | undefined, done: (ok: boolean) => void) {
  const voice = serverVoice(lang);
  audioBusy = true;
  const live = path === 'sarvam' ? fetchTts(text, lang, voice) : null;
  const src: Promise<string | Blob> = live
    ? (!ttsReady(text, lang, voice) && hasLocale(window.speechSynthesis?.getVoices() ?? [], lang) ? Promise.race([live, slow()]) : live)
    : Promise.resolve(clipFor(text, lang) ?? Promise.reject(new Error('no clip')));
  let settled = false;
  const finish = (ok: boolean) => { if (settled || seq !== utterSeq) return; settled = true; audioBusy = false; audioDone = null; done(ok); };
  audioDone = () => finish(true);
  src.then((source) => {
    if (settled || seq !== utterSeq) return;
    const url = typeof source === 'string' ? source : (audioUrl = URL.createObjectURL(source));
    const a = new Audio(url);
    audio = a;
    // recorded and Sarvam audio is made at normal speed, so "slower" stretches it by the same step
    a.playbackRate = getRate() / SPEECH_RATE;
    a.onplaying = () => onStart?.();
    a.onended = () => finish(true);
    a.onerror = () => finish(false);
    // a clip that never reports its end still lets the meeting go on
    setTimeout(() => { if (!settled && seq === utterSeq) { stopAudio(); finish(true); } }, 30000);
    a.play().catch(() => finish(false));
  }, (e) => { if (settled || seq !== utterSeq) return; if (path === 'sarvam' && !['not cached', 'slow'].includes((e as Error)?.message)) markDown('tts', e); finish(false); });
}

/** Longest wait for the offline voice's first sentence once it is loaded, before the phone's own voice (or the screen) takes over. */
export const OFFLINE_VOICE_MS = 8000;
/** Longest wait for the offline voice to load; it loads when the page opens, so only a read-back right after that waits. */
export const OFFLINE_LOAD_MS = 20000;

/**
 * Whether a read-back goes to the offline voice made on this phone: it is downloaded, and the phone is offline or
 * has no voice of its own for the language. The server voice and recorded clips still come first when they work.
 */
export function offlineVoiceFirst(lang: Lang): boolean {
  if (!voicePackReady(lang)) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return !hasLocale(window.speechSynthesis?.getVoices() ?? [], lang);
}

/** Plays the offline voice sentence by sentence; calls back with false when the first sentence cannot be made in time. */
function playOffline(text: string, lang: Lang, seq: number, onStart: (() => void) | undefined, done: (ok: boolean) => void) {
  audioBusy = true;
  let settled = false;
  const finish = (ok: boolean) => { if (settled || seq !== utterSeq) return; settled = true; audioBusy = false; audioDone = null; done(ok); };
  audioDone = () => finish(true);
  // one sentence at a time, so the first is ready sooner; the worker makes the rest while the first is playing
  const said = (text.match(/[^.!?।]+[.!?।]*\s*/g) ?? [text]).map((t) => t.trim()).filter(Boolean);
  const pieces = said.map((t) => sayOffline(t, lang, SPEECH_RATE / getRate()));
  // a piece not played (the read-back stopped or failed first) must not fail out loud later
  pieces.forEach((p) => p.catch(() => {}));
  // the time limit counts from when the voice is loaded; loading has a limit of its own
  const late = (ms: number) => new Promise<never>((_, no) => setTimeout(() => no(new Error('slow')), ms));
  const first = Promise.race([pieces[0], Promise.race([warmVoicePack(lang), late(OFFLINE_LOAD_MS)]).then(() => late(OFFLINE_VOICE_MS))]);
  const play = (i: number) => (i ? pieces[i] : first).then((wav) => {
    if (settled || seq !== utterSeq) return;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const a = new Audio(audioUrl = URL.createObjectURL(wav));
    audio = a;
    if (!i) a.onplaying = () => onStart?.();
    a.onended = () => (i + 1 < pieces.length ? play(i + 1) : finish(true));
    // once something was said, a later failure ends the read-back as said; the screen still shows every word
    a.onerror = () => finish(i > 0);
    setTimeout(() => { if (audio === a && !settled && seq === utterSeq) { stopAudio(); finish(true); } }, 30000);
    a.play().catch(() => finish(i > 0));
  }, () => finish(i > 0));
  play(0);
}

/**
 * Speak in the chosen language: Sarvam voice when the server has one, else a recorded clip of a fixed prompt,
 * else the downloaded offline voice when the phone is offline or has no voice for the language,
 * else the phone's voice in that language (another language only if useLang, the secretary's choice, says so).
 * Amounts are said as words. Returns the language used, or null when nothing could be said in it.
 * onEnd runs once when this utterance finishes, or right away if there is nothing to speak with; an utterance replaced by a later one never calls it.
 */
export function speak(texts: Texts | Texts[], lang: Lang, useLang?: Lang, onStart?: () => void, onEnd?: () => void): Lang | null {
  // several lines are said one after another, each its own utterance, so each can come from the voice cache
  if (Array.isArray(texts)) {
    const [first, ...rest] = texts;
    // a stop in between (the mic opened, the stop button) drops the lines still to come, so none is said over an answer
    const h = hushed;
    // the later lines are fetched now, while the first is played, so no gap opens between them
    if (sarvamUp('tts')) for (const t of rest) { const o = spoken(pickText(t, lang), lang); if (voicePath(lang, o) === 'sarvam') fetchTts(o, lang, serverVoice(lang)).catch(() => {}); }
    return rest.length ? speak(first, lang, useLang, onStart, () => { if (h === hushed) speak(rest, lang, useLang, undefined, onEnd); else onEnd?.(); }) : speak(first, lang, useLang, onStart, onEnd);
  }
  bindSynth();
  const synth = window.speechSynthesis;
  const seq = ++utterSeq;
  const own = spoken(pickText(texts, lang), lang);
  const end = onEnd ? () => { if (seq === utterSeq) { spokeEnded([own, texts.te, texts.hi, texts.en]); onEnd(); } } : undefined;
  stopAudio();
  if (synth && !speechIdle()) (realCancel ?? (() => synth.cancel()))();
  const path = voicePath(lang, own);
  // after the server voice or a clip, the offline voice when the phone has no voice of its own or no internet, then the phone's voice
  const phone = () => browserSpeak(texts, lang, useLang, onStart, end, seq);
  const offline = () => { if (offlineVoiceFirst(lang)) playOffline(own, lang, seq, onStart, (ok) => { if (ok) end?.(); else phone(); }); else phone(); };
  if (path !== 'browser') {
    playAudio(own, lang, path, seq, onStart, (ok) => { if (ok) end?.(); else offline(); });
    return lang;
  }
  if (offlineVoiceFirst(lang)) { offline(); return lang; }
  return browserSpeak(texts, lang, useLang, onStart, end, seq);
}

const PIECE_MAX = 160;
/** A long text cut at sentence ends into pieces of about PIECE_MAX characters; a short one stays whole. */
export function sentencePieces(text: string): string[] {
  if (text.length <= PIECE_MAX) return [text];
  const out: string[] = [];
  let cur = '';
  for (const sent of text.match(/[^.!?।]+[.!?।]*\s*/g) ?? [text]) {
    if (cur && cur.length + sent.length > PIECE_MAX) { out.push(cur.trim()); cur = ''; }
    cur += sent;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function browserSpeak(texts: Texts, lang: Lang, useLang: Lang | undefined, onStart: (() => void) | undefined, end: (() => void) | undefined, seq: number): Lang | null {
  const synth = window.speechSynthesis;
  if (!synth) { if (end) setTimeout(end, 0); return null; }
  const voices = synth.getVoices();
  const use = voiceLang(lang, useLang);
  if (!speechIdle()) (realCancel ?? (() => synth.cancel()))();
  if (!use) { if (end) setTimeout(end, 0); return null; }
  const text = spoken(pickText(texts, use), use);
  // Chrome stops a long utterance after about 15 s, so a long text goes as sentence-sized pieces and only the last one reports the end
  const parts = sentencePieces(text);
  const choice = getVoiceChoice(use);
  const v = (choice?.startsWith('browser:') ? voices.find((x) => 'browser:' + x.voiceURI === choice) : undefined) ?? pickVoice(voices, use);
  const make = (t: string) => {
    const x = new SpeechSynthesisUtterance(t);
    x.lang = webLocale(use);
    if (v) x.voice = v;
    x.rate = getRate();
    x.pitch = 1.05;
    return x;
  };
  const us = parts.map(make);
  const u = us[us.length - 1];
  if (onStart) us[0].onstart = onStart;
  if (end) {
    // some phones never report the end (voice list not loaded yet): after a time estimated from the text,
    // keep checking while the phone still says it is speaking, and end once by 20 s at the latest
    let fired = false;
    const once = () => { if (!fired) { fired = true; end(); } };
    u.onend = once; u.onerror = once;
    const deadline = mono() + 20000;
    const check = () => {
      if (fired || seq !== utterSeq) return;
      if (!speechIdle() && mono() < deadline) { setTimeout(check, 400); return; }
      once();
    };
    setTimeout(check, Math.min(600 + 90 * text.length, 20000));
  }
  for (const x of us) synth.speak(x);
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
  onCaps(fire);
  onVoicePackChange(fire);
  setTimeout(() => { w!.waited = true; fire(); }, VOICE_WAIT_MS);
  return w;
}

/** Whether a voice for this language exists; 'unknown' while the phone is still loading its voice list. */
export function voiceState(lang: Lang): VoiceState {
  // with the Sarvam voice every language can be spoken, and so can one with the offline voice on the phone;
  // wait for the server's answer before saying no
  if (sarvamUp('tts') || voicePackReady(lang)) return 'yes';
  if (inBrowser && !capsKnown()) return 'unknown';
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
