import { describe, expect, it } from 'vitest';
import { deviceOf, innerUrl } from '../src/app/device';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

describe('?device= layout switch', () => {
  it('defaults to auto, forces phone or laptop, remembers it, and auto clears it', () => {
    const s = mem();
    expect(deviceOf('', s)).toBe('auto');
    expect(deviceOf('?device=phone', s)).toBe('phone');
    expect(deviceOf('?lang=te', s)).toBe('phone');
    expect(deviceOf('?device=laptop', s)).toBe('laptop');
    expect(deviceOf('', s)).toBe('laptop');
    expect(deviceOf('?device=auto', s)).toBe('auto');
    expect(deviceOf('', s)).toBe('auto');
  });
  it('ignores unknown values and works without storage', () => {
    const s = mem();
    expect(deviceOf('?device=tv', s)).toBe('auto');
    expect(deviceOf('?device=phone', null)).toBe('phone');
  });
  it('the phone frame loads the same page marked inner, which never frames itself', () => {
    const u = innerUrl('http://x/?screen=turn&lang=te&device=phone');
    expect(u).toBe('/?screen=turn&lang=te&device=inner');
    expect(deviceOf(u.slice(1), mem())).toBe('inner');
  });
});
