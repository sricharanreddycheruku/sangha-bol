import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkLocal, installLocal, localApi, localReady, useLocal } from '../src/ondevice';

const g = globalThis as any;
const withRec = (rec: unknown) => { g.window = { SpeechRecognition: rec }; };
afterEach(() => { delete g.window; });

describe("Chrome's on-phone speech recognition", () => {
  it('reports unavailable in a browser without the calls', async () => {
    withRec(function R() {});
    expect(localApi()).toBe(false);
    expect(await checkLocal('te')).toBe('unavailable');
    expect(localReady('te')).toBe(false);
  });

  it('asks for the language locale with on-phone processing', async () => {
    const available = vi.fn(async () => 'available');
    withRec(Object.assign(function R() {}, { available }));
    expect(await checkLocal('te')).toBe('available');
    expect(available).toHaveBeenCalledWith({ langs: ['te-IN'], processLocally: true });
    expect(localReady('te')).toBe(true);
  });

  it('uses or-IN for Odia and treats a thrown check as unavailable', async () => {
    const available = vi.fn(async () => { throw new Error('no'); });
    withRec(Object.assign(function R() {}, { available }));
    expect(await checkLocal('od')).toBe('unavailable');
    expect(available).toHaveBeenCalledWith({ langs: ['or-IN'], processLocally: true });
  });

  it('installs the pack and is ready after', async () => {
    const install = vi.fn(async () => true);
    withRec(Object.assign(function R() {}, { available: async () => 'downloadable', install }));
    expect(await checkLocal('hi')).toBe('downloadable');
    expect(localReady('hi')).toBe(false);
    expect(await installLocal('hi')).toBe(true);
    expect(install).toHaveBeenCalledWith({ langs: ['hi-IN'], processLocally: true });
    expect(localReady('hi')).toBe(true);
  });

  it('a refused install falls back to the real state', async () => {
    withRec(Object.assign(function R() {}, { available: async () => 'downloadable', install: async () => { throw new Error('denied'); } }));
    expect(await installLocal('ta')).toBe(false);
    expect(localReady('ta')).toBe(false);
  });

  it('turns on on-phone mode only where the recogniser has it', () => {
    const r: any = { processLocally: false };
    expect(useLocal(r)).toBe(true);
    expect(r.processLocally).toBe(true);
    expect(useLocal({})).toBe(false);
  });
});
