import type { CefrLevel } from "@/lib/types/domain";

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const satisfies readonly CefrLevel[];

/** What a new profile starts with. No skill was measured or picked yet. */
export const DEFAULT_CEFR_BY_SKILL = {
  reading: "B2",
  listening: "B2",
  writing: "B1",
  speaking: "B1",
} as const satisfies Record<string, CefrLevel>;

type LevelsBySkill = Record<string, CefrLevel>;

/** The learner's one overall level: the average of the four skills. */
export function computeOverallCefr(cefrBySkill: LevelsBySkill): CefrLevel {
  const ranks = Object.keys(DEFAULT_CEFR_BY_SKILL)
    .map((skill) => CEFR_LEVELS.indexOf(cefrBySkill[skill]))
    .filter((rank) => rank >= 0);
  if (ranks.length === 0) return "B2";
  return CEFR_LEVELS[Math.round(ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length)];
}

/**
 * The levels to save when the learner picks one level by hand. `overall` is what a pick or a test
 * leaves behind to say the level is no longer a guess, even when it equals the starting one.
 */
export function sameLevelForAllSkills(level: CefrLevel): LevelsBySkill {
  return { reading: level, listening: level, writing: level, speaking: level, overall: level };
}

/** False while the profile still has the starting guess. */
export function isLevelSet(cefrBySkill: LevelsBySkill): boolean {
  if (cefrBySkill.overall) return true;
  return Object.entries(DEFAULT_CEFR_BY_SKILL).some(([skill, level]) => cefrBySkill[skill] !== level);
}
