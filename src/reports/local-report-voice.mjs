// Only a voice explicitly marked local by the platform can read private financial totals.
export function localReportVoice(voices, lang) {
  const locale = tag => typeof tag === 'string' ? tag.replace(/_/g, '-').toLowerCase() : '';
  const candidates = voices.filter(v => v.localService === true && locale(v.lang).split('-')[0] === lang);
  return candidates.find(v => locale(v.lang) === lang + '-in') ?? candidates[0];
}
