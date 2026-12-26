/** Listening rows, shared by the player that measures the time and the route that saves it. */

/** One row covers at most this long, so a lesson heard across midnight counts on both days. */
export const MAX_LISTENING_SEC = 15 * 60;
/** Less than this is a stray tap, not practice. */
export const MIN_LISTENING_SEC = 5;

export interface ListeningRow {
  id: string;
  durationSec: number;
}

/**
 * Adds up heard time into rows. Each row keeps its running total, and stays pending until that
 * total is saved, so a failed request is made up for by the next one.
 */
export class ListeningLog {
  private rows: Array<{ id: string; startedAt: number; ms: number; savedSec: number }> = [];

  add(ms: number, now = Date.now()): void {
    if (ms <= 0) return;
    let row = this.rows.at(-1);
    if (!row || now - row.startedAt > MAX_LISTENING_SEC * 1000) {
      row = { id: crypto.randomUUID(), startedAt: now - ms, ms: 0, savedSec: 0 };
      this.rows.push(row);
    }
    row.ms += ms;
  }

  /** Rows with time that isn't saved yet. */
  pending(): ListeningRow[] {
    return this.rows
      .map((row) => ({ id: row.id, savedSec: row.savedSec, durationSec: Math.floor(row.ms / 1000) }))
      .filter((row) => row.durationSec >= MIN_LISTENING_SEC && row.durationSec > row.savedSec)
      .map(({ id, durationSec }) => ({ id, durationSec: Math.min(durationSec, MAX_LISTENING_SEC) }));
  }

  markSaved({ id, durationSec }: ListeningRow): void {
    const row = this.rows.find((candidate) => candidate.id === id);
    if (row) row.savedSec = Math.max(row.savedSec, durationSec);
  }
}

/**
 * Reads whether the video is playing from a message of the embedded YouTube player, or null when
 * the message says nothing about it.
 */
export function youtubePlaying(data: unknown): boolean | null {
  try {
    const message = typeof data === "string" ? JSON.parse(data) : data;
    // The state comes alone after a change, and inside the details at the start.
    const state = message?.event === "onStateChange" ? message.info : message?.info?.playerState;
    return typeof state === "number" ? state === 1 : null;
  } catch {
    return null;
  }
}
