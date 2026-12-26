import { after, NextResponse } from "next/server";
import { z } from "zod";
import { CEFR_LEVELS } from "@/lib/levels";
import { resolveRequestUser } from "@/lib/auth/session";
import { BodyTooLargeError, readLimitedJson } from "@/lib/http/limited-body";
import { MAX_GRAMMAR_PER_SESSION, MAX_IMPORT_SAVE_BYTES, isPublicWebUrl } from "@/lib/courses/extract";
import { MAX_WORDS_PER_PASTE } from "@/lib/courses/parse";
import { indexImportedItems } from "@/lib/capture/bulk-capture";
import { courseErrorResponse } from "@/lib/courses/http";
import { importForUser } from "@/lib/courses/import";

export const runtime = "nodejs";
/** The save is database work only, except for a word the preview gave no meaning: that one waits for the AI. */
export const maxDuration = 300;

const status = z.enum(["new", "saved", "known", "similar"]).optional();
const id = z.string().trim().min(1).max(100);

const importSchema = z
  .object({
    title: z.string().trim().max(160).default(""),
    destination: z.discriminatedUnion("type", [
      z.object({ type: z.literal("review") }),
      /** lessonId is set on a retry, to add failed items to the lesson the first save created. */
      z.object({ type: z.literal("course"), courseId: id, lessonId: id.optional() }),
    ]),
    sourceUrl: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .transform((value) => (value && isPublicWebUrl(value) ? value : undefined)),
    words: z
      .array(
        z.object({
          term: z.string().trim().min(1).max(80),
          meaningAr: z.string().trim().max(200).default(""),
          exampleEn: z.string().trim().max(300).default(""),
          ipa: z.string().trim().max(120).optional(),
          cefrLevel: z.enum(CEFR_LEVELS).optional(),
          status,
          existingId: id.optional(),
        }),
      )
      .max(MAX_WORDS_PER_PASTE),
    grammar: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(160),
          explanationAr: z.string().trim().min(1).max(4000),
          examples: z.array(z.string().trim().min(1).max(300)).max(6),
          status,
          existingId: id.optional(),
        }),
      )
      .max(MAX_GRAMMAR_PER_SESSION),
  })
  .refine((value) => value.words.length + value.grammar.length > 0)
  .refine((value) => value.destination.type === "review" || value.title.length > 0);

/**
 * POST /api/import
 * Body: { title, destination, sourceUrl?, words, grammar } — the items the
 * learner kept from the preview. New items get review cards; items they
 * already have are linked into the lesson (course) or skipped (review).
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await readLimitedJson(request, MAX_IMPORT_SAVE_BYTES);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json({ error: "Too much to save at once. Keep fewer items." }, { status: 413 });
    }
    throw error;
  }
  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Keep at least one word or rule (and name the lesson when saving to a course)." },
      { status: 400 },
    );
  }

  try {
    const result = await importForUser(user.id, parsed.data, {
      onSaved: (ids) => after(() => indexImportedItems(user.id, ids)),
    });
    return NextResponse.json({ result }, { status: 201 });
  } catch (error) {
    return courseErrorResponse(error);
  }
}
