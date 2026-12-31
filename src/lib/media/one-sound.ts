let stopCurrent: (() => void) | null = null;

/**
 * Call before playing or recording anything next to other players: whatever else was playing is
 * stopped with the function it gave here. Keep `stop` the same function between calls.
 */
export function takeSound(stop: () => void): void {
  const stopOther = stopCurrent;
  stopCurrent = stop;
  if (stopOther !== stop) stopOther?.();
}
