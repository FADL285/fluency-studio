import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/**
 * Saves how long one listening row has lasted so far. The player sends the total, not the
 * difference, so a repeated or late request can't add time or take it away.
 * Returns false when the id is another learner's row, which stays as it is.
 */
export async function saveListening(row: {
  id: string;
  userId: string;
  mediaId: string;
  durationSec: number;
  /** When listening began: the day the time counts on. */
  createdAt: Date;
}): Promise<boolean> {
  const { listeningSessions } = schema;
  const saved = await getDb()
    .insert(listeningSessions)
    .values(row)
    .onConflictDoUpdate({
      target: listeningSessions.id,
      set: { durationSec: sql`greatest(${listeningSessions.durationSec}, excluded.duration_sec)` },
      setWhere: eq(listeningSessions.userId, row.userId),
    })
    .returning({ id: listeningSessions.id });
  return saved.length > 0;
}
