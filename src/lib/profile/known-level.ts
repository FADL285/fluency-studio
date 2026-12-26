import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { computeOverallCefr, isLevelSet } from "@/lib/levels";
import type { CefrLevel } from "@/lib/types/domain";

/** The level the learner picked or a test found, or null while it is still the starting guess. */
export async function getKnownLevel(userId: string): Promise<CefrLevel | null> {
  const [profile] = await getDb()
    .select({ cefrBySkill: schema.userProfile.cefrBySkill })
    .from(schema.userProfile)
    .where(eq(schema.userProfile.userId, userId))
    .limit(1);
  return profile && isLevelSet(profile.cefrBySkill) ? computeOverallCefr(profile.cefrBySkill) : null;
}
