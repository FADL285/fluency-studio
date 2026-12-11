import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { wordLookupRequestSchema } from "@/features/capture/schemas";
import { lookupWordInContext } from "@/lib/ai/client";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  getDb,
  isDatabaseConfigured,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import type { VocabItemDto } from "@/lib/types/domain";

/**
 * POST /api/text/lookup
 * Explains a clicked word/phrase in context with natural Egyptian Arabic meanings and multi-meaning breakdown.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = wordLookupRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lookup parameters.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { word, sentence } = parsed.data;
  const normalized = normalizeLemma(word);
  let existingItem: VocabItemDto | null = null;
  let targetCefr = "B2";

  if (!isDatabaseConfigured()) {
    const store = getDemoStore();
    existingItem =
      store.vocab.find((item) => item.normalizedLemma === normalized) ?? null;
    targetCefr = store.profile.cefrBySkill.reading ?? "B2";
  } else {
    const db = getDb();
    const [existingRow] = await db
      .select()
      .from(schema.vocabItems)
      .where(
        and(
          eq(schema.vocabItems.userId, user.id),
          eq(schema.vocabItems.normalizedLemma, normalized),
        ),
      )
      .limit(1);
    existingItem = existingRow ? rowToVocabDto(existingRow) : null;

    const [profileRow] = await db
      .select()
      .from(schema.userProfile)
      .where(eq(schema.userProfile.userId, user.id))
      .limit(1);
    targetCefr = profileRow?.cefrBySkill?.reading ?? "B2";
  }

  const response = await lookupWordInContext({
    word,
    sentence,
    targetCefr,
    existingItem,
  });

  return NextResponse.json(response, { status: 200 });
}
