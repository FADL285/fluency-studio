import { sameLevelForAllSkills } from "@/lib/levels";
import type { CefrLevel } from "@/lib/types/domain";

/** Saves the learner's level. Throws when it was not saved. */
export async function saveLevel(level: CefrLevel): Promise<void> {
  const response = await fetch("/api/profile", {
    method: "PATCH",
    signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cefrBySkill: sameLevelForAllSkills(level) }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}
