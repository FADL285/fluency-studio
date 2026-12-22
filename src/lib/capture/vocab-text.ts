import "server-only";
import { and, sql, type SQL } from "drizzle-orm";
import { schema } from "@/lib/db";

const { vocabItems } = schema;
const TEXT_COLUMNS = ["primaryMeaningAr", "nuanceAr", "mnemonicAr", "examples", "allMeanings"] as const;

/**
 * Matches only while a word's Arabic text is still what `row` holds. A write based on text
 * read earlier uses it so it never undoes a correction the learner saved in the meantime.
 */
export function vocabTextUnchanged(
  row: Pick<typeof vocabItems.$inferSelect, (typeof TEXT_COLUMNS)[number]>,
): SQL | undefined {
  return and(
    ...TEXT_COLUMNS.map(
      (name) => sql`${vocabItems[name]} is not distinct from ${sql.param(row[name], vocabItems[name])}`,
    ),
  );
}
