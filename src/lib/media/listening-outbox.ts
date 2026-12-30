import { MAX_LISTENING_AGE_MS, type ListeningRow } from "@/lib/media/listening";

/**
 * Listening time that the server hasn't confirmed yet, kept on this device so that leaving the
 * lesson or losing the network doesn't lose it. One entry per row, filed under the learner who
 * listened: the next account on this device never sends it.
 */

export type UnsavedRow = ListeningRow & { mediaId: string };

const prefixFor = (userId: string) => `fluency:listening:${userId}:`;

function keep(userId: string, row: UnsavedRow): void {
  try {
    localStorage.setItem(prefixFor(userId) + row.id, JSON.stringify(row));
  } catch {
    // Storage blocked or full: the row is still sent now, it just can't wait for later.
  }
}

/** Removes a row, unless it grew after `durationSec` was sent. */
function drop(userId: string, { id, durationSec }: UnsavedRow): void {
  try {
    const key = prefixFor(userId) + id;
    const kept = JSON.parse(localStorage.getItem(key) ?? "null") as UnsavedRow | null;
    if (kept && kept.durationSec <= durationSec) localStorage.removeItem(key);
  } catch {
    // Sending it again changes nothing, so a row that stays does no harm.
  }
}

function readUnsaved(userId: string): UnsavedRow[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(prefixFor(userId)))
      .map((key) => JSON.parse(localStorage.getItem(key) ?? "null") as UnsavedRow | null)
      .filter((row) => row !== null);
  } catch {
    return [];
  }
}

/** Saves one row, or leaves it on the device for later. Returns whether the server has it. */
export async function sendListening(userId: string, row: UnsavedRow): Promise<boolean> {
  const startedAgoMs = Math.max(0, Date.now() - row.startedAt);
  // Too old to be accepted, so it would wait here forever.
  if (startedAgoMs > MAX_LISTENING_AGE_MS) {
    drop(userId, row);
    return false;
  }
  keep(userId, row);
  const { id, mediaId, durationSec } = row;
  // keepalive lets the last save finish after the page is closed.
  const response = await fetch("/api/media/listening", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, mediaId, durationSec, startedAgoMs, userId }),
  }).catch(() => null);
  // Refused for what it holds: sending it again gives the same answer.
  if (response?.ok || response?.status === 400 || response?.status === 409) drop(userId, row);
  return response?.ok ?? false;
}

/** Sends everything that waits on this device. Returns whether any of it was saved. */
export async function sendUnsavedListening(userId: string): Promise<boolean> {
  const results = await Promise.all(readUnsaved(userId).map((row) => sendListening(userId, row)));
  return results.includes(true);
}
