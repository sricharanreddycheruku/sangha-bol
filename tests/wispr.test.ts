import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetWispr, setWisprCaps, wisprDown, wisprUp } from '../src/wispr';
import { wavOf, wisprMessages, wisprSocket } from '../src/wisprStream';

// No Wispr key exists for this project yet: the Wispr endpoints here are mocks built from the public docs
// (api-docs.wisprflow.ai: generate_access_token, websocket_api), not a live check.

describe('Wispr Flow audio and socket messages', () => {
  it('writes 16 kHz 16-bit mono WAV', () => {
    const w = wavOf(new Float32Array([0, 1, -1]));
    const v = new DataView(w.buffer);
    expect(String.fromCharCode(...w.subarray(0, 4))).toBe('RIFF');
    expect(v.getUint16(22, true)).toBe(1);
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(34, true)).toBe(16);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 32767, -32768]);
  });
  it('sends auth with the language, one-second packets, then commit with the packet count', () => {
    const [auth, append, commit] = wisprMessages('tok', 'te', new Float32Array(16000 * 2 + 10)) as any[];
    expect(auth).toEqual({ type: 'auth', access_token: 'tok', language: ['te'] });
    expect(append.type).toBe('append');
    expect(append.position).toBe(0);
    expect(append.audio_packets.packets).toHaveLength(3);
    expect(append.audio_packets).toMatchObject({ packet_duration: 1, audio_encoding: 'wav', byte_encoding: 'base64' });
    expect(append.audio_packets.volumes).toHaveLength(3);
    expect(commit).toEqual({ type: 'commit', total_packets: 3 });
    expect((wisprMessages('t', 'od', new Float32Array(1))[0] as any).language).toEqual(['or']);
  });
  it('runs a take over the client socket and returns the final text', async () => {
    const sent: any[] = [];
    let url = '';
    class FakeWs {
      onopen?: () => void; onmessage?: (e: { data: string }) => void; onerror?: () => void; onclose?: () => void;
      constructor(u: string) { url = u; setTimeout(() => this.onopen?.(), 0); }
      send(d: string) {
        const m = JSON.parse(d); sent.push(m);
        if (m.type === 'auth') setTimeout(() => this.onmessage?.({ data: JSON.stringify({ status: 'auth' }) }), 0);
        if (m.type === 'commit') setTimeout(() => {
          this.onmessage?.({ data: JSON.stringify({ status: 'text', final: false, body: { text: 'podupu' } }) });
          this.onmessage?.({ data: JSON.stringify({ status: 'text', final: true, body: { text: ' podupu vanda ' } }) });
        }, 0);
      }
      close() {}
    }
    const text = await wisprSocket('jwt', 'te', new Float32Array(8000), 2000, FakeWs as unknown as typeof WebSocket);
    expect(text).toBe('podupu vanda');
    expect(url).toBe('wss://platform-api.wisprflow.ai/api/v1/dash/client_ws?client_key=Bearer%20jwt');
    expect(sent.map((m) => m.type)).toEqual(['auth', 'append', 'commit']);
  });
  it('a refusal turns Wispr off for the session; other failures wait a minute', () => {
    vi.useFakeTimers();
    resetWispr(); setWisprCaps(true);
    expect(wisprUp()).toBe(true);
    wisprDown(new Error('timeout'));
    expect(wisprUp()).toBe(false);
    vi.advanceTimersByTime(61000);
    expect(wisprUp()).toBe(true);
    wisprDown(new Error('http 503'));
    vi.advanceTimersByTime(61000);
    expect(wisprUp()).toBe(false);
    resetWispr(); vi.useRealTimers();
  });
});
