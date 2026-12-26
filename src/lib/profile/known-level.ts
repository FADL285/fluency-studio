import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { knownLevel } from "@/lib/levels";
import type { CefrLevel } from "@/lib/types/domain";

/**
 * The level the learner picked or a test found, or null while it is still the starting guess.
 * Also null when it can't be read: assistants work without it, so it never fails their request.
 */
export async function getKnownLevel(userId: string): Promise<CefrLevel | null> {
  const [profile] = await getDb()
    .select({ cefrBySkill: schema.userProfile.cefrBySkill })
    .from(schema.userProfile)
    .where(eq(schema.userProfile.userId, userId))
    .limit(1)
    .catch((error: unknown) => {
      console.error("[profile] the learner's level could not be read", error);
      return [];
    });
  return knownLevel(profile?.cefrBySkill);
}
