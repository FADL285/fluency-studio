import "server-only";
import { config } from "dotenv";
import { getDb, isDemoMode } from "@/lib/db";
import { EXPRESSION_UNITS } from "@/lib/curriculum/expression-units";
import { upsertCurriculumUnits } from "@/lib/db/curriculum-seed";
import {
  ALL_SEED_UNITS,
  BUSINESS_TECH_UNITS,
  BUSINESS_WRITING_PROMPTS,
  CURRICULUM_GENERAL_UNITS,
  NATIVE_SLANG_UNITS,
} from "@/lib/db/seed-data";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

export interface SeedSummary {
  skipped: boolean;
  totalUnits: number;
  generalUnits: number;
  businessTechUnits: number;
  slangUnits: number;
  expressionUnits: number;
  businessWritingPrompts: number;
}

/**
 * Upserts all curriculum units into Neon Postgres when DATABASE_URL is configured.
 * Exits cleanly in Local Demo Mode when DATABASE_URL is unset (the demo database seeds itself).
 */
export async function seedCurriculum(): Promise<SeedSummary> {
  const summary: SeedSummary = {
    skipped: false,
    totalUnits: ALL_SEED_UNITS.length,
    generalUnits: CURRICULUM_GENERAL_UNITS.length,
    businessTechUnits: BUSINESS_TECH_UNITS.length,
    slangUnits: NATIVE_SLANG_UNITS.length,
    expressionUnits: EXPRESSION_UNITS.length,
    businessWritingPrompts: BUSINESS_WRITING_PROMPTS.length,
  };

  if (isDemoMode()) {
    console.log(
      `[seed] DATABASE_URL is not configured; skipping database upsert (Local Demo Mode). Prepared ${summary.totalUnits} units (${summary.generalUnits} general, ${summary.businessTechUnits} business_tech, ${summary.slangUnits} slang, ${summary.expressionUnits} expressions) and ${summary.businessWritingPrompts} writing prompts.`,
    );
    return { ...summary, skipped: true };
  }

  await upsertCurriculumUnits(getDb());

  console.log(
    `[seed] Upserted ${summary.totalUnits} curriculum units (general: ${summary.generalUnits}, business_tech: ${summary.businessTechUnits}, slang: ${summary.slangUnits}, expressions: ${summary.expressionUnits}); ${summary.businessWritingPrompts} business writing prompts ready in seed-data.`,
  );

  return summary;
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  (process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.js"));

if (isDirectExecution) {
  seedCurriculum()
    .then(() => {
      process.exit(0);
    })
    .catch((error: unknown) => {
      console.error("[seed] Failed to seed curriculum units:", error);
      process.exit(1);
    });
}
