// Completeness and locale checks for the seven added languages.
import { describe, expect, it } from 'vitest';
import { PACKS, LANGS, LANG_NAMES, LOCALE, isoOf, isExtra } from '../src/lang';
import type { ExtraLang } from '../src/lang';
import { str } from '../src/screens/strings';
import type { StrKey } from '../src/screens/strings';
import { rt } from '../src/reports/strings';
import type { RKey } from '../src/reports/strings';
// @ts-expect-error the proxy is plain JavaScript without a declaration file
import { LOCALE as API_LOCALE } from '../api.mjs';

const EXTRA = Object.keys(PACKS) as ExtraLang[];
const holes = (s: string) => (s.match(/\{[a-zA-Z0-9]+\}/g) ?? []).sort().join(',');
const skeleton = (o: Record<string, unknown>): string[] => Object.keys(o).sort();

describe('the ten languages', () => {
  it('are all in the picker with a native name', () => {
    expect(LANGS).toHaveLength(10);
    expect(new Set(LANGS).size).toBe(10);
    for (const l of LANGS) expect(LANG_NAMES[l].length).toBeGreaterThan(1);
    expect(LANGS.filter(isExtra).sort()).toEqual([...EXTRA].sort());
  });
});

describe.each(EXTRA)('pack %s', (lang) => {
  const p = PACKS[lang];
  it('has the same keys as the Bengali pack in every section', () => {
    for (const sec of ['ui', 'hints', 'screens', 'reports', 'purposes', 'decisions', 'say', 'about', 'ai', 'voicePath', 'voiceLabels', 'crash'] as const) {
      expect(skeleton((p as any)[sec]), sec).toEqual(skeleton((PACKS.bn as any)[sec]));
    }
  });
  it('writes every screen string, with the same {placeholders} as English', () => {
    for (const k of Object.keys(PACKS.bn.screens) as StrKey[]) {
      expect(str(k, lang).trim().length, k).toBeGreaterThan(0);
      expect(holes(str(k, lang)), k).toBe(holes(str(k, 'en')));
    }
  });
  it('writes every report string, with the same {placeholders} as English', () => {
    for (const k of Object.keys(PACKS.bn.reports) as RKey[]) {
      expect(rt(k, lang).trim().length, k).toBeGreaterThan(0);
      expect(holes(rt(k, lang)), k).toBe(holes(rt(k, 'en')));
    }
  });
  it('has no empty text anywhere in the pack', () => {
    const walk = (o: unknown, path: string) => {
      if (typeof o === 'string') expect(o.trim().length, path).toBeGreaterThan(0);
      else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, path + '.' + k);
    };
    walk(p, lang);
  });
  it('is written in its own script, not copied from English', () => {
    const same = Object.keys(p.screens).filter((k) => (p.screens as Record<string, string>)[k] === str(k as StrKey, 'en') && /[a-z]{4}/.test(str(k as StrKey, 'en')));
    expect(same.length / Object.keys(p.screens).length).toBeLessThan(0.1);
  });
});

describe('locale mapping', () => {
  const CODES: Record<string, string> = { te: 'te-IN', hi: 'hi-IN', en: 'en-IN', bn: 'bn-IN', mr: 'mr-IN', ta: 'ta-IN', kn: 'kn-IN', od: 'od-IN', ml: 'ml-IN', gu: 'gu-IN' };
  it('the app and the Sarvam proxy use the same ten codes', () => {
    expect(LOCALE).toEqual(CODES);
    expect(API_LOCALE).toEqual(CODES);
  });
  it('every locale is language-IN', () => {
    for (const l of LANGS) expect(LOCALE[l]).toMatch(/^[a-z]{2}-IN$/);
  });
  it('a browser voice tag is the two-letter code, with Odia as or', () => {
    expect(isoOf('od')).toBe('or');
    for (const l of LANGS.filter((x) => x !== 'od')) expect(isoOf(l)).toBe(l);
  });
});

describe('main controls carry English under the screen language', () => {
  it('Start, Yes save, Type and Close show both words in te and hi, one in en', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { createElement } = await import('react');
    const { Bi } = await import('../src/app/Bi');
    const { t } = await import('../src/i18n');
    const labels = [(l: 'te' | 'hi' | 'en') => t('start', l), (l: 'te' | 'hi' | 'en') => str('saveYes', l), (l: 'te' | 'hi' | 'en') => str('typeOpen', l), (l: 'te' | 'hi' | 'en') => t('lock', l)];
    for (const f of labels) {
      for (const l of ['te', 'hi'] as const) {
        const h = renderToStaticMarkup(createElement(Bi, { text: f(l), en: f('en'), lang: l }));
        expect(h).toContain(f(l));
        expect(h).toContain(`<small lang="en">${f('en')}</small>`);
      }
      expect(renderToStaticMarkup(createElement(Bi, { text: f('en'), en: f('en'), lang: 'en' }))).toBe(f('en').replace(/'/g, '&#x27;'));
    }
  });
});
