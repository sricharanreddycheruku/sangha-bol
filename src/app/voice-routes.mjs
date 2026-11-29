// STT alternatives are competing hypotheses, not pieces of one utterance.
// Require agreement before starting a meeting, sharing a file, or selecting a member.
export function resolveVoiceRoutes(routes) {
  if (!routes.length) return { kind: 'retry', names: [] };
  const names = [...new Set(routes.flatMap(r => r.names ?? []))];
  const intents = new Set(routes.map(r => r.kind));
  if (intents.size !== 1) return { kind: 'retry', names: [] };
  const kind = routes[0].kind;
  if (kind === 'start' || kind === 'share') return { kind, names: [] };
  if (kind !== 'member') return { kind: 'retry', names: [] };
  if (names.length === 1 && routes.every(r => r.names.length === 1 && !r.ambiguous)) return { kind: 'member', names };
  return { kind: 'choose', names };
}

/** Distinguish interpretations that would affect different ledger subjects or attendance marks. */
export function conflictingTargets(targets) {
  return new Set(targets.map(x => JSON.stringify(x))).size > 1;
}
