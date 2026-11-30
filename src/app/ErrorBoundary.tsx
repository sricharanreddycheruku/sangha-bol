import { Component, type ReactNode } from 'react';
import type { Lang } from '../ledger';
import { Icon } from './icons';
import { LANGS, PACKS, isExtra, type CoreLang } from '../lang';

const CORE: Record<CoreLang, { title: string; safe: string; reload: string }> = {
  te: { title: 'ఏదో తప్పు జరిగింది', safe: 'మీ లెక్కలు ఈ ఫోన్‌లో భద్రంగా ఉన్నాయి. ఒకసారి మళ్ళీ తెరవండి.', reload: 'మళ్ళీ తెరవండి' },
  hi: { title: 'कुछ गड़बड़ हो गई', safe: 'आपका हिसाब इसी फ़ोन में सुरक्षित है। एक बार फिर से खोलिए।', reload: 'फिर से खोलें' },
  en: { title: 'Something went wrong', safe: 'Your records are safe on this phone. Please open the app again.', reload: 'Open again' },
};

/** Language for the message: ?lang= first, else the page language the app last set. */
export function crashLang(): Lang {
  const p = new URLSearchParams(location.search).get('lang');
  const l = p ?? document.documentElement.lang;
  return (LANGS as string[]).includes(l) ? (l as Lang) : 'te';
}

/** Catches a screen that fails to draw. The entries are in IndexedDB, so nothing is lost; a reload starts the screens again. */
export default class ErrorBoundary extends Component<{ children: ReactNode; lang?: Lang }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    if (!this.state.failed) return this.props.children;
    const lang = this.props.lang ?? crashLang();
    const s = isExtra(lang) ? PACKS[lang].crash : CORE[lang];
    return (
      <section className="screen crash" role="alert">
        <h1><Icon name="alert" size={26} /> {s.title}</h1>
        <p>{s.safe}</p>
        <button type="button" className="primary" onClick={() => location.reload()}>{s.reload}</button>
      </section>
    );
  }
}

/** Throws only with ?crash, so the message above can be checked in a browser. */
export function CrashTest() {
  if (new URLSearchParams(location.search).has('crash')) throw new Error('crash test');
  return null;
}
