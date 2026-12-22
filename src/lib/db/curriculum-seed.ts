import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "@/lib/db/schema";
import { curriculumUnits } from "@/lib/db/schema";
import { ALL_SEED_UNITS } from "@/lib/db/seed-data";

/** Upserts the public curriculum units. Used by `pnpm db:seed` and the demo database. */
export async function upsertCurriculumUnits(
  db: PgDatabase<PgQueryResultHKT, typeof schema>,
): Promise<void> {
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
}
