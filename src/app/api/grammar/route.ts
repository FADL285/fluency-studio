import { desc, eq, isNull, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  getDb,
  rowToGrammarDto,
  schema,
} from "@/lib/db";
import { createStarterGrammarNotes } from "@/lib/demo/seed-data";
import type { GrammarNoteDto } from "@/lib/types/domain";

/**
 * GET /api/grammar?cefr=B1|B2|C1&q=...
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const cefr = searchParams.get("cefr")?.trim().toUpperCase() ?? "";
  const query = searchParams.get("q")?.trim().toLowerCase() ?? "";

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.grammarNotes)
    .where(
      or(
        eq(schema.grammarNotes.userId, user.id),
        isNull(schema.grammarNotes.userId),
      ),
    )
    .orderBy(desc(schema.grammarNotes.createdAt));

  // A learner with no notes yet sees the curated starter set.
  const allNotes: GrammarNoteDto[] =
    rows.length > 0 ? rows.map(rowToGrammarDto) : createStarterGrammarNotes();

  const notes = allNotes.filter((note) => {
    if (cefr && cefr !== "ALL" && note.cefrLevel !== cefr) {
      return false;
    }
    if (query) {
      const text = [
        note.title,
        note.explanationAr,
        note.commonMistakesAr,
        ...note.examples.map((ex) => `${ex.sentenceEn} ${ex.meaningAr}`),
      ]
        .join(" ")
        .toLowerCase();
      if (!text.includes(query)) {
        return false;
      }
    }
    return true;
  });

  return NextResponse.json(
    {
      notes,
      total: notes.length,
    },
    { status: 200 },
  );
}
