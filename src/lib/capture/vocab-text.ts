import "server-only";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { schema } from "@/lib/db";
import type { MergeOrCreateVocabResult } from "@/lib/fsrs/dedup";

const { vocabItems } = schema;
const TEXT_COLUMNS = ["primaryMeaningAr", "nuanceAr", "mnemonicAr", "examples", "allMeanings"] as const;
type VocabRow = typeof vocabItems.$inferSelect;
type VocabText = Pick<VocabRow, (typeof TEXT_COLUMNS)[number]>;

/**
 * Matches only while a word's Arabic text is still what `row` holds. A write based on text
 * read earlier uses it so it never undoes a correction the learner saved in the meantime.
 */
export function vocabTextUnchanged(row: VocabText): SQL | undefined {
  return and(
    ...TEXT_COLUMNS.map(
      (name) => sql`${vocabItems[name]} is not distinct from ${sql.param(row[name], vocabItems[name])}`,
    ),
  );
}

/** The `updatedAt` to `set`: always later than the version it replaces, because the offline cache keeps the newest one. */
export const nextUpdatedAt = (now: Date): SQL =>
  sql`greatest(${sql.param(now, vocabItems.updatedAt)}::timestamp, ${vocabItems.updatedAt} + interval '1 millisecond')`;

/**
 * The explanation columns to `set` when a word is saved again: what the save filled in, or
 * whatever the word holds by now if its text was corrected since `rows` were read. The rest
 * of the update (contexts, tags, struggle count) still applies.
 */
export function filledVocabText(
  rows: VocabRow[],
  { item, filled }: Pick<MergeOrCreateVocabResult, "item" | "filled">,
): Partial<Record<keyof MergeOrCreateVocabResult["filled"], SQL>> {
  const row = rows.find(({ id }) => id === item.id);
  const unchanged = row ? vocabTextUnchanged(row) : sql`false`;
  return Object.fromEntries(
    (Object.keys(filled) as (keyof typeof filled)[]).map((name) => [
      name,
      // The text columns don't show a correction of the type alone.
      sql`case when ${name === "type" && row ? and(unchanged, eq(vocabItems.type, row.type)) : unchanged} then ${sql.param(filled[name], vocabItems[name])} else ${vocabItems[name]} end`,
    ]),
  );
}
