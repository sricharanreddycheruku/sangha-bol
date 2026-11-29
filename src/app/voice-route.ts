import { hasCmd, matchName } from '../parser';
import { resolveVoiceRoutes, type Route } from './voice-routes.mjs';

export function voiceRoute(alts: string[], names: string[], screen: 'home' | 'records') {
  const routes: Route[] = alts.filter(a => a.trim()).map(a => {
    const start = hasCmd(a, 'start');
    const share = hasCmd(a, 'sendfile');
    const balance = hasCmd(a, 'balance') || hasCmd(a, 'passbook');
    if (screen === 'home' && start && !share && !balance) return { kind: 'start', names: [] };
    if (screen === 'records' && share && !start && !balance) return { kind: 'share', names: [] };
    if (start || share || (screen === 'home' && !balance)) return { kind: 'retry', names: [] };
    const m = matchName(a, names);
    return { kind: 'member', names: m.best ? [m.best] : m.ambiguous ? m.close : [], ambiguous: m.ambiguous };
  });
  return resolveVoiceRoutes(routes);
}
