import { z } from "zod";

/** Review time in ms. review_logs.duration_ms is a Postgres integer, so cap it at its max. */
const reviewDurationMs = z.number().int().nonnegative().max(2_147_483_647).optional();

export const cefrLevelSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);

/**
 * Validates incoming Quick Capture / API Capture requests (text, URL, or both).
 */
export const captureRequestSchema = z
  .object({
    text: z.string().trim().min(1).optional(),
    url: z.string().trim().url().optional(),
    sourceType: z.string().trim().min(1).optional().default("manual"),
    contextSentence: z.string().trim().optional(),
    timestampSec: z.number().nonnegative().optional(),
    tags: z.array(z.string().trim().min(1)).optional(),
  })
  .refine((data) => Boolean(data.text || data.url), {
    message: "Provide either text or a valid url to capture.",
  });

/**
 * Zod validation schemas for Fluency Studio MCP server tools.
 */
export const mcpToolSchemas = {
  save_vocabulary_item: z.object({
    term: z.string().trim().min(1),
    contextSentence: z.string().trim().optional(),
    meaningAr: z.string().trim().optional(),
    sourceType: z.string().trim().min(1).optional().default("mcp"),
    sourceUrl: z.string().trim().url().optional(),
    tags: z.array(z.string().trim().min(1)).optional(),
  }),

  log_grammar_mistake: z.object({
    userSentence: z.string().trim().min(1),
    correctedSentence: z.string().trim().min(1),
    explanationAr: z.string().trim().optional(),
    errorType: z
      .enum(["grammar", "vocab", "phrasing", "pronunciation"])
      .optional(),
  }),

  search_study_notes: z.object({
    query: z.string().trim().min(1),
    limit: z.number().int().positive().max(50).optional(),
    cefrLevel: cefrLevelSchema.optional(),
  }),

  get_weaknesses: z.object({
    limit: z.number().int().positive().max(50).optional(),
    category: z
      .enum(["grammar", "vocab", "pronunciation", "fluency"])
      .optional(),
  }),
} as const;

export const wordLookupRequestSchema = z.object({
  word: z.string().trim().min(1),
  sentence: z.string().trim().min(1),
  sourceType: z.string().trim().min(1).optional(),
  sourceUrl: z.string().trim().url().optional(),
  /** Ask the AI about this sentence even when the word is already saved. */
  explainInContext: z.boolean().optional(),
});

export const highlightActionRequestSchema = z.object({
  selection: z.string().trim().min(1),
  sentence: z.string().trim().min(1),
  action: z.enum(["ask_ai", "more_examples", "practice_now"]),
  question: z.string().trim().optional(),
});

export const fsrsReviewRequestSchema = z.object({
  cardId: z.string().trim().min(1),
  rating: z.enum(["again", "hard", "good", "easy"]),
  durationMs: reviewDurationMs,
  /**
   * When the learner rated the card. The player sends the same time again if it has to
   * queue the review offline, so a review the server saved but never confirmed is
   * recognised on sync instead of being applied twice.
   */
  reviewedAt: z.string().datetime().optional(),
});

export const fsrsSyncRequestSchema = z.object({
  reviews: z
    .array(
      z.object({
        id: z.string().trim().min(1).optional(),
        cardId: z.string().trim().min(1),
        rating: z.enum(["again", "hard", "good", "easy"]),
        reviewedAt: z.string().datetime(),
        durationMs: reviewDurationMs,
      }),
    )
    .max(500),
});
