import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/**
 * Saves how long one listening row has lasted so far. The player sends the total, not the
 * difference, so a repeated or late request can't add time or take it away.
 */
export async function saveListening(row: {
  id: string;
  userId: string;
  mediaId: string;
  durationSec: number;
}): Promise<void> {
  const { listeningSessions } = schema;
  await getDb()
    .insert(listeningSessions)
    .values(row)
    .onConflictDoUpdate({
      target: listeningSessions.id,
      set: { durationSec: sql`greatest(${listeningSessions.durationSec}, excluded.duration_sec)` },
      setWhere: eq(listeningSessions.userId, row.userId),
    });
}
