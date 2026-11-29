import type { Lang } from './ledger';
import { localOnly, localRecognizer, requireLocal, localOutput } from './local-speech.mjs';
import { cloudAllowed } from './cloud-consent.mjs';
import { spoken } from './speechtest/numwords';
import { capsKnown, clipFor, fetchTts, getVoiceChoice, hasClips, loadCaps, loadClips, markDown, onCaps, sarvamUp, sarvamVoices,
  setVoiceChoice, transcribe, wrongScript, VOICE_LABELS, type VoicePath } from './sarvam';

export { getVoiceChoice, setVoiceChoice };
// in the browser, ask the server whether the Sarvam voice is on and look for recorded clips,
// once the page has loaded so the first screen paints sooner
const inBrowser = typeof location !== 'undefined';
if (inBrowser) {
  const ask = () => setTimeout(() => { loadCaps(); loadClips(); }, 0);
  if (document.readyState === 'complete') ask(); else addEventListener('load', ask, { once: true });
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
}

export type TakeLevel = 'ok' | 'quiet' | 'noisy';
// Shared dependency-free signal and transcript logic for reproducible regression tests.
export { NOISY_FLOOR, SOFT_PEAK, speechLevel, quietTake, joinFinals } from './speech-safety.mjs';
import { roomProfile, quietTake, joinFinals, playbackLease } from './speech-safety.mjs';

const LOCALE: Record<Lang, string> = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN' };
const IDLE_CAP_MS = 8000;
const HARD_MAX_MS = 30000;
/** Quiet after the last words before the session ends; long enough for a slow speaker to pause between fields. */
export const SILENCE_MS = 2500;
/** Quiet after speech before a Sarvam recording is sent. */
export const REC_SILENCE_MS = 1800;
const REC_MAX_MS = 25000;
/** Some browser recognizers never emit end after stop. Never use a partial transcript. */
export const STOP_GRACE_MS = 4000;

const recSupported = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  && typeof (window as any).AudioContext !== 'undefined';
const REC_TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'];

/** Which recogniser the next listen uses. */
export function micPath(): 'sarvam' | 'browser' {
  return !simulated && !localOnly() && sarvamUp('stt') && recSupported() ? 'sarvam' : 'browser';
}

/** Tap-to-talk recogniser. Simulated input goes through the same handler. */
class SpeechIn {
  private rec: any = null;
  private l: Listener | null = null;
  private timers: number[] = [];
  forcedError: SpeechError | null = null;

  get browserSupported() {
    return !!((window as any).webkitSpeechRecognition || (window as any).SpeechRecognition);
  }
  get supported() { return this.browserSupported || micPath() === 'sarvam'; }
  get listening() { return !!this.l; }

  start(lang: Lang, l: Listener) {
    this.stop();
    cancelSpeech();
    this.l = l;
    if (this.forcedError) { const e = this.forcedError; queueMicrotask(() => { if (this.l === l) this.fail(e); }); return; }
    if (simulated) return;
    if (micPath() === 'sarvam') {
      try { this.record(lang, l); } catch { this.stop(); this.startBrowser(lang, l); }
      return;
    }
    this.startBrowser(lang, l);
  }

  /** Records with the mic, ends after a pause, and sends the audio to Sarvam in the app's language. */
  private record(lang: Lang, l: Listener) {
    let stream: MediaStream | null = null, ctx: AudioContext | null = null, mr: MediaRecorder | null = null;
    const abort = new AbortController();
    let tick = 0, permissionTimer = 0, finalTimer = 0;
    let sending = false;
    let level: TakeLevel = 'ok';
    const tell = (l2: Listener) => { if (level !== 'ok') l2.onQuiet?.(level); };
    const release = () => {
      abort.abort();
      clearInterval(tick); clearTimeout(permissionTimer); clearTimeout(finalTimer);
      try { if (mr && mr.state !== 'inactive') mr.stop(); } catch { /* already stopped */ }
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      stream = null; ctx = null;
    };
    // stop() and a new start() call abort(); the mic is always released, so two mics are never open
    const token = { abort: release };
    this.rec = token;
    // made inside the tap, so the browser lets it run; it measures the level for the pause check
    ctx = new AudioContext();
    ctx.resume().catch(() => {});
    permissionTimer = window.setTimeout(() => { if (this.rec === token) this.fail('not-allowed'); }, 20000);
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then((s) => {
      if (this.rec !== token) { s.getTracks().forEach((t) => t.stop()); return; }
      clearTimeout(permissionTimer);
      stream = s;
      for (const track of s.getAudioTracks()) track.addEventListener('ended', () => {
        if (this.rec === token && !sending) this.fail('not-allowed');
      }, { once: true });
      const type = REC_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
      mr = type ? new MediaRecorder(s, { mimeType: type }) : new MediaRecorder(s);
      const chunks: Blob[] = [];
      mr.onerror = () => { if (this.rec === token) this.fail('other'); };
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mr.onstop = () => {
        if (this.rec !== token || !sending) return;
        clearTimeout(finalTimer);
        if (!chunks.length) { this.fail('no-speech'); return; }
        const blob = new Blob(chunks, { type: mr?.mimeType || type || 'audio/webm' });
        transcribe(blob, lang, 15000, abort.signal).then((text) => {
          if (this.rec !== token) return;
          const l2 = this.l; this.cleanup();
          if (!l2) return;
          tell(l2);
          if (text) l2.onResult([text]); else l2.onError('no-speech');
          l2.onEnd();
        }, () => {
          if (this.rec !== token) return;
          // the next listen uses the browser recogniser for a minute
          markDown('stt');
          this.fail('other');
        });
      };
      if (!ctx) return;
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(s).connect(an);
      const buf = new Float32Array(an.fftSize);
      const started = Date.now();
      let floor = 0, trigger = 0.015, heard = false, loudAt = 0, peak = 0;
      const calibration: number[] = [];
      let calibrated = false;
      const finish = () => { if (sending || this.rec !== token) return; level = quietTake(floor, peak); sending = true; this.l?.onSending?.(); clearInterval(tick); finalTimer = window.setTimeout(() => { if (this.rec === token) this.fail('other'); }, STOP_GRACE_MS); try { mr?.stop(); } catch { this.fail('other'); return; } stream?.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); };
      mr.start(250);
      tick = window.setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const rms = Math.sqrt(sum / buf.length);
        const now = Date.now();
        // Keep the measured noise floor uncapped for feedback; only cap the trigger.
        if (now - started < 500) { calibration.push(rms); peak = Math.max(peak, rms); return; }
        if (!calibrated) { ({ floor, trigger } = roomProfile(calibration)); calibrated = true; }
        peak = Math.max(peak, rms);
        if (rms > trigger) { heard = true; loudAt = now; this.l?.onInterim?.('…'); }
        if (heard && now - loudAt > REC_SILENCE_MS) finish();
        // some sound came in but never crossed the speech line: send it anyway, the recogniser decides
        else if (!heard && now - started > IDLE_CAP_MS && peak > 0.01) finish();
        else if (!heard && now - started > IDLE_CAP_MS) {
          level = quietTake(floor, peak);
          const l2 = this.l; token.abort(); this.cleanup();
          if (l2) tell(l2);
          l2?.onError('no-speech'); l2?.onEnd();
        }
        else if (now - started > REC_MAX_MS) finish();
      }, 100);
    }).catch((e) => {
      if (this.rec !== token) return;
      if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') { this.fail('not-allowed'); return; }
      // no usable mic recorder here: the browser recogniser takes over, as before
      this.stop();
      this.startBrowser(lang, l);
    });
  }

  private startBrowser(lang: Lang, l: Listener) {
    this.l = l;
    const local = localOnly();
    const C = local ? localRecognizer(window) : ((window as any).webkitSpeechRecognition || (window as any).SpeechRecognition);
    if (!C) { queueMicrotask(() => { if (this.l === l) this.fail('unsupported'); }); return; }
    let r: any;
    try { r = new C(); } catch { this.fail('other'); return; }
    if (local && !requireLocal(r)) { this.fail('unsupported'); return; }
    r.lang = LOCALE[lang];
    r.maxAlternatives = 5;
    r.interimResults = true;
    r.continuous = true;
    let finals: string[] = [];
    let hasUnfinalized = false;
    let stopping = false;
    const requestStop = () => {
      if (this.rec !== r || stopping) return;
      stopping = true;
      this.clear(0); this.clear(1);
      try { r.stop(); } catch { this.fail('other'); return; }
      if (this.rec === r) this.timers[2] = window.setTimeout(() => { if (this.rec === r) this.fail('other'); }, STOP_GRACE_MS);
    };
    const silence = () => { this.clear(1); this.timers[1] = window.setTimeout(requestStop, SILENCE_MS); };
    let capTimer = () => {};
    r.onresult = (ev: any) => {
      if (this.rec !== r) return;
      if (!stopping) { silence(); capTimer(); }
      const done: string[][] = [];
      const sofar: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        sofar.push(ev.results[i][0]?.transcript ?? '');
        if (ev.results[i].isFinal) done.push(Array.from(ev.results[i] as ArrayLike<any>).map((a: any) => a.transcript));
      }
      hasUnfinalized = Array.from(ev.results as ArrayLike<any>).some(x => !x.isFinal && x[0]?.transcript?.trim());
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
      // Telugu or Hindi chosen but the browser heard English words: never parse them, say so instead
      if (hasUnfinalized) l2.onError('other');
      else if (finals.length && wrongScript(finals, lang)) l2.onError('unsupported');
      else if (finals.length) l2.onResult(finals); else l2.onError('no-speech');
      l2.onEnd();
    };
    // 8 s of quiet ends the session, but every new result restarts the count, up to a hard maximum
    const started = Date.now();
    capTimer = () => { this.clear(0); this.timers[0] = window.setTimeout(requestStop, Math.max(0, Math.min(IDLE_CAP_MS, HARD_MAX_MS - (Date.now() - started)))); };
    capTimer();
    this.rec = r;
    try { r.start(); } catch { this.fail('other'); }
  }

  /** Feed typed text as if heard; "a | b" gives two alternatives. */
  simulate(text: string) {
    const l = this.l;
    this.stop();
    if (!l) return false;
    l.onResult(text.split('|').map((s) => s.trim()).filter(Boolean));
    l.onEnd();
    return true;
  }

  stop() { const rec = this.rec; this.cleanup(); try { rec?.abort(); } catch { /* already stopped */ } }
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
// Natural, online and neural voices (Edge "Online (Natural)", Google) sound far less robotic than the local ones
const NICE = /natural|online|neural|google/i;
/** Best voice for the language: natural or online, then Google, then any voice of the exact locale, then the language in another country. */
export function pickVoice(voices: SpeechSynthesisVoice[], l: Lang): SpeechSynthesisVoice | undefined {
  const exact = voices.filter((v) => v.lang.replace('_', '-') === LOCALE[l]);
  const same = voices.filter((v) => langOf(v.lang) === l);
  const nice = (v: SpeechSynthesisVoice) => NICE.test(v.name ?? '');
  const natural = (v: SpeechSynthesisVoice) => /natural|online|neural/i.test(v.name ?? '');
  return exact.find(natural) ?? same.find(natural) ?? exact.find(nice) ?? same.find(nice) ?? exact[0] ?? same[0];
}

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

/** A little slower than normal speech, so a member can follow numbers, but not so slow that it drags. */
export const SPEECH_RATE = 0.9;

let utterSeq = 0;

// Sarvam or recorded audio being fetched or played; the stop button and the mic see it as speaking
let audio: HTMLAudioElement | null = null;
let audioUrl = '';
let audioBusy = false;
let activeAudio: ReturnType<typeof playbackLease> | null = null;
let audioTimer: ReturnType<typeof setTimeout> | null = null;
function stopAudio() {
  activeAudio?.close(); activeAudio = null;
  if (audioTimer !== null) clearTimeout(audioTimer); audioTimer = null;
  audioBusy = false;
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
  synth.cancel = () => { utterSeq++; stopAudio(); realCancel!(); };
  const proto = Object.getPrototypeOf(synth);
  for (const k of ['speaking', 'pending'] as const) {
    const get = Object.getOwnPropertyDescriptor(proto, k)?.get;
    if (get) Object.defineProperty(synth, k, { configurable: true, get: () => audioBusy || get.call(synth) });
  }
}

/** Cancel current playback and invalidate pending audio completions. */
export function cancelSpeech() {
  utterSeq++; stopAudio();
  (realCancel ?? (() => window.speechSynthesis?.cancel()))();
}

/** True when nothing is being spoken or waiting to be spoken. */
export function speechIdle(): boolean {
  const synth = window.speechSynthesis;
  return !audioBusy && (!synth || (!synth.speaking && !synth.pending));
}

/** Where the next read-back in this language comes from, given the voice chosen in Settings. */
export function voicePath(lang: Lang, text?: string): VoicePath {
  const c = getVoiceChoice(lang);
  if (localOnly()) return hasClips(lang) && (text === undefined || clipFor(text, lang)) ? 'clips' : 'browser';
  if (c?.startsWith('browser:')) return 'browser';
  if (c !== 'clips' && sarvamUp('tts')) return 'sarvam';
  if (hasClips(lang) && (text === undefined || clipFor(text, lang))) return 'clips';
  return 'browser';
}

/** Voices for the Settings picker: Sarvam voices when the server has a key, recorded clips if present, then the phone's own voices. */
export function listVoices(lang: Lang): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [{ id: 'auto', label: VOICE_LABELS.auto[lang] }];
  if (!localOnly() && sarvamUp('tts')) for (const v of sarvamVoices()) out.push({ id: 'sarvam:' + v, label: `${VOICE_LABELS.sarvam[lang]} ${v[0].toUpperCase()}${v.slice(1)}` });
  if (hasClips(lang)) out.push({ id: 'clips', label: VOICE_LABELS.clips[lang] });
  const voices = window.speechSynthesis?.getVoices() ?? [];
  for (const v of voices.filter((x) => langOf(x.lang) === lang && (!localOnly() || x.localService === true))) out.push({ id: 'browser:' + v.voiceURI, label: v.name });
  return out;
}

/** Plays Sarvam or recorded audio; calls back with false when it cannot, so the browser voice takes over. */
function playAudio(text: string, lang: Lang, path: 'sarvam' | 'clips', seq: number, onStart: (() => void) | undefined, done: (ok: boolean) => void) {
  const choice = getVoiceChoice(lang);
  const voice = choice?.startsWith('sarvam:') ? choice.slice(7) : sarvamVoices()[0] ?? 'priya';
  const lease = playbackLease();
  activeAudio = lease;
  audioBusy = true;
  const current = () => lease.active() && activeAudio === lease && seq === utterSeq;
  const src: Promise<string> = path === 'sarvam'
    ? fetchTts(text, lang, voice, 6000, lease.signal).then(b => {
        if (!current() || !cloudAllowed()) throw new DOMException('Speech cancelled', 'AbortError');
        return (audioUrl = URL.createObjectURL(b));
      })
    : Promise.resolve().then(() => {
        const url = clipFor(text, lang);
        if (!url) throw new Error('no clip');
        return url;
      });
  const finish = (ok: boolean) => {
    if (!current()) return;
    stopAudio();
    done(ok);
  };
  src.then(url => {
    if (!current()) return;
    try {
      const a = new Audio(url);
      audio = a;
      a.onplaying = () => { if (current()) onStart?.(); };
      a.onended = () => finish(true);
      a.onerror = () => finish(false);
      audioTimer = setTimeout(() => finish(false), 30000);
      a.play().catch(() => finish(false));
    } catch { finish(false); }
  }, () => {
    if (!current()) return;
    if (path === 'sarvam' && cloudAllowed()) markDown('tts');
    finish(false);
  });
}

/**
 * Speak in the chosen language: Sarvam voice when the server has one, else a recorded clip of a fixed prompt,
 * else the phone's voice, falling back to Hindi or English. Amounts are said as words. Returns the language used.
 * onEnd runs once when this utterance finishes, or right away if there is nothing to speak with; an utterance replaced by a later one never calls it.
 */
export function speak(texts: Record<Lang, string>, lang: Lang, useLang?: Lang, onStart?: () => void, onEnd?: () => void): Lang | null {
  bindSynth();
  const synth = window.speechSynthesis;
  const seq = ++utterSeq;
  const end = onEnd ? () => { if (seq === utterSeq) onEnd(); } : undefined;
  stopAudio();
  (realCancel ?? (() => synth?.cancel()))();
  const own = spoken(texts[lang], lang);
  const path = voicePath(lang, own);
  if (path !== 'browser') {
    playAudio(own, lang, path, seq, onStart, (ok) => { if (ok) end?.(); else browserSpeak(texts, lang, useLang, onStart, end, seq); });
    return lang;
  }
  return browserSpeak(texts, lang, useLang, onStart, end, seq);
}

function browserSpeak(texts: Record<Lang, string>, lang: Lang, useLang: Lang | undefined, onStart: (() => void) | undefined, end: (() => void) | undefined, seq: number): Lang | null {
  const synth = window.speechSynthesis;
  if (!synth) { if (end) setTimeout(end, 0); return null; }
  const voices = synth.getVoices();
  const local = localOnly();
  const use = local ? lang : (useLang ?? voiceLang(lang));
  const localVoice = local ? localOutput(voices, lang) : undefined;
  if (local && !localVoice) { if (end) setTimeout(end, 0); return null; }
  (realCancel ?? (() => synth.cancel()))();
  const text = spoken(texts[use], use);
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LOCALE[use];
  const choice = getVoiceChoice(use);
  const v = (choice?.startsWith('browser:') ? voices.find((x) => 'browser:' + x.voiceURI === choice) : undefined) ?? pickVoice(voices, use);
  if (localVoice || v) u.voice = localVoice ?? v!;
  u.rate = SPEECH_RATE;
  u.pitch = 1.05;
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
  onCaps(fire);
  setTimeout(() => { w!.waited = true; fire(); }, VOICE_WAIT_MS);
  return w;
}

/** Whether a voice for this language exists; 'unknown' while the phone is still loading its voice list. */
export function voiceState(lang: Lang): VoiceState {
  // with the Sarvam voice every language can be spoken; wait for the server's answer before saying no
  if (localOnly()) return localOutput(window.speechSynthesis?.getVoices() ?? [], lang) ? 'yes' : 'no';
  if (sarvamUp('tts')) return 'yes';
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
