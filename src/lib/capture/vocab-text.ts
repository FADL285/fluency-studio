import "server-only";
import { and, sql, type SQL } from "drizzle-orm";
import { schema } from "@/lib/db";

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

/**
 * The text columns to `set` when a word is saved again: the merged text, or whatever the
 * word holds by now if it was corrected since `rows` were read. The rest of the update
 * (contexts, tags, struggle count) still applies.
 */
export function mergedVocabText(rows: VocabRow[], merged: VocabText & { id: string }) {
  const row = rows.find(({ id }) => id === merged.id);
  const unchanged = row ? vocabTextUnchanged(row) : sql`false`;
  const keepCorrection = (name: (typeof TEXT_COLUMNS)[number]) =>
    sql`case when ${unchanged} then ${sql.param(merged[name], vocabItems[name])} else ${vocabItems[name]} end`;
  return {
    primaryMeaningAr: keepCorrection("primaryMeaningAr"),
    nuanceAr: keepCorrection("nuanceAr"),
    allMeanings: keepCorrection("allMeanings"),
    examples: keepCorrection("examples"),
  };
}
