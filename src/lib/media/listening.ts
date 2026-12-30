import { studyDayKey } from "@/lib/daily-plan/study-day";

/** Listening rows, shared by the player that measures the time and the route that saves it. */

/** One row holds at most this much. */
export const MAX_LISTENING_SEC = 15 * 60;
/** Less than this is a stray tap, not practice. */
export const MIN_LISTENING_SEC = 5;

export interface ListeningRow {
  id: string;
  durationSec: number;
  /** How long ago the row began. Not a date, so a device with a wrong clock can't shift the day. */
  startedAgoMs: number;
}

/**
 * Adds up heard time into rows. Each row belongs to one study day and keeps its running total. It
 * stays pending until that total is saved, so a failed request is made up for by the next one.
 */
export class ListeningLog {
  private rows: Array<{ id: string; startedAt: number; ms: number; savedSec: number }> = [];

  add(ms: number, now = Date.now()): void {
    if (ms <= 0) return;
    if (ms > 1_000) {
      // A background tab can report a minute at once: go second by second, so midnight splits it.
      this.add(1_000, now - ms + 1_000);
      this.add(ms - 1_000, now);
      return;
    }
    let row = this.rows.at(-1);
    if (
      !row ||
      row.ms + ms > MAX_LISTENING_SEC * 1000 ||
      studyDayKey(new Date(row.startedAt)) !== studyDayKey(new Date(now))
    ) {
      row = { id: crypto.randomUUID(), startedAt: now, ms: 0, savedSec: 0 };
      this.rows.push(row);
    }
    row.ms += ms;
  }

  /** Rows with time that isn't saved yet. */
  pending(now = Date.now()): ListeningRow[] {
    return this.rows
      .map((row) => ({ ...row, durationSec: Math.floor(row.ms / 1000) }))
      .filter((row) => row.durationSec >= MIN_LISTENING_SEC && row.durationSec > row.savedSec)
      .map(({ id, durationSec, startedAt }) => ({
        id,
        durationSec,
        startedAgoMs: Math.max(0, now - startedAt),
      }));
  }

  markSaved({ id, durationSec }: Pick<ListeningRow, "id" | "durationSec">): void {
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
