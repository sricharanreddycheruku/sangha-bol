import type { Lang } from './ledger';
import { isoOf } from './lang';

// Wispr Flow's client socket protocol (api-docs.wisprflow.ai/websocket_api); loaded only when the mic uses Wispr.
const WS = 'wss://platform-api.wisprflow.ai/api/v1/dash/client_ws';
const RATE = 16000;

/** One WAV file (44-byte header + 16-bit samples) for a run of samples in -1..1. */
export function wavOf(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  text(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return out;
}
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

/** The socket messages for a take: auth, one append of one-second packets, commit. */
export function wisprMessages(token: string, lang: Lang, samples: Float32Array): object[] {
  const packets: string[] = [], volumes: number[] = [];
  for (let i = 0; i < samples.length; i += RATE) {
    const part = new Float32Array(RATE); // equal lengths: the last second is padded with silence
    part.set(samples.subarray(i, i + RATE));
    let sum = 0; for (const x of part) sum += x * x;
    packets.push(b64(wavOf(part))); volumes.push(Math.sqrt(sum / RATE));
  }
  return [
    { type: 'auth', access_token: token, language: [isoOf(lang)] },
    { type: 'append', position: 0, audio_packets: { packets, volumes, packet_duration: 1, audio_encoding: 'wav', byte_encoding: 'base64' } },
    { type: 'commit', total_packets: packets.length },
  ];
}

/** Runs one take over the socket; resolves with the final text ('' if nothing was heard). */
export function wisprSocket(token: string, lang: Lang, samples: Float32Array, ms = 15000, Socket: typeof WebSocket = WebSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    const [auth, append, commit] = wisprMessages(token, lang, samples);
    const ws = new Socket(WS + '?client_key=' + encodeURIComponent('Bearer ' + token));
    let text = '';
    const done = (f: () => void) => { clearTimeout(t); try { ws.close(); } catch { /* closed */ } f(); };
    const t = setTimeout(() => done(() => reject(new Error('timeout'))), ms);
    ws.onopen = () => ws.send(JSON.stringify(auth));
    ws.onerror = () => done(() => reject(new Error('socket')));
    ws.onmessage = (e) => {
      let m: any;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m?.status === 'auth') { ws.send(JSON.stringify(append)); ws.send(JSON.stringify(commit)); return; }
      if (m?.status === 'error') { done(() => reject(new Error('wispr error'))); return; }
      if (m?.status === 'text' && typeof m.body?.text === 'string') {
        text = m.body.text.trim();
        if (m.final) done(() => resolve(text));
      }
    };
    ws.onclose = () => done(() => resolve(text));
  });
}

/** Recorded speech to text through Wispr Flow. */
export async function wisprTranscribe(audio: Blob, lang: Lang): Promise<string> {
  const r = await fetch('/api/wispr-token', { method: 'POST' });
  if (!r.ok) throw new Error('http ' + r.status);
  const { token } = await r.json();
  if (typeof token !== 'string' || !token) throw new Error('no token');
  // the recording is decoded and resampled to 16 kHz mono in the browser
  const raw = await new AudioContext().decodeAudioData(await audio.arrayBuffer());
  const off = new OfflineAudioContext(1, Math.ceil(raw.duration * RATE), RATE);
  const src = off.createBufferSource(); src.buffer = raw; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  return wisprSocket(token, lang, pcm);
}
