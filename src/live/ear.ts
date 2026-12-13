import type { Lang } from '../ledger';
import { LOCALE } from '../lang';
import { micPath as realMicPath } from '../speech';
import { sttVia, transcribe as realTranscribe, markDown } from '../sarvam';
import { wisprDown } from '../wispr';
import { Segmenter, type Piece } from './segment';
import type { Ear, EarEvents, EarState } from './types';

export type EarPath = 'sarvam' | 'wispr' | 'browser' | 'pack';

/** Everything the ear takes from the browser, so tests can run it in node. */
export interface EarDeps {
  getUserMedia?: (c: MediaStreamConstraints) => Promise<MediaStream>;
  AudioContext?: new () => any;
  AudioWorkletNode?: new (ctx: any, name: string) => any;
  /** the browser's speech recogniser constructor, or null when it has none */
  Recognizer?: (new () => any) | null;
  transcribe?: (blob: Blob, lang: Lang, path: 'sarvam' | 'wispr' | 'pack') => Promise<string>;
  micPath?: (lang: Lang) => EarPath;
  /** the server path failed three times in a row and the browser recogniser takes over */
  failed?: (path: 'sarvam' | 'wispr' | 'pack', err: unknown) => void;
  now?: () => number;
  setTimeout?: (f: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
  online?: () => boolean;
  /** calls back when the page becomes visible again; returns the unsubscribe */
  onVisible?: (cb: () => void) => () => void;
  /** a static file: the server's CSP does not allow scripts from blob: URLs */
  workletUrl?: string;
}

const BACKOFF = [500, 1000, 2000, 4000];
const BACKOFF_LAST = 5000;
const KEEP_MS = 60000;
const UPLOAD_MS = 15000;
const MAX_FLY = 2;
const SERVER_AGAIN_MS = 60000;
const SERVER_AGAIN_MAX = 600000;
const SETTLE_MS = 300;
const FRESH_MS = 1000;
const ECHO_AFTER_MS = 1500;
const BARGE_LEAK_MS = 300;
const BARGE_MS = 350;
const RESTART_MIN = 150;
const RESTART_MAX = 2000;
const POLL_MS = 2000;
// a recogniser that has said nothing for this long may have frozen without an end event (seen on phones): start a new one
const STALL_MS = 12000;

const wordsOf = (s: string) => s.toLowerCase().replace(/[.,!?।|;:"']/g, ' ').split(/\s+/).filter(Boolean);
const prefixOf = (longer: string[], shorter: string[]) => shorter.length <= longer.length && shorter.every((w, i) => longer[i] === w);
const webLocale = (l: Lang) => (l === 'od' ? 'or-IN' : LOCALE[l]);

/** Greedy in-order match of each heard word against the app's words. */
function matchFlags(heard: string[], app: string[]): boolean[] {
  let j = 0;
  return heard.map((w) => {
    const k = app.indexOf(w, j);
    if (k < 0) return false;
    j = k + 1;
    return true;
  });
}

/**
 * What is left of a sentence heard over the app's own line. null: it is all the app's words (3 or more of them).
 * A sentence that starts with the app's words and goes on gives only the part after them.
 */
export function stripEcho(text: string, appWords: string[]): string | null {
  const toks = text.split(/\s+/).filter(Boolean);
  const norm = toks.map((t) => wordsOf(t).join(' '));
  const idx = norm.map((w, i) => (w ? i : -1)).filter((i) => i >= 0);
  if (idx.length < 3 || !appWords.length) return text;
  const ws = idx.map((i) => norm[i]);
  const m = matchFlags(ws, appWords);
  let hit = 0, end = -1;
  for (let e = 0; e < ws.length; e++) {
    if (m[e]) hit++;
    if (m[e] && e + 1 >= 3 && hit / (e + 1) >= 0.7) end = e;
  }
  if (end < 0) return text;
  if (end === ws.length - 1) return null;
  return toks.slice(idx[end] + 1).join(' ');
}

interface Line {
  words: string[];
  start: number;
  end: number | null;
  leakSum: number;
  leakN: number;
  loud: number;
  gap: number;
  fired: boolean;
}

interface Item {
  seq: number;
  blob: Blob | null;
  from: number;
  to: number;
  cutAt: number;
  lang: Lang;
  text: string;
  via: 'server' | 'typed';
  state: 'wait' | 'fly' | 'retry' | 'done' | 'drop';
  tries: number;
  /** failed again although a later sentence had already got through */
  bad: boolean;
  tok: number;
}

interface Capture {
  stream: MediaStream;
  ctx: any;
  node: any;
  src: any;
  rate: number;
  worklet: boolean;
}

const defaults = (o: EarDeps) => {
  const g = globalThis as any;
  return {
    getUserMedia: o.getUserMedia ?? (g.navigator?.mediaDevices?.getUserMedia ? (c: MediaStreamConstraints) => g.navigator.mediaDevices.getUserMedia(c) : undefined),
    AudioContext: o.AudioContext ?? g.AudioContext ?? g.webkitAudioContext,
    AudioWorkletNode: o.AudioWorkletNode ?? g.AudioWorkletNode,
    Recognizer: o.Recognizer !== undefined ? o.Recognizer : (g.SpeechRecognition ?? g.webkitSpeechRecognition ?? null),
    transcribe: o.transcribe ?? ((blob: Blob, lang: Lang, path: 'sarvam' | 'wispr' | 'pack') =>
      path === 'wispr' ? import('../wisprStream').then((m) => m.wisprTranscribe(blob, lang))
        : path === 'pack' ? import('../voicepack/listen').then((m) => m.packTranscribe(blob, lang))
          : realTranscribe(blob, lang, sttVia() === 'gemini' ? 7000 : 12000)),
    micPath: o.micPath ?? ((l: Lang) => realMicPath(l)),
    failed: o.failed ?? ((p: string, e: unknown) => { if (p === 'sarvam') markDown('stt', e); else if (p === 'wispr') wisprDown(e); }),
    now: o.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now())),
    setTimeout: o.setTimeout ?? ((f: () => void, ms: number) => g.setTimeout(f, ms)),
    clearTimeout: o.clearTimeout ?? ((h: unknown) => g.clearTimeout(h)),
    online: o.online ?? (() => g.navigator?.onLine !== false),
    onVisible: o.onVisible ?? ((cb: () => void) => {
      const doc = g.document;
      if (!doc?.addEventListener) return () => {};
      const f = () => { if (doc.visibilityState !== 'hidden') cb(); };
      doc.addEventListener('visibilitychange', f);
      return () => doc.removeEventListener('visibilitychange', f);
    }),
    workletUrl: o.workletUrl ?? '/ear-worklet.js',
  };
};

/** The always-open ear: one mic for the whole meeting, sentences in the order they were spoken. */
export function createEar(events: EarEvents, deps: EarDeps = {}): Ear {
  const d = defaults(deps);

  let phase: 'off' | 'opening' | 'open' | 'denied' | 'unsupported' = 'off';
  let st: EarState = 'off';
  let running = false;
  let gen = 0;
  let lang: Lang = 'te';
  let mode: 'server' | 'browser' = 'server';
  let path: 'sarvam' | 'wispr' | 'pack' = 'sarvam';
  let nextId = 1;
  let startP: Promise<EarState> | null = null;

  const timers = new Set<unknown>();
  let unVisible: (() => void) | null = null;

  const after = (ms: number, fn: () => void) => {
    const g = gen;
    let h: unknown;
    h = d.setTimeout(() => { timers.delete(h); if (g === gen && running) fn(); }, ms);
    timers.add(h);
    return h;
  };
  const cancel = (h: unknown) => { if (h == null) return; d.clearTimeout(h); timers.delete(h); };
  const sleep = (ms: number) => new Promise<void>((res) => { after(ms, res); });

  // ---- state ----
  let fails = 0; // server uploads failed in a row
  let recNet = false; // the recogniser reports no network
  let hearing = false;
  const show = () => {
    const s: EarState = phase === 'open'
      ? ((mode === 'server' ? fails > 0 : recNet) ? 'reconnecting' : hearing ? 'hearing' : 'listening')
      : phase;
    if (s !== st) { st = s; events.onState?.(s); }
  };

  // ---- echo and barge-in ----
  let lines: Line[] = [];
  let cur: Line | null = null;

  const filterEcho = (text: string, from: number, to: number): string | null => {
    for (const ln of lines) {
      const hi = (ln.end ?? Infinity) + ECHO_AFTER_MS;
      if (to < ln.start || from > hi) continue;
      const r = stripEcho(text, ln.words);
      if (r === null) return null;
      text = r;
    }
    return text;
  };

  let lvMax = 0, lvAt = -1;
  const onWindow = (rms: number, t: number) => {
    lvMax = Math.max(lvMax, rms);
    if (lvAt < 0) lvAt = t;
    if (t - lvAt >= 100) { events.onLevel?.(Math.min(1, lvMax * 5)); lvMax = 0; lvAt = t; }
    const ln = cur;
    if (!ln || ln.fired) return;
    const el = t - ln.start;
    if (el < 0) return;
    if (el < BARGE_LEAK_MS) { ln.leakSum += rms; ln.leakN++; return; }
    const leak = ln.leakN ? ln.leakSum / ln.leakN : 0;
    const thr = Math.max(leak * 2.5, leak + 0.015, seg.floor * 3);
    if (rms > thr) { ln.loud += 20; ln.gap = 0; }
    else if (++ln.gap > 5) ln.loud = 0;
    if (ln.loud >= BARGE_MS) { ln.fired = true; events.onBargeIn?.(); }
  };
  let seg = new Segmenter({ onWindow });

  // ---- delivery ----
  let lastDel: { words: string[]; at: number } | null = null;
  const emit = (alts: string[], from: number, to: number, via: 'server' | 'browser' | 'typed') => {
    let a = alts.map((x) => x.trim()).filter(Boolean);
    if (!a.length) return;
    if (via !== 'typed') {
      const r = filterEcho(a[0], from, to);
      if (r === null) return;
      if (r !== a[0]) a = [r];
    }
    events.onHeard({ id: nextId++, alts: a, from, to, via });
  };

  // ---- server path: queue of sentences ----
  let items: Item[] = [];
  let seqNo = 0;
  let tokNo = 0;

  const expire = () => {
    const t = d.now();
    for (const it of items) if ((it.state === 'wait' || it.state === 'retry' || it.state === 'fly') && it.via === 'server' && t - it.cutAt > KEEP_MS) { it.state = 'drop'; it.blob = null; it.tok = ++tokNo; events.onLost?.(); }
  };
  const drain = () => {
    while (items.length && (items[0].state === 'done' || items[0].state === 'drop')) {
      const it = items.shift()!;
      if (it.state === 'done' && it.text) emit([it.text], it.from, it.to, it.via);
    }
  };
  // a sentence that keeps failing while a later one got through would hold up the whole meeting
  const unblock = () => {
    while (items.length) {
      const it = items[0];
      const stuck = it.bad && it.state !== 'done' && it.state !== 'drop';
      if (!stuck) return;
      it.state = 'drop'; it.blob = null; it.tok = ++tokNo;
      events.onLost?.();
      drain();
    }
  };
  const pump = () => {
    if (!running) return;
    expire();
    unblock();
    let fly = items.filter((i) => i.state === 'fly').length;
    for (const it of items) {
      if (fly >= MAX_FLY) break;
      if (it.state === 'wait') { upload(it); fly++; }
    }
    drain();
    show();
  };
  const upload = (it: Item) => {
    it.state = 'fly';
    const tok = ++tokNo;
    it.tok = tok;
    const g = gen;
    const live = () => g === gen && it.tok === tok && it.state === 'fly';
    after(UPLOAD_MS, () => { if (live()) failed(it, new Error('slow')); });
    let p: Promise<string>;
    try { p = d.transcribe(it.blob!, it.lang, path); } catch (e) { p = Promise.reject(e); }
    p.then((text) => {
      if (!live()) return;
      fails = 0;
      againIn = SERVER_AGAIN_MS;
      const tx = (text ?? '').trim();
      it.text = tx;
      it.state = tx ? 'done' : 'drop';
      it.blob = null;
      pump();
    }, (e) => { if (live()) failed(it, e); });
  };
  const failed = (it: Item, err: unknown) => {
    fails++;
    it.tries++;
    if (items.some((x) => x.seq > it.seq && x.via === 'server' && x.state === 'done')) it.bad = true;
    it.tok = ++tokNo;
    const refused = /http 40[123]\b|http 503\b|voice service off/.test(String((err as Error)?.message ?? err));
    if (mode === 'server' && (fails >= 3 || refused) && d.Recognizer && d.online()) {
      it.state = 'retry';
      retryLater(it);
      toBrowser(err);
      return;
    }
    // the browser recogniser has taken over and the server still cannot read this one: ask for it again now
    if (mode === 'browser' && (it.tries >= 3 || refused)) {
      const lost = items.filter((x) => x.via === 'server' && x.state !== 'done' && x.state !== 'drop');
      for (const x of lost) { x.state = 'drop'; x.blob = null; x.tok = ++tokNo; }
      events.onLost?.();
      drain();
      show();
      return;
    }
    it.state = 'retry';
    retryLater(it);
    pump();
  };
  const retryLater = (it: Item) => {
    const wait = BACKOFF[it.tries - 1] ?? BACKOFF_LAST;
    after(wait, () => { if (it.state === 'retry') { it.state = 'wait'; pump(); } });
  };
  const enqueue = (p: Piece) => {
    items.push({ seq: seqNo++, blob: p.blob, from: p.from, to: p.to, cutAt: d.now(), lang, text: '', via: 'server', state: 'wait', tries: 0, bad: false, tok: 0 });
    pump();
  };

  // ---- server path: mic capture ----
  let cap: Capture | null = null;
  let reopening = false;
  let resumeWait = false;

  const closeCapture = () => {
    const c = cap;
    cap = null;
    if (!c) return;
    try { if (c.node?.port) c.node.port.onmessage = null; if (c.node) c.node.onaudioprocess = null; } catch { /* closed */ }
    try { c.src?.disconnect(); c.node?.disconnect(); } catch { /* closed */ }
    try { for (const t of c.stream.getTracks()) { (t as any).onended = null; t.stop(); } } catch { /* stopped */ }
    try { c.ctx.onstatechange = null; const p = c.ctx.close?.(); if (p?.catch) p.catch(() => {}); } catch { /* closed */ }
  };

  const feed = (c: Capture, frame: Float32Array) => {
    if (!running || cap !== c || mode !== 'server') return;
    const out = seg.push(frame, c.rate, d.now() - (frame.length / c.rate) * 1000);
    for (const p of out) enqueue(p);
    const h = seg.active;
    if (h !== hearing) { hearing = h; show(); }
  };

  const openCapture = async (g: number): Promise<'ok' | 'denied' | 'none' | 'fail' | 'stale'> => {
    let stream: MediaStream;
    try {
      stream = await d.getUserMedia!({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      if (g !== gen || !running) return 'stale';
      const n = String((e as any)?.name ?? '');
      if (/NotAllowed|Security|PermissionDenied/i.test(n)) return 'denied';
      if (/NotFound|DevicesNotFound/i.test(n)) return 'none';
      return 'fail';
    }
    if (g !== gen || !running) { try { stream.getTracks().forEach((t) => t.stop()); } catch { /* stopped */ } return 'stale'; }
    let ctx: any;
    try { ctx = new d.AudioContext!(); } catch { try { stream.getTracks().forEach((t) => t.stop()); } catch { /* stopped */ } return 'fail'; }
    try { const r = ctx.resume?.(); if (r?.catch) r.catch(() => {}); } catch { /* resumed later */ }
    const c: Capture = { stream, ctx, node: null, src: null, rate: ctx.sampleRate || 48000, worklet: false };
    try {
      if (!ctx.audioWorklet || !d.AudioWorkletNode) throw new Error('no worklet');
      await ctx.audioWorklet.addModule(d.workletUrl);
      c.node = new d.AudioWorkletNode(ctx, 'ear-capture');
      c.node.port.onmessage = (e: any) => { if (e?.data) feed(c, e.data as Float32Array); };
      c.worklet = true;
    } catch {
      try {
        c.node = ctx.createScriptProcessor(4096, 1, 1);
        c.node.onaudioprocess = (e: any) => feed(c, new Float32Array(e.inputBuffer.getChannelData(0)));
      } catch {
        try { stream.getTracks().forEach((t) => t.stop()); ctx.close?.(); } catch { /* closed */ }
        return 'fail';
      }
    }
    if (g !== gen || !running) { cap = c; closeCapture(); return 'stale'; }
    try {
      c.src = ctx.createMediaStreamSource(stream);
      c.src.connect(c.node);
      c.node.connect(ctx.destination);
    } catch { cap = c; closeCapture(); return 'fail'; }
    for (const t of stream.getAudioTracks()) {
      const f = () => { if (cap === c) check(); };
      if ((t as any).addEventListener) t.addEventListener('ended', f); else (t as any).onended = f;
    }
    ctx.onstatechange = () => { if (cap === c) check(); };
    cap = c;
    return 'ok';
  };

  // the mic track ended or the context is not running: open it again, and keep trying
  const reopen = async () => {
    if (reopening || !running || mode !== 'server') return;
    reopening = true;
    const g = gen;
    for (const p of seg.flush()) enqueue(p);
    closeCapture();
    hearing = false;
    phase = 'opening';
    show();
    let wait = 500;
    while (g === gen && running && mode === 'server') {
      const r = await openCapture(g);
      if (g !== gen || !running) break;
      if (r === 'ok') { phase = 'open'; show(); break; }
      if (r === 'denied') { giveUp('denied'); break; }
      if (r === 'none' && d.Recognizer) { phase = 'open'; toBrowser(new Error('no mic'), false); break; }
      await sleep(wait);
      wait = Math.min(wait * 2, 5000);
    }
    reopening = false;
  };

  const check = () => {
    if (!running) return;
    if (mode === 'browser') {
      if (rec && d.now() - lastAct > STALL_MS) { flushPend(); stopRec(); }
      if (!rec && !restartTimer && phase === 'open') scheduleRestart(false);
      return;
    }
    const c = cap;
    if (!c || reopening) return;
    const ended = c.stream.getAudioTracks().some((t) => t.readyState === 'ended');
    if (ended) { void reopen(); return; }
    if (c.ctx.state !== 'running') {
      try { const r = c.ctx.resume?.(); if (r?.catch) r.catch(() => {}); } catch { /* retried */ }
      if (!resumeWait) {
        resumeWait = true;
        after(1000, () => { resumeWait = false; if (cap === c && c.ctx.state !== 'running') void reopen(); });
      }
    }
  };
  const poll = () => { check(); after(POLL_MS, poll); };

  // ---- browser path ----
  let rec: any = null;
  let lastAct = 0;
  let restartTimer: unknown = null;
  let rDelay = RESTART_MIN;
  let canReturn = false;
  let againIn = SERVER_AGAIN_MS; // doubles each time the server path fails again, so the mic does not swing back and forth
  let pend: { alts: string[]; from: number; to: number } | null = null;
  let pendTimer: unknown = null;
  let wordFrom = 0;

  const flushPend = () => {
    cancel(pendTimer); pendTimer = null;
    const p = pend;
    pend = null;
    if (!p) return;
    lastDel = { words: wordsOf(p.alts[0]), at: d.now() };
    emit(p.alts, p.from, p.to, 'browser');
  };
  const addFinal = (alts: string[], from: number) => {
    const now = d.now();
    const b = wordsOf(alts[0]);
    if (!b.length) return;
    if (pend) {
      const a = wordsOf(pend.alts[0]);
      if (prefixOf(b, a)) { pend = { alts, from: pend.from, to: now }; cancel(pendTimer); pendTimer = after(SETTLE_MS, flushPend); return; }
      if (prefixOf(a, b)) return;
      flushPend();
    } else if (lastDel && now - lastDel.at < 4000 && from - lastDel.at < FRESH_MS) {
      // the phone often gives one sentence twice; the same word begun well after it ("paid", "paid") is a new one
      if (prefixOf(lastDel.words, b)) return;
      if (prefixOf(b, lastDel.words)) {
        // the recogniser said the same sentence again with more words: only the new words are new
        const tail = alts[0].split(/\s+/).filter(Boolean).slice(lastDel.words.length).join(' ');
        if (!tail) return;
        lastDel = { words: b, at: now };
        emit([tail], from, now, 'browser');
        return;
      }
    }
    pend = { alts, from, to: now };
    pendTimer = after(SETTLE_MS, flushPend);
  };

  const bargeText = (text: string) => {
    const ln = cur;
    if (!ln || ln.fired || !running) return;
    const ws = wordsOf(text);
    const m = matchFlags(ws, ln.words);
    if (m.filter((x) => !x).length >= 2) { ln.fired = true; events.onBargeIn?.(); }
  };

  const startRec = () => {
    if (!running || mode !== 'browser' || rec || !d.Recognizer) return;
    let r: any;
    try { r = new d.Recognizer(); } catch { scheduleRestart(true); return; }
    const startedAt = d.now();
    lastAct = startedAt;
    let seen = 0, interim = '', got = false, over = false, err = '';
    r.lang = webLocale(lang);
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 5;
    const finish = () => {
      if (over) return;
      over = true;
      if (rec === r) rec = null;
      if (interim) { addFinal([interim], wordFrom || d.now()); interim = ''; }
      wordFrom = 0;
      flushPend();
      hearing = false;
      const failing = (!!err && err !== 'no-speech' && err !== 'aborted') || (!got && d.now() - startedAt < 1000);
      scheduleRestart(failing);
      show();
    };
    r.onresult = (ev: any) => {
      if (rec !== r || over) return;
      lastAct = d.now();
      const res = ev.results;
      let i = seen;
      for (; i < res.length; i++) {
        if (!res[i].isFinal) break;
        const alts = Array.from(res[i] as ArrayLike<any>).map((a: any) => String(a?.transcript ?? '').trim()).filter(Boolean);
        seen = i + 1;
        if (alts.length) { addFinal(alts, wordFrom || d.now()); wordFrom = 0; bargeText(alts[0]); }
      }
      const parts: string[] = [];
      for (let k = i; k < res.length; k++) parts.push(String(res[k][0]?.transcript ?? ''));
      interim = parts.join(' ').trim();
      got = true; rDelay = RESTART_MIN;
      if (recNet) { recNet = false; }
      if (interim) {
        if (!wordFrom) wordFrom = d.now();
        events.onInterim?.(interim);
        bargeText(interim);
      }
      hearing = !!interim;
      show();
    };
    r.onerror = (ev: any) => {
      if (rec !== r || over) return;
      const e = String(ev?.error ?? '');
      if (e === 'not-allowed' || e === 'service-not-allowed') { over = true; rec = null; giveUp('denied'); return; }
      err = e;
      if (e === 'network') { recNet = true; }
      finish();
    };
    r.onend = () => { if (rec === r) finish(); };
    r.onspeechstart = () => { if (rec === r) { lastAct = d.now(); hearing = true; events.onLevel?.(0.4); show(); } };
    r.onspeechend = () => { if (rec === r) { events.onLevel?.(0); } };
    rec = r;
    try { r.start(); } catch { err = 'start'; finish(); }
  };
  const scheduleRestart = (failing: boolean) => {
    if (restartTimer || !running || mode !== 'browser') return;
    const wait = rDelay;
    rDelay = failing ? Math.min(RESTART_MAX, rDelay * 2) : RESTART_MIN;
    restartTimer = after(wait, () => { restartTimer = null; startRec(); });
  };
  const stopRec = () => {
    cancel(restartTimer); restartTimer = null;
    const r = rec;
    rec = null;
    if (r) { r.onresult = r.onerror = r.onend = r.onspeechstart = r.onspeechend = null; try { r.abort(); } catch { /* ended */ } }
    cancel(pendTimer); pendTimer = null; pend = null;
  };

  // ---- switching between the two paths ----
  const toBrowser = (err: unknown, mark = true) => {
    if (mode === 'browser') return;
    for (const p of seg.flush()) enqueue(p);
    if (mark) d.failed(path, err);
    mode = 'browser';
    canReturn = true;
    closeCapture();
    hearing = false;
    fails = 0;
    rDelay = RESTART_MIN;
    startRec();
    pump();
    show();
    after(againIn, backToServer);
    if (mark) againIn = Math.min(againIn * 2, SERVER_AGAIN_MAX);
  };
  const backToServer = () => {
    if (!running || mode !== 'browser' || !canReturn || !d.getUserMedia || !d.AudioContext) return;
    const p = d.micPath(lang);
    if (p === 'browser' || !d.online() || hearing) { after(p === 'browser' || !d.online() ? 5000 : 2000, backToServer); return; }
    stopRec();
    mode = 'server';
    path = p;
    fails = 0;
    recNet = false;
    const g = gen;
    void openCapture(g).then((r) => {
      if (g !== gen || !running) return;
      if (r === 'ok') { phase = 'open'; show(); return; }
      if (r === 'denied') { giveUp('denied'); return; }
      toBrowser(new Error('mic'), false);
    });
  };

  const giveUp = (why: 'denied' | 'unsupported') => {
    teardown();
    phase = why;
    show();
  };

  const teardown = () => {
    gen++;
    running = false;
    for (const h of timers) d.clearTimeout(h);
    timers.clear();
    restartTimer = null; pendTimer = null; pend = null; resumeWait = false; reopening = false;
    stopRec();
    closeCapture();
    if (unVisible) { unVisible(); unVisible = null; }
    items = [];
    lines = []; cur = null; lastDel = null;
    seg = new Segmenter({ onWindow });
    hearing = false; fails = 0; recNet = false; canReturn = false; againIn = SERVER_AGAIN_MS; lvMax = 0; lvAt = -1;
    startP = null;
  };

  // ---- the Ear ----
  const ear: Ear = {
    start(l: Lang): Promise<EarState> {
      lang = l;
      if (running) return startP ?? Promise.resolve(st);
      running = true;
      gen++;
      const g = gen;
      phase = 'opening';
      show();
      const p = d.micPath(l);
      const canServer = !!d.getUserMedia && !!d.AudioContext;
      const toBrowserMode = () => {
        if (!d.Recognizer) { giveUp('unsupported'); return; }
        mode = 'browser';
        phase = 'open';
        startRec();
        show();
      };
      unVisible = d.onVisible(() => { check(); });
      after(POLL_MS, poll);
      if (p === 'browser' || !canServer) {
        toBrowserMode();
        if (running && canServer && d.getUserMedia) { canReturn = true; after(SERVER_AGAIN_MS, backToServer); }
        return Promise.resolve(st);
      }
      mode = 'server';
      path = p;
      startP = openCapture(g).then((r): EarState => {
        if (g !== gen || !running) return st;
        startP = null;
        if (r === 'ok') { phase = 'open'; show(); return st; }
        if (r === 'denied') { giveUp('denied'); return st; }
        if ((r === 'none' || r === 'fail') && d.Recognizer) { toBrowserMode(); canReturn = r === 'fail'; if (canReturn) after(SERVER_AGAIN_MS, backToServer); return st; }
        if (r === 'none') { giveUp('unsupported'); return st; }
        // the mic is busy for now: keep trying in the background
        void reopen();
        return st;
      });
      return startP;
    },
    stop() {
      if (!running && phase === 'off') return;
      teardown();
      phase = 'off';
      show();
    },
    setLang(l: Lang) {
      if (l === lang) return;
      lang = l;
      if (running && mode === 'browser' && rec) {
        const r = rec;
        rec = null;
        r.onresult = r.onerror = r.onend = r.onspeechstart = r.onspeechend = null;
        flushPend();
        try { r.abort(); } catch { /* ended */ }
        cancel(restartTimer); restartTimer = null;
        restartTimer = after(RESTART_MIN, () => { restartTimer = null; startRec(); });
      }
    },
    state: () => st,
    speaking(text: string | null) {
      const t = d.now();
      if (cur) { cur.end = t; cur = null; }
      if (text === null) return;
      const ln: Line = { words: wordsOf(text), start: t, end: null, leakSum: 0, leakN: 0, loud: 0, gap: 0, fired: false };
      cur = ln;
      lines.push(ln);
      if (lines.length > 4) lines.shift();
    },
    type(text: string) {
      const x = (text ?? '').trim();
      if (!x) return;
      if (!running) { const t = d.now(); emit([x], t, t, 'typed'); return; }
      const t = d.now();
      items.push({ seq: seqNo++, blob: null, from: t, to: t, cutAt: t, lang, text: x, via: 'typed', state: 'done', tries: 0, bad: false, tok: 0 });
      drain();
    },
  };
  return ear;
}
