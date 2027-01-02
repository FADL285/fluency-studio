import "server-only";
import { desc, eq, isNull, or } from "drizzle-orm";
import { classifyCapturedContent } from "@/lib/ai/client";
import { saveWord } from "@/lib/capture/save-words";
import {
  getDb,
  rowToFsrsCardDto,
  rowToGrammarDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { createStarterGrammarNotes } from "@/lib/demo/seed-data";
import type { IncomingVocabPayload } from "@/lib/fsrs/dedup";
import type {
  CaptureResponse,
  CefrLevel,
  FsrsCardDto,
  GrammarNoteDto,
  VocabItemDto,
} from "@/lib/types/domain";

/** Details the caller already knows. They win over what the AI says. */
export type KnownWordDetails = Partial<
  Pick<
    IncomingVocabPayload,
    | "type"
    | "register"
    | "region"
    | "ipa"
    | "primaryMeaningAr"
    | "allMeanings"
    | "nuanceAr"
    | "mnemonicAr"
    | "examples"
    | "cefrLevel"
  >
>;

/**
 * Finds the meaning of captured text, with the AI or the built-in dictionary, and saves it
 * with a review card. A new word is saved under its dictionary form.
 */
export async function captureAndSchedule(params: {
  userId: string;
  text?: string;
  url?: string;
  contextSentence?: string;
  sourceType?: string;
  timestampSec?: number;
  tags?: string[];
  known?: KnownWordDetails;
  /** Set to link the word to this lesson in the same transaction. */
  lessonId?: string;
}): Promise<CaptureResponse> {
  const sourceType = params.sourceType?.trim() || "manual";
  const enriched = await classifyCapturedContent({
    userId: params.userId,
    text: params.text,
    url: params.url,
    contextSentence: params.contextSentence,
    sourceType,
  });
  const known = Object.fromEntries(
    Object.entries(params.known ?? {}).filter(
      ([, value]) => value !== undefined && !(typeof value === "string" && value.trim() === ""),
    ),
  );

  return saveWord(
    {
      ...enriched,
      ...known,
      typedTerm: params.text,
      sourceType,
      sourceUrl: params.url ?? enriched.sourceUrl ?? null,
      contextSentence: params.contextSentence ?? enriched.contextSentence,
      timestampSec: params.timestampSec,
      tags: [...(enriched.tags ?? []), ...(params.tags ?? [])],
    },
    { userId: params.userId, lessonId: params.lessonId },
  );
}

/**
 * Loads all vocabulary items and grammar notes for a user (for search, export, and MCP tools).
 */
export async function loadUserVaultSnapshot(userId: string): Promise<{
  vocab: VocabItemDto[];
  grammar: GrammarNoteDto[];
  cards: FsrsCardDto[];
}> {
  const db = getDb();
  const [vocabRows, grammarRows, cardRows] = await Promise.all([
    db
      .select()
      .from(schema.vocabItems)
      .where(eq(schema.vocabItems.userId, userId))
      .orderBy(desc(schema.vocabItems.updatedAt)),
    db
      .select()
      .from(schema.grammarNotes)
      .where(
        or(
          eq(schema.grammarNotes.userId, userId),
          isNull(schema.grammarNotes.userId),
        ),
      )
      .orderBy(desc(schema.grammarNotes.createdAt)),
    db
      .select()
      .from(schema.fsrsCards)
      .where(eq(schema.fsrsCards.userId, userId)),
  ]);

  return {
    vocab: vocabRows.map(rowToVocabDto),
    grammar:
      grammarRows.length > 0
        ? grammarRows.map(rowToGrammarDto)
        : createStarterGrammarNotes(),
    cards: cardRows.map(rowToFsrsCardDto),
  };
}

/** How a context that quotes a mistake starts. It is a note, not an example sentence. */
export const MISTAKE_NOTE = 'Mistake: "';

/** The vault item that makes a corrected mistake come back in review. */
export function correctionCard(mistake: {
  userSentence: string;
  correctedSentence: string;
  explanationAr: string;
  errorType: string;
}): IncomingVocabPayload {
  const { userSentence, correctedSentence, explanationAr, errorType } = mistake;
  return {
    term: correctedSentence,
    type: "correction",
    register: "work_safe",
    region: "Both",
    primaryMeaningAr: explanationAr,
    nuanceAr: `النسخة اللي اتقالت قبل التصحيح: "${userSentence}"`,
    examples: [{ sentenceEn: correctedSentence, meaningAr: explanationAr, contextTag: "everyday" }],
    cefrLevel: "B2",
    tags: ["correction", errorType, "mcp"],
    sourceType: "speaking",
    contextSentence: `${MISTAKE_NOTE}${userSentence}" → Better: "${correctedSentence}"`,
  };
}

/**
 * Logs a grammar or speaking mistake and creates/updates a correction FSRS item.
 */
export async function logGrammarMistakeWithFsrs(params: {
  userId: string;
  userSentence: string;
  correctedSentence: string;
  explanationAr?: string;
  errorType?: "grammar" | "vocab" | "phrasing" | "pronunciation";
}): Promise<{
  correctionId: string;
  capture: CaptureResponse;
}> {
  const now = new Date();
  const errorType = params.errorType ?? "grammar";
  const explanationAr =
    params.explanationAr?.trim() ||
    `الأصح نقول "${params.correctedSentence}" بدل "${params.userSentence}" عشان الجملة تطلع طبيعية ومظبوطة.`;

  const correctionId = crypto.randomUUID();

  const db = getDb();
  await db.insert(schema.speakingCorrections).values({
    id: correctionId,
    sessionId: null,
    userId: params.userId,
    userSentence: params.userSentence,
    correctedSentence: params.correctedSentence,
    errorType,
    explanationAr,
    severity: "medium",
    createdAt: now,
  });

  const capture = await saveWord(
    correctionCard({
      userSentence: params.userSentence,
      correctedSentence: params.correctedSentence,
      explanationAr,
      errorType,
    }),
    { userId: params.userId, now },
  );

  return { correctionId, capture };
}

/**
 * Searches vocabulary and grammar study notes for MCP and in-app search.
 */
export async function searchStudyNotesForUser(params: {
  userId: string;
  query: string;
  limit?: number;
  cefrLevel?: CefrLevel;
}) {
  const limit = params.limit ?? 10;
  const q = params.query.trim().toLowerCase();
  const snapshot = await loadUserVaultSnapshot(params.userId);

  const vocabMatches = snapshot.vocab
    .filter((item) => {
      if (params.cefrLevel && item.cefrLevel !== params.cefrLevel) return false;
      const haystack = [
        item.term,
        item.normalizedLemma,
        item.primaryMeaningAr,
        item.nuanceAr ?? "",
        ...item.tags,
        ...item.examples.map((e) => `${e.sentenceEn} ${e.meaningAr}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    })
    .slice(0, limit);

  const grammarMatches = snapshot.grammar
    .filter((note) => {
      if (params.cefrLevel && note.cefrLevel !== params.cefrLevel) return false;
      const haystack = [
        note.title,
        note.explanationAr,
        note.commonMistakesAr,
        ...note.examples.map((e) => `${e.sentenceEn} ${e.meaningAr}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    })
    .slice(0, limit);

  return { vocabMatches, grammarMatches };
}
