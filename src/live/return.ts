export type LiveMicReturnAction = 'start' | 'keep' | 'stop';

export function liveMicReturnAction(micOpen: boolean, started: boolean): LiveMicReturnAction {
  if (!micOpen) return 'stop';
  return started ? 'keep' : 'start';
}
