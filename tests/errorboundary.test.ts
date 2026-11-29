import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ErrorBoundary from '../src/app/ErrorBoundary';

// no DOM in the test run: the boundary is driven by hand the way React drives it after a throw
function failed(lang: 'te' | 'hi' | 'en') {
  const b = new ErrorBoundary({ children: 'ok', lang });
  b.state = ErrorBoundary.getDerivedStateFromError();
  return renderToStaticMarkup(createElement('div', null, b.render()));
}

describe('error boundary', () => {
  it('shows the children while nothing failed', () => {
    expect(renderToStaticMarkup(createElement(ErrorBoundary, { lang: 'en', children: 'hello' }))).toBe('hello');
  });
  it('says the records are safe and offers a reload, in each language, with no stack', () => {
    expect(failed('en')).toContain('Your records are safe on this phone');
    expect(failed('te')).toContain('ఈ ఫోన్‌లో భద్రంగా');
    expect(failed('hi')).toContain('इसी फ़ोन में सुरक्षित');
    for (const l of ['te', 'hi', 'en'] as const) { expect(failed(l)).toContain('<button'); expect(failed(l)).not.toMatch(/at \w+ \(|Error:/); }
  });
});
