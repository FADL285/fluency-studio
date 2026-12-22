import "server-only";
import { config } from "dotenv";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { curriculumUnits } from "@/lib/db/schema";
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
  businessWritingPrompts: number;
}

/**
 * Upserts all 43 curriculum units into Neon Postgres when DATABASE_URL is configured.
 * Exits cleanly in Local Demo Mode when DATABASE_URL is unset.
 */
export async function seedCurriculum(): Promise<SeedSummary> {
  const summary: SeedSummary = {
    skipped: false,
    totalUnits: ALL_SEED_UNITS.length,
    generalUnits: CURRICULUM_GENERAL_UNITS.length,
    businessTechUnits: BUSINESS_TECH_UNITS.length,
    slangUnits: NATIVE_SLANG_UNITS.length,
    businessWritingPrompts: BUSINESS_WRITING_PROMPTS.length,
  };

  if (!isDatabaseConfigured()) {
    console.log(
      `[seed] DATABASE_URL is not configured; skipping database upsert (Local Demo Mode). Prepared ${summary.totalUnits} units (${summary.generalUnits} general, ${summary.businessTechUnits} business_tech, ${summary.slangUnits} slang) and ${summary.businessWritingPrompts} writing prompts.`,
    );
    return { ...summary, skipped: true };
  }

  const db = getDb();

  for (const unit of ALL_SEED_UNITS) {
    const objectives = [unit.track, unit.grammarFocus, unit.ipaFocus];
    const vocabIds = unit.vocab.map((item) => item.term);
    const grammarIds = unit.quiz.map((item) => item.id);

    await db
      .insert(curriculumUnits)
      .values({
        id: unit.id,
        slug: unit.slug,
        title: unit.title,
        descriptionAr: unit.descriptionAr,
        cefrLevel: unit.cefrLevel,
        orderIndex: unit.orderIndex,
        objectives,
        vocabIds,
        grammarIds,
      })
      .onConflictDoUpdate({
        target: curriculumUnits.id,
        set: {
          slug: unit.slug,
          title: unit.title,
          descriptionAr: unit.descriptionAr,
          cefrLevel: unit.cefrLevel,
          orderIndex: unit.orderIndex,
          objectives,
          vocabIds,
          grammarIds,
        },
      });
  }

  console.log(
    `[seed] Upserted ${summary.totalUnits} curriculum units (general: ${summary.generalUnits}, business_tech: ${summary.businessTechUnits}, slang: ${summary.slangUnits}); ${summary.businessWritingPrompts} business writing prompts ready in seed-data.`,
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
