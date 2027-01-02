import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { captureAndSchedule } from "@/lib/capture/capture-service";
import { saveWord } from "@/lib/capture/save-words";
import { cefrLevelSchema, editableVocabTypes } from "@/lib/capture/schemas";
import { getDb, rowToVocabDto, schema } from "@/lib/db";
import type { CaptureResponse, VocabItemDto } from "@/lib/types/domain";

const vocabPostSchema = z
  .object({
    term: z.string().trim().min(1).optional(),
    text: z.string().trim().min(1).optional(),
    url: z.string().trim().url().optional(),
    type: z.enum([...editableVocabTypes, "correction"]).optional(),
    register: z.enum(["formal", "work_safe", "casual_only"]).nullable().optional(),
    region: z.enum(["US", "UK", "Both"]).optional(),
    ipa: z.string().nullable().optional(),
    primaryMeaningAr: z.string().trim().min(1).optional(),
    allMeanings: z
      .array(
        z.object({
          partOfSpeech: z.string(),
          meaningAr: z.string(),
          nuanceAr: z.string().optional(),
          exampleEn: z.string(),
          exampleAr: z.string().optional(),
        }),
      )
      .optional(),
    nuanceAr: z.string().nullable().optional(),
    mnemonicAr: z.string().nullable().optional(),
    examples: z
      .array(
        z.object({
          sentenceEn: z.string(),
          meaningAr: z.string(),
          contextTag: z.enum(["everyday", "tech", "ielts", "slang"]).optional(),
        }),
      )
      .optional(),
    cefrLevel: cefrLevelSchema.nullable().optional(),
    tags: z.array(z.string().trim().min(1)).optional(),
    sourceType: z.string().trim().min(1).optional().default("manual"),
    sourceUrl: z.string().trim().url().nullable().optional(),
    contextSentence: z.string().trim().optional(),
    timestampSec: z.number().nonnegative().optional(),
    /** True when sending the word again must not count as looking it up again. */
    repeatable: z.boolean().optional(),
  })
  .refine((data) => Boolean(data.term || data.text || data.url), {
    message: "Provide 'term', 'text', or 'url' to save a vocabulary item.",
  });

function filterVocabItems(
  items: VocabItemDto[],
  params: { q: string; cefr: string; source: string; tag: string },
): VocabItemDto[] {
  const query = params.q.trim().toLowerCase();
  const cefr = params.cefr.trim().toUpperCase();
  const source = params.source.trim().toLowerCase();
  const tag = params.tag.trim().toLowerCase();

  return items.filter((item) => {
    if (cefr && cefr !== "ALL" && item.cefrLevel !== cefr) {
      return false;
    }
    if (source && source !== "all" && item.sourceType.toLowerCase() !== source) {
      return false;
    }
    if (tag && tag !== "all" && !item.tags.some((t) => t.toLowerCase() === tag)) {
      return false;
    }
    if (query) {
      const haystacks = [
        item.term,
        item.normalizedLemma,
        item.primaryMeaningAr,
        item.nuanceAr ?? "",
        ...item.tags,
        ...item.examples.map((ex) => `${ex.sentenceEn} ${ex.meaningAr}`),
        ...item.sourceContexts.map((ctx) => ctx.sentence),
        // A bare link has no word of its own: people look for it by its address.
        item.term.startsWith("Note from ") ? (item.sourceUrl ?? "") : "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystacks.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

/**
 * GET /api/vocab?q=...&cefr=...&source=...&tag=...
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const filters = {
    q: searchParams.get("q") ?? "",
    cefr: searchParams.get("cefr") ?? "",
    source: searchParams.get("source") ?? "",
    tag: searchParams.get("tag") ?? "",
  };

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.vocabItems)
    .where(eq(schema.vocabItems.userId, user.id))
    .orderBy(desc(schema.vocabItems.updatedAt));
  const allItems: VocabItemDto[] = rows.map(rowToVocabDto);

  const items = filterVocabItems(allItems, filters);
  return NextResponse.json(
    {
      items,
      total: items.length,
    },
    { status: 200 },
  );
}

/**
 * POST /api/vocab
 * Saves a vocabulary item with lemma deduplication + automatic FSRS card creation or struggle boost.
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

  const parsed = vocabPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid vocabulary payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { term, text, url, sourceUrl, sourceType, tags, contextSentence, timestampSec, repeatable, ...known } =
    parsed.data;
  const { primaryMeaningAr } = known;
  const savedTerm = term ?? text;
  const link = sourceUrl ?? url;

  const response =
    savedTerm && primaryMeaningAr
      ? await saveWord(
          {
            ...known,
            term: savedTerm,
            primaryMeaningAr,
            sourceType,
            sourceUrl: link ?? null,
            tags,
            contextSentence,
            timestampSec,
          },
          { userId: user.id, repeatable },
        )
      : await captureAndSchedule({
          userId: user.id,
          text: savedTerm,
          url: link ?? undefined,
          contextSentence,
          sourceType,
          timestampSec,
          tags,
          known,
        });

  return NextResponse.json(response satisfies CaptureResponse, {
    status: response.status === "created" ? 201 : 200,
  });
}
