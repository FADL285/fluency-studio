import "server-only";
import { withoutPlaceholders } from "@/lib/ai/placeholder";
import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import type {
  CefrLevel,
  FsrsCardDto,
  GrammarNoteDto,
  VocabItemDto,
} from "@/lib/types/domain";
import { getDemoDatabase } from "./demo";
import { createNeonRetryFetch } from "./neon-retry";
import * as schema from "./schema";

export type AppDatabase = NeonHttpDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __fluencyStudioDb?: AppDatabase;
  __fluencyStudioDbUrl?: string;
};

/**
 * Local Demo Mode: no DATABASE_URL. The app then runs on an in-process demo database
 * (lib/db/demo.ts) with seeded data, nobody signs in, and AI features never call Gemini.
 */
export function isDemoMode(): boolean {
  return !process.env.DATABASE_URL?.trim();
}

/**
 * Lazily constructs and caches the database client without throwing at module import time:
 * Neon over HTTP when DATABASE_URL is set, otherwise the in-process demo database.
 */
export function getDb(): AppDatabase {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    // Same Postgres dialect and schema; the demo driver adds a sequential batch(), the only
    // neon-http extra the app uses.
    return getDemoDatabase() as unknown as AppDatabase;
  }

  if (globalForDb.__fluencyStudioDb && globalForDb.__fluencyStudioDbUrl === url) {
    return globalForDb.__fluencyStudioDb;
  }

  // Global-only setting: every Neon HTTP query (Drizzle and Better Auth) retries cold starts.
  neonConfig.fetchFunction ??= createNeonRetryFetch();
  const client = neon(url);
  const db = drizzle({ client, schema });
  globalForDb.__fluencyStudioDb = db;
  globalForDb.__fluencyStudioDbUrl = url;
  return db;
}

export function rowToVocabDto(
  row: typeof schema.vocabItems.$inferSelect,
): VocabItemDto {
  return withoutPlaceholders({
    id: row.id,
    userId: row.userId,
    term: row.term,
    normalizedLemma: row.normalizedLemma,
    type: row.type,
    register: row.register,
    region: row.region,
    ipa: row.ipa,
    primaryMeaningAr: row.primaryMeaningAr,
    allMeanings: row.allMeanings ?? [],
    nuanceAr: row.nuanceAr,
    mnemonicAr: row.mnemonicAr,
    examples: row.examples ?? [],
    cefrLevel: row.cefrLevel,
    tags: row.tags ?? [],
    sourceType: row.sourceType,
    sourceUrl: row.sourceUrl,
    sourceContexts: row.sourceContexts ?? [],
    lookupStruggleCount: row.lookupStruggleCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export function rowToGrammarDto(
  row: typeof schema.grammarNotes.$inferSelect,
): GrammarNoteDto {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    cefrLevel: row.cefrLevel,
    explanationAr: row.explanationAr,
    commonMistakesAr: row.commonMistakesAr,
    examples: row.examples ?? [],
    youtubeVideoId: row.youtubeVideoId,
    miniQuiz: row.miniQuiz ?? [],
    sourceType: row.sourceType,
    createdAt: row.createdAt.toISOString(),
  };
}

export function rowToFsrsCardDto(
  row: typeof schema.fsrsCards.$inferSelect,
): FsrsCardDto {
  return {
    id: row.id,
    userId: row.userId,
    itemType: row.itemType,
    itemId: row.itemId,
    state: row.state,
    due: row.due.toISOString(),
    stability: row.stability,
    difficulty: row.difficulty,
    elapsedDays: row.elapsedDays,
    scheduledDays: row.scheduledDays,
    reps: row.reps,
    lapses: row.lapses,
    lastReview: row.lastReview ? row.lastReview.toISOString() : null,
  };
}

const CEFR_RANK: Record<CefrLevel, number> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};

const RANK_TO_CEFR: Record<number, CefrLevel> = {
  1: "A1",
  2: "A2",
  3: "B1",
  4: "B2",
  5: "C1",
  6: "C2",
};

export function computeOverallCefr(
  cefrBySkill: Record<string, CefrLevel>,
): CefrLevel {
  const values = Object.values(cefrBySkill);
  if (values.length === 0) return "B2";
  const avg =
    values.reduce((sum, lvl) => sum + (CEFR_RANK[lvl] ?? 4), 0) / values.length;
  const rounded = Math.min(6, Math.max(1, Math.round(avg)));
  return RANK_TO_CEFR[rounded] ?? "B2";
}

export { schema };
