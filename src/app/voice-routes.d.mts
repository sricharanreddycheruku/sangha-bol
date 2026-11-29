export type Route = {kind: 'start' | 'share' | 'member' | 'retry'; names: string[]; ambiguous?: boolean};
export function resolveVoiceRoutes(routes: Route[]): {kind: 'start' | 'share' | 'member' | 'retry' | 'choose'; names: string[]};

export function conflictingTargets(targets: readonly unknown[]): boolean;
