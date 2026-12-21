/** Live voice bills the open microphone by the minute, even when nobody talks. */
export const LIVE_IDLE_LIMIT_MS = 60_000;

/** True once neither the learner nor the coach has spoken for the whole limit. */
export function isLiveIdle(state: {
  lastActivityAt: number;
  coachSpeaking: boolean;
  now: number;
}): boolean {
  return !state.coachSpeaking && state.now - state.lastActivityAt >= LIVE_IDLE_LIMIT_MS;
}
