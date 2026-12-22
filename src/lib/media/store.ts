import "server-only";
import { asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import {
  buildAiCacheKey,
  createRuntimeAiCacheStore,
  executeWithCacheAndFallback,
  readMemoryAiCache,
} from "@/lib/ai/cache";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  isGeminiConfigured,
  PRIMARY_GEMINI_MODEL,
} from "@/lib/ai/client";
import { generateForTask } from "@/lib/ai/generate";
import { buildEgyptianArabicSystemPrompt } from "@/lib/ai/prompts";
import { safeFetchText } from "@/lib/security/safe-fetch";
import {
  CURATED_PODCAST_FEEDS,
  CURATED_YOUTUBE_CHANNELS,
  SEEDED_MEDIA_ITEMS,
} from "@/lib/media/catalog";
import { detectConnectedSpeech } from "@/lib/media/dictation";
import {
  buildSegmentsFromText,
  extractArticleFromHtml,
  parseRssXmlFeed,
  parseYouTubeCaptionsXml,
  parseYouTubeUrl,
  stripHtmlToText,
} from "@/lib/media/parsers";
import type {
  MediaItemDto,
  MediaQuizQuestionDto,
  MediaTranscriptSegmentDto,
  PodcastFeedSource,
  YouTubeChannelSource,
} from "@/lib/media/types";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import type { AccentPreference, CefrLevel } from "@/lib/types/domain";

interface MediaDemoStoreState {
  items: MediaItemDto[];
  podcastFeeds: PodcastFeedSource[];
  youtubeChannels: YouTubeChannelSource[];
  subscribedFeedIds: string[];
}

interface StoredMediaMetadata {
  audioUrl?: string | null;
  accent?: AccentPreference | "Global";
  creatorName?: string;
  comprehensionCheck?: MediaQuizQuestionDto[];
}

const globalForMediaStore = globalThis as typeof globalThis & {
  __fluencyStudioMediaStore?: MediaDemoStoreState;
};

function cloneSeededMediaItems(): MediaItemDto[] {
  return SEEDED_MEDIA_ITEMS.map((item) => ({
    ...item,
    tags: [...item.tags],
    segments: item.segments.map((seg) => ({
      ...seg,
      vocabHighlights: seg.vocabHighlights ? [...seg.vocabHighlights] : [],
    })),
    comprehensionCheck: item.comprehensionCheck?.map((q) => ({
      ...q,
      options: [...q.options],
    })),
  }));
}

/**
 * Returns the persistent globalThis Media Demo Store so imports & subscriptions persist across requests.
 */
function getMediaDemoStore(): MediaDemoStoreState {
  if (!globalForMediaStore.__fluencyStudioMediaStore) {
    globalForMediaStore.__fluencyStudioMediaStore = {
      items: cloneSeededMediaItems(),
      podcastFeeds: [...CURATED_PODCAST_FEEDS],
      youtubeChannels: [...CURATED_YOUTUBE_CHANNELS],
      subscribedFeedIds: ["feed-bbc-6-minute", "feed-syntax-fm"],
    };
  }
  return globalForMediaStore.__fluencyStudioMediaStore;
}

function rowToSegmentDto(
  row: typeof schema.transcriptSegments.$inferSelect,
): MediaTranscriptSegmentDto {
  return {
    id: row.id,
    segmentIndex: row.segmentIndex,
    startSec: row.startSec,
    endSec: row.endSec,
    textEn: row.textEn,
    translationAr: row.translationAr,
    vocabHighlights: row.vocabHighlights ?? [],
  };
}

function rowToMediaItemDto(
  row: typeof schema.mediaItems.$inferSelect,
  segments: MediaTranscriptSegmentDto[],
  meta?: StoredMediaMetadata | null,
): MediaItemDto {
  const sourceType =
    row.sourceType === "podcast" || row.sourceType === "article"
      ? row.sourceType
      : "youtube";

  return {
    id: row.id,
    title: row.title,
    sourceType,
    sourceUrl: row.sourceUrl,
    youtubeVideoId: row.youtubeVideoId,
    audioUrl: meta?.audioUrl ?? null,
    durationSec: row.durationSec,
    cefrLevel: row.cefrLevel ?? "B2",
    accent: meta?.accent ?? "US",
    creatorName: meta?.creatorName,
    tags: row.tags ?? [],
    thumbnailUrl: row.thumbnailUrl,
    segments,
    comprehensionCheck: meta?.comprehensionCheck,
    createdAt: row.createdAt.toISOString(),
  };
}

function filterMediaItems(
  items: MediaItemDto[],
  filters: { type?: string; q?: string },
): MediaItemDto[] {
  const typeFilter = filters.type?.trim().toLowerCase() ?? "";
  const query = filters.q?.trim().toLowerCase() ?? "";

  return items.filter((item) => {
    if (typeFilter && typeFilter !== "all" && item.sourceType !== typeFilter) {
      return false;
    }
    if (query) {
      const text = [
        item.title,
        item.creatorName ?? "",
        ...item.tags,
        ...item.segments.map((s) => s.textEn),
      ]
        .join(" ")
        .toLowerCase();
      if (!text.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

async function getStoredMeta(mediaId: string): Promise<StoredMediaMetadata | null> {
  const store = createRuntimeAiCacheStore("media_meta");
  const key = buildAiCacheKey("media_meta", mediaId);
  const raw = await store.get(key);
  return raw && typeof raw === "object" ? (raw as StoredMediaMetadata) : null;
}

/** Stored metadata for many media items in one query, keyed by media id. */
async function getStoredMetaMany(
  mediaIds: string[],
): Promise<Map<string, StoredMediaMetadata>> {
  const result = new Map<string, StoredMediaMetadata>();
  if (mediaIds.length === 0) return result;
  const idByKey = new Map(mediaIds.map((id) => [buildAiCacheKey("media_meta", id), id]));
  try {
    const rows = await getDb()
      .select({
        cacheKey: schema.aiCache.cacheKey,
        response: schema.aiCache.response,
        expiresAt: schema.aiCache.expiresAt,
      })
      .from(schema.aiCache)
      .where(inArray(schema.aiCache.cacheKey, [...idByKey.keys()]));
    const now = Date.now();
    for (const row of rows) {
      const id = idByKey.get(row.cacheKey);
      if (!id || (row.expiresAt && row.expiresAt.getTime() < now)) continue;
      if (row.response && typeof row.response === "object") {
        result.set(id, row.response as StoredMediaMetadata);
      }
    }
  } catch {
    // Same fallback as the single-item read: what this process saved, if anything.
    for (const [key, id] of idByKey) {
      const cached = readMemoryAiCache(key);
      if (cached && typeof cached === "object") result.set(id, cached as StoredMediaMetadata);
    }
  }
  return result;
}

async function setStoredMeta(
  mediaId: string,
  meta: StoredMediaMetadata,
): Promise<void> {
  const store = createRuntimeAiCacheStore("media_meta");
  const key = buildAiCacheKey("media_meta", mediaId);
  await store.set(key, meta, { task: "media_meta", model: "system" });
}

/**
 * Lists media items along with curated podcast RSS feeds and YouTube channels.
 */
export async function listMediaLibrary(params: {
  userId: string;
  type?: string;
  q?: string;
}): Promise<{
  items: MediaItemDto[];
  podcastFeeds: PodcastFeedSource[];
  youtubeChannels: YouTubeChannelSource[];
  subscribedFeedIds: string[];
}> {
  const demo = getMediaDemoStore();

  if (!isDatabaseConfigured()) {
    return {
      items: filterMediaItems(demo.items, params),
      podcastFeeds: demo.podcastFeeds,
      youtubeChannels: demo.youtubeChannels,
      subscribedFeedIds: demo.subscribedFeedIds,
    };
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.mediaItems)
    .where(
      or(
        eq(schema.mediaItems.userId, params.userId),
        isNull(schema.mediaItems.userId),
      ),
    )
    .orderBy(desc(schema.mediaItems.createdAt));

  if (rows.length === 0) {
    return {
      items: filterMediaItems(cloneSeededMediaItems(), params),
      podcastFeeds: CURATED_PODCAST_FEEDS,
      youtubeChannels: CURATED_YOUTUBE_CHANNELS,
      subscribedFeedIds: demo.subscribedFeedIds,
    };
  }

  // One query for every item's segments and one for every item's stored metadata,
  // instead of two queries per item.
  const mediaIds = rows.map((row) => row.id);
  const [segRows, metaById] = await Promise.all([
    db
      .select()
      .from(schema.transcriptSegments)
      .where(inArray(schema.transcriptSegments.mediaItemId, mediaIds))
      .orderBy(
        asc(schema.transcriptSegments.mediaItemId),
        asc(schema.transcriptSegments.segmentIndex),
      ),
    getStoredMetaMany(mediaIds),
  ]);

  const segmentsByMediaId = new Map<string, MediaTranscriptSegmentDto[]>();
  for (const seg of segRows) {
    const list = segmentsByMediaId.get(seg.mediaItemId) ?? [];
    list.push(rowToSegmentDto(seg));
    segmentsByMediaId.set(seg.mediaItemId, list);
  }

  const dbItems = rows.map((row) => {
    const seedMatch = SEEDED_MEDIA_ITEMS.find((item) => item.id === row.id);
    return rowToMediaItemDto(
      row,
      segmentsByMediaId.get(row.id) ?? [],
      metaById.get(row.id) ??
        (seedMatch
          ? {
              audioUrl: seedMatch.audioUrl,
              accent: seedMatch.accent,
              creatorName: seedMatch.creatorName,
              comprehensionCheck: seedMatch.comprehensionCheck,
            }
          : null),
    );
  });

  // Include seeded items that haven't been persisted into DB yet so curated lessons are always playable.
  const dbIds = new Set(dbItems.map((item) => item.id));
  const merged = [
    ...dbItems,
    ...cloneSeededMediaItems().filter((seed) => !dbIds.has(seed.id)),
  ];

  return {
    items: filterMediaItems(merged, params),
    podcastFeeds: CURATED_PODCAST_FEEDS,
    youtubeChannels: CURATED_YOUTUBE_CHANNELS,
    subscribedFeedIds: demo.subscribedFeedIds,
  };
}

/**
 * Fetches a single media item by ID from Drizzle Postgres or Demo Store.
 */
export async function getMediaItemById(params: {
  userId: string;
  id: string;
}): Promise<MediaItemDto | null> {
  if (!isDatabaseConfigured()) {
    const demo = getMediaDemoStore();
    return demo.items.find((item) => item.id === params.id) ?? null;
  }

  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.mediaItems)
    .where(eq(schema.mediaItems.id, params.id))
    .limit(1);

  if (!row) {
    const seeded = cloneSeededMediaItems().find((item) => item.id === params.id);
    return seeded ?? null;
  }

  if (row.userId && row.userId !== params.userId) {
    return null;
  }

  const segRows = await db
    .select()
    .from(schema.transcriptSegments)
    .where(eq(schema.transcriptSegments.mediaItemId, row.id))
    .orderBy(asc(schema.transcriptSegments.segmentIndex));

  const seedMatch = SEEDED_MEDIA_ITEMS.find((item) => item.id === row.id);
  const meta = await getStoredMeta(row.id);

  return rowToMediaItemDto(
    row,
    segRows.map(rowToSegmentDto),
    meta ??
      (seedMatch
        ? {
            audioUrl: seedMatch.audioUrl,
            accent: seedMatch.accent,
            creatorName: seedMatch.creatorName,
            comprehensionCheck: seedMatch.comprehensionCheck,
          }
        : null),
  );
}

/**
 * Persists a newly imported MediaItemDto to Demo Store or Neon Postgres.
 */
async function saveMediaItem(params: {
  userId: string;
  item: MediaItemDto;
}): Promise<MediaItemDto> {
  const normalizedSegments = params.item.segments.map((seg, idx) => ({
    ...seg,
    id: `${params.item.id}-seg-${idx + 1}`,
    segmentIndex: seg.segmentIndex ?? idx,
  }));
  const normalizedItem: MediaItemDto = {
    ...params.item,
    segments: normalizedSegments,
  };

  if (!isDatabaseConfigured()) {
    const demo = getMediaDemoStore();
    demo.items.unshift(normalizedItem);
    return normalizedItem;
  }

  const db = getDb();
  const now = new Date();
  const insertMedia = db.insert(schema.mediaItems).values({
    id: normalizedItem.id,
    userId: params.userId,
    title: normalizedItem.title,
    sourceType: normalizedItem.sourceType,
    sourceUrl: normalizedItem.sourceUrl,
    youtubeVideoId: normalizedItem.youtubeVideoId ?? null,
    durationSec: normalizedItem.durationSec ?? null,
    cefrLevel: normalizedItem.cefrLevel,
    tags: normalizedItem.tags,
    thumbnailUrl: normalizedItem.thumbnailUrl ?? null,
    createdAt: now,
    updatedAt: now,
  });

  if (normalizedSegments.length > 0) {
    await db.batch([
      insertMedia,
      db.insert(schema.transcriptSegments).values(
        normalizedSegments.map((seg) => ({
          id: seg.id,
          mediaItemId: normalizedItem.id,
          segmentIndex: seg.segmentIndex,
          startSec: seg.startSec,
          endSec: seg.endSec,
          textEn: seg.textEn,
          translationAr: seg.translationAr ?? null,
          vocabHighlights: seg.vocabHighlights ?? [],
          createdAt: now,
        })),
      ),
    ]);
  } else {
    await insertMedia;
  }

  await setStoredMeta(normalizedItem.id, {
    audioUrl: normalizedItem.audioUrl ?? null,
    accent: normalizedItem.accent,
    creatorName: normalizedItem.creatorName,
    comprehensionCheck: normalizedItem.comprehensionCheck,
  });

  return normalizedItem;
}

const DEFAULT_FETCH_HEADERS = {
  "User-Agent": "FluencyStudio/1.0 (+https://fluencystudio.app)",
};

function annotateSegmentHighlights(
  segments: MediaTranscriptSegmentDto[],
): MediaTranscriptSegmentDto[] {
  return segments.map((seg, idx) => {
    const detected = detectConnectedSpeech(seg.textEn).map((d) => d.pattern);
    const existing = seg.vocabHighlights ?? [];
    const merged = Array.from(new Set([...existing, ...detected]));
    return {
      ...seg,
      id: seg.id || `seg-${idx + 1}-${crypto.randomUUID().slice(0, 6)}`,
      segmentIndex: idx,
      vocabHighlights: merged,
    };
  });
}

function buildStarterListeningSegments(params: {
  title: string;
  sourceLabel: string;
}): MediaTranscriptSegmentDto[] {
  const starterLines = [
    `Welcome to today's listening drill on "${params.title}" from ${params.sourceLabel}.`,
    "First, listen without looking at any text and focus on the stressed verbs and nouns you can catch.",
    "Notice how native speakers are gonna connect small function words like 'of', 'for', and 'to' at natural speed.",
    "When you're ready, switch to Step 3 to figure out which reductions sounded blended together.",
    "Finally, loop any tricky line in Shadowing Studio so your rhythm matches the speaker naturally.",
  ];
  return annotateSegmentHighlights(
    buildSegmentsFromText(starterLines.join("\n"), 75),
  );
}

function parseJsonFromGemini<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  return JSON.parse(cleaned) as T;
}

async function enrichSegmentsWithGemini(params: {
  title: string;
  segments: MediaTranscriptSegmentDto[];
}): Promise<MediaTranscriptSegmentDto[]> {
  if (!isGeminiConfigured() || params.segments.length === 0) {
    return params.segments;
  }
  const ai = getGeminiClient();
  if (!ai) return params.segments;

  const sample = params.segments.slice(0, 10);
  const cacheKey = buildAiCacheKey("media_translate_segments", params.title, {
    texts: sample.map((s) => s.textEn),
  });
  const cacheStore = createRuntimeAiCacheStore("media_translate_segments");

  try {
    const result = await executeWithCacheAndFallback<
      Array<{ segmentIndex: number; translationAr: string }>
    >({
      cacheKey,
      cacheStore,
      task: "media_translate_segments",
      primaryModel: PRIMARY_GEMINI_MODEL,
      fallbackModel: FALLBACK_GEMINI_MODEL,
      runModel: async (model) => {
        const prompt = [
          `Translate each English transcript line from "${params.title}" into natural, conversational Egyptian Arabic (العامية المصرية).`,
          "Return ONLY a JSON array of objects: [{ \"segmentIndex\": number, \"translationAr\": string }].",
          JSON.stringify(
            sample.map((s) => ({
              segmentIndex: s.segmentIndex,
              textEn: s.textEn,
            })),
          ),
        ].join("\n");

        const response = await generateForTask(ai, "media_translate_segments", {
          model,
          contents: prompt,
          config: {
            systemInstruction: buildEgyptianArabicSystemPrompt("general"),
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        });
        return parseJsonFromGemini<
          Array<{ segmentIndex: number; translationAr: string }>
        >(response.text ?? "[]");
      },
    });

    const translationMap = new Map<number, string>();
    for (const row of result.data) {
      if (typeof row?.segmentIndex === "number" && row.translationAr) {
        translationMap.set(row.segmentIndex, row.translationAr);
      }
    }

    return params.segments.map((seg) => ({
      ...seg,
      translationAr:
        seg.translationAr ?? translationMap.get(seg.segmentIndex) ?? null,
    }));
  } catch {
    return params.segments;
  }
}

function buildDeterministicQuizQuestions(
  mediaItem: MediaItemDto,
): MediaQuizQuestionDto[] {
  const segments = mediaItem.segments;
  const fullText = segments.map((s) => s.textEn).join(" ");
  const connected = detectConnectedSpeech(fullText);
  const firstSegment = segments[0]?.textEn ?? mediaItem.title;
  const secondSegment = segments[1]?.textEn ?? firstSegment;
  const highlights = Array.from(
    new Set(segments.flatMap((s) => s.vocabHighlights ?? [])),
  );

  const keyword =
    highlights[0] ??
    firstSegment
      .split(/\s+/)
      .find((w) => w.replace(/[^A-Za-z]/g, "").length >= 6)
      ?.replace(/[^A-Za-z'-]/g, "") ??
    "fluency";

  const escapedKey = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const gapSource =
    segments.find((s) => new RegExp(`\\b${escapedKey}\\b`, "i").test(s.textEn))
      ?.textEn ?? secondSegment;
  const gapPrompt = gapSource.replace(new RegExp(escapedKey, "i"), "_____");

  const q1: MediaQuizQuestionDto = {
    id: `${mediaItem.id}-quiz-1`,
    type: "comprehension",
    question: `What is the main topic covered in "${mediaItem.title}"?`,
    options: [
      firstSegment.slice(0, 88) + (firstSegment.length > 88 ? "…" : ""),
      "A beginner phonics drill for silent consonants only",
      "An unrelated historical timeline from the 18th century",
      "A music theory lecture on orchestral instruments",
    ],
    correctIndex: 0,
    explanationAr: `الاختيار الأول بيلخّص الفكرة الأساسية اللي بدأت بيها الحلقة/المقطع في "${mediaItem.title}".`,
  };

  const q2: MediaQuizQuestionDto = {
    id: `${mediaItem.id}-quiz-2`,
    type: "gap_fill",
    question:
      gapPrompt !== gapSource
        ? `Fill in the natural expression from the transcript: "${gapPrompt}"`
        : `Which phrase best fits the context of "${mediaItem.title}"?`,
    options: [keyword, "postpone indefinitely", "ignore completely", "cut off"],
    correctIndex: 0,
    explanationAr: `الكلمة أو التعبير الصح في السياق هنا هو "${keyword}" زي ما اتقال في النص الأصلي.`,
  };

  const q3: MediaQuizQuestionDto =
    connected.length > 0
      ? {
          id: `${mediaItem.id}-quiz-3`,
          type: "vocab",
          question: `Which connected-speech reduction appears in this clip for "${connected[0].pattern}"?`,
          options: [
            connected[0].spokenForm,
            "Textbook slow pause between every syllable",
            "Silent 'b' deletion",
            "Formal academic inversion",
          ],
          correctIndex: 0,
          explanationAr: connected[0].explanationAr,
        }
      : {
          id: `${mediaItem.id}-quiz-3`,
          type: "vocab",
          question: `What CEFR level and accent tag best describe "${mediaItem.title}"?`,
          options: [
            `${mediaItem.cefrLevel} · ${mediaItem.accent ?? "US"} English`,
            "A1 · Beginner phonics only",
            "Pre-A1 · Alphabet song",
            "Latin academic prose",
          ],
          correctIndex: 0,
          explanationAr: `المحتوى ده مصنّف على مستوى ${mediaItem.cefrLevel} بلهجة ${mediaItem.accent ?? "US"} عشان يناسب تدريبك.`,
        };

  return [q1, q2, q3];
}

/**
 * Generates or retrieves a cached 3-question Auto-Quiz (comprehension, gap-fill, vocab)
 * via `executeWithCacheAndFallback` backed by `ai_cache`.
 */
export async function generateOrGetMediaQuiz(params: {
  mediaItem: MediaItemDto;
}): Promise<{
  questions: MediaQuizQuestionDto[];
  cached: boolean;
  model: string;
}> {
  const { mediaItem } = params;
  const transcriptSummary = mediaItem.segments
    .map((s) => s.textEn)
    .join(" ")
    .slice(0, 2500);

  const cacheKey = buildAiCacheKey("media_auto_quiz", mediaItem.id, {
    title: mediaItem.title,
    segmentCount: mediaItem.segments.length,
    transcriptHashSeed: transcriptSummary.slice(0, 120),
  });
  const cacheStore = createRuntimeAiCacheStore("media_auto_quiz");

  const result = await executeWithCacheAndFallback<MediaQuizQuestionDto[]>({
    cacheKey,
    cacheStore,
    task: "media_auto_quiz",
    primaryModel: PRIMARY_GEMINI_MODEL,
    fallbackModel: FALLBACK_GEMINI_MODEL,
    runModel: async (model) => {
      if (!isGeminiConfigured()) {
        if (
          mediaItem.comprehensionCheck &&
          mediaItem.comprehensionCheck.length >= 3
        ) {
          return mediaItem.comprehensionCheck;
        }
        return buildDeterministicQuizQuestions(mediaItem);
      }

      const ai = getGeminiClient();
      if (!ai) {
        return buildDeterministicQuizQuestions(mediaItem);
      }

      const prompt = [
        `Create 3 high-value English listening/reading quiz questions for "${mediaItem.title}" (${mediaItem.cefrLevel}).`,
        "Include exactly 1 'comprehension', 1 'gap_fill', and 1 'vocab' question.",
        "Write ALL 'explanationAr' values in natural conversational Egyptian Arabic (العامية المصرية).",
        `Transcript:\n${transcriptSummary}`,
        "Return ONLY valid JSON matching:",
        JSON.stringify([
          {
            id: "q1",
            type: "comprehension",
            question: "Question text",
            options: ["A", "B", "C", "D"],
            correctIndex: 0,
            explanationAr: "شرح بالعامية المصرية",
          },
        ]),
      ].join("\n\n");

      try {
        const response = await generateForTask(ai, "media_auto_quiz", {
          model,
          contents: prompt,
          config: {
            systemInstruction: buildEgyptianArabicSystemPrompt("general"),
            responseMimeType: "application/json",
            temperature: 0.3,
          },
        });
        const parsed = parseJsonFromGemini<MediaQuizQuestionDto[]>(
          response.text ?? "[]",
        );
        if (Array.isArray(parsed) && parsed.length >= 2) {
          return parsed.slice(0, 5).map((q, idx) => ({
            id: q.id || `${mediaItem.id}-ai-q-${idx + 1}`,
            type:
              q.type === "gap_fill" || q.type === "vocab"
                ? q.type
                : "comprehension",
            question: q.question,
            options: Array.isArray(q.options) ? q.options.slice(0, 4) : [],
            correctIndex: typeof q.correctIndex === "number" ? q.correctIndex : 0,
            explanationAr:
              q.explanationAr || "الإجابة الصح بناءً على السياق في النص.",
          }));
        }
      } catch (err) {
        // Re-throw 429 rate limits so executeWithCacheAndFallback switches to fallbackModel.
        if (
          err &&
          typeof err === "object" &&
          ("status" in err || "message" in err) &&
          /429|RESOURCE_EXHAUSTED|quota|rate/i.test(
            String((err as { message?: unknown }).message ?? ""),
          )
        ) {
          throw err;
        }
      }

      return mediaItem.comprehensionCheck &&
        mediaItem.comprehensionCheck.length > 0
        ? mediaItem.comprehensionCheck
        : buildDeterministicQuizQuestions(mediaItem);
    },
  });

  return {
    questions: result.data,
    cached: result.cached,
    model: result.model,
  };
}

export class MediaImportError extends Error {
  readonly status: number;
  readonly code: "FETCH_FAILED" | "NO_TRANSCRIPT" | "INVALID_URL";
  readonly reasonAr: string;

  constructor(
    message: string,
    status: number,
    code: "FETCH_FAILED" | "NO_TRANSCRIPT" | "INVALID_URL",
    reasonAr: string,
  ) {
    super(message);
    this.name = "MediaImportError";
    this.status = status;
    this.code = code;
    this.reasonAr = reasonAr;
  }
}

export interface ImportMediaInput {
  userId: string;
  url?: string;
  sourceType?: "youtube" | "podcast" | "article";
  title?: string;
  transcriptText?: string;
  feedId?: string;
  channelId?: string;
  accent?: AccentPreference | "Global";
  cefrLevel?: CefrLevel;
}

function inferSourceType(input: ImportMediaInput): "youtube" | "podcast" | "article" {
  if (input.sourceType) return input.sourceType;
  if (input.feedId) return "podcast";
  if (input.channelId) return "youtube";
  if (input.url && parseYouTubeUrl(input.url)) return "youtube";
  if (
    input.url &&
    /(\.rss|\.xml|\/feed\b|feeds\.|podcasts\.)/i.test(input.url)
  ) {
    return "podcast";
  }
  return "article";
}

/**
 * Ingests a YouTube URL, Podcast RSS feed, Web Article URL, or pasted transcript
 * with short network timeouts and clean offline fallbacks, then persists the item.
 */
export async function ingestAndSaveMedia(
  input: ImportMediaInput,
): Promise<MediaItemDto> {
  const nowIso = new Date().toISOString();
  const id = `media-${crypto.randomUUID().slice(0, 10)}`;
  const sourceType = inferSourceType(input);

  // 1. Curated channel shortcut
  const matchedChannel = input.channelId
    ? CURATED_YOUTUBE_CHANNELS.find((c) => c.id === input.channelId)
    : undefined;

  // 2. Curated podcast feed shortcut
  const matchedFeed = input.feedId
    ? CURATED_PODCAST_FEEDS.find((f) => f.id === input.feedId)
    : input.url
      ? CURATED_PODCAST_FEEDS.find(
          (f) => f.rssUrl.toLowerCase() === input.url?.trim().toLowerCase(),
        )
      : undefined;

  if (matchedFeed && !isDatabaseConfigured()) {
    const demo = getMediaDemoStore();
    if (!demo.subscribedFeedIds.includes(matchedFeed.id)) {
      demo.subscribedFeedIds.push(matchedFeed.id);
    }
  }

  if (sourceType === "youtube") {
    const parsedYt = input.url ? parseYouTubeUrl(input.url) : null;
    if (!matchedChannel && input.url?.trim() && !parsedYt) {
      throw new MediaImportError(
        "Invalid YouTube URL.",
        400,
        "INVALID_URL",
        "رابط اليوتيوب مش صحيح — اتأكد منه وجرب تاني.",
      );
    }

    const videoId =
      parsedYt?.videoId ?? matchedChannel?.sampleVideoId ?? "VGzoIww3B5w";
    const resolvedUrl =
      input.url?.trim() || `https://www.youtube.com/watch?v=${videoId}`;

    let resolvedTitle =
      input.title?.trim() ||
      (matchedChannel
        ? `${matchedChannel.name} — Connected Speech Immersion`
        : "Imported YouTube Immersion Clip");
    let creatorName = matchedChannel?.name ?? "YouTube Creator";
    let segments: MediaTranscriptSegmentDto[] = [];
    let usedSampleFallback = false;

    if (input.transcriptText?.trim()) {
      segments = annotateSegmentHighlights(
        buildSegmentsFromText(input.transcriptText),
      );
    } else {
      // Best-effort oEmbed title + timedtext captions fetch with short timeout
      try {
        const oembedRes = await safeFetchText(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${videoId}`,
          )}&format=json`,
          { timeoutMs: 3000, maxBytes: 128_000, headers: DEFAULT_FETCH_HEADERS },
        );
        if (oembedRes.ok && oembedRes.text) {
          const meta = JSON.parse(oembedRes.text) as {
            title?: string;
            author_name?: string;
          };
          if (meta.title && !input.title) resolvedTitle = meta.title;
          if (meta.author_name && !matchedChannel) creatorName = meta.author_name;
        }
      } catch {
        // Offline or blocked — keep deterministic title
      }

      try {
        const capRes = await safeFetchText(
          `https://www.youtube.com/api/timedtext?lang=en&v=${encodeURIComponent(videoId)}`,
          { timeoutMs: 3000, maxBytes: 500_000, headers: DEFAULT_FETCH_HEADERS },
        );
        if (capRes.ok && capRes.text) {
          segments = annotateSegmentHighlights(
            parseYouTubeCaptionsXml(capRes.text),
          );
        }
      } catch {
        // Offline or captions disabled — checked below
      }
    }

    if (segments.length === 0) {
      const seedMatch = SEEDED_MEDIA_ITEMS.find(
        (item) => item.youtubeVideoId === videoId,
      );
      if (seedMatch) {
        segments = seedMatch.segments;
      } else if (matchedChannel) {
        usedSampleFallback = true;
        resolvedTitle = resolvedTitle.startsWith("[Sample]")
          ? resolvedTitle
          : `[Sample] ${resolvedTitle}`;
        segments = buildStarterListeningSegments({
          title: resolvedTitle,
          sourceLabel: creatorName,
        });
      } else {
        throw new MediaImportError(
          "Could not fetch English captions for this YouTube video. Paste the transcript text to import it instead.",
          422,
          "NO_TRANSCRIPT",
          "معرفناش نجيب ترجمة إنجليزية للفيديو ده — الصق النص (transcript) مباشرة عشان نعملك التمرين.",
        );
      }
    }

    segments = await enrichSegmentsWithGemini({
      title: resolvedTitle,
      segments,
    });

    const item: MediaItemDto = {
      id,
      title: resolvedTitle,
      sourceType: "youtube",
      sourceUrl: resolvedUrl,
      youtubeVideoId: videoId,
      audioUrl: null,
      durationSec: segments[segments.length - 1]?.endSec
        ? Math.ceil(segments[segments.length - 1].endSec)
        : 180,
      cefrLevel: input.cefrLevel ?? "B2",
      accent: input.accent ?? (matchedChannel?.accent === "UK" ? "UK" : "US"),
      creatorName,
      tags: usedSampleFallback
        ? ["youtube", "sample-fallback", "listening-ladder"]
        : ["youtube", "imported", "listening-ladder"],
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      segments,
      createdAt: nowIso,
    };
    item.comprehensionCheck = buildDeterministicQuizQuestions(item);

    return saveMediaItem({ userId: input.userId, item });
  }

  if (sourceType === "podcast") {
    const rssUrl = matchedFeed?.rssUrl ?? input.url?.trim() ?? null;
    let resolvedTitle =
      input.title?.trim() ||
      (matchedFeed
        ? `${matchedFeed.title} — Latest Episode`
        : "Imported Podcast Episode");
    let audioUrl: string | null = null;
    let durationSec: number | null = 300;
    let episodeText = input.transcriptText?.trim() || "";
    const creatorName = matchedFeed?.title ?? "Podcast RSS";
    let usedSampleFallback = false;

    if (rssUrl && !episodeText) {
      try {
        const rssRes = await safeFetchText(rssUrl, {
          timeoutMs: 4000,
          maxBytes: 1_500_000,
          headers: DEFAULT_FETCH_HEADERS,
        });
        if (rssRes.ok && rssRes.text) {
          const parsedFeed = parseRssXmlFeed(rssRes.text);
          const firstEp = parsedFeed.items[0];
          if (firstEp) {
            if (!input.title?.trim()) {
              resolvedTitle = `${parsedFeed.title} — ${firstEp.title}`;
            }
            audioUrl = firstEp.audioUrl;
            durationSec = firstEp.durationSec ?? 300;
            episodeText = firstEp.description;
          }
        }
      } catch {
        // Offline / RSS unreachable -> checked below
      }
    }

    if (!episodeText) {
      if (matchedFeed) {
        usedSampleFallback = true;
        resolvedTitle = resolvedTitle.startsWith("[Sample]")
          ? resolvedTitle
          : `[Sample] ${resolvedTitle}`;
      } else {
        throw new MediaImportError(
          "Could not fetch or parse this podcast RSS feed. Check the URL or paste episode transcript text directly.",
          422,
          "FETCH_FAILED",
          "معرفناش نقرأ رابط الـ RSS ده — اتأكد من الرابط أو الصق نص الحلقة مباشرة.",
        );
      }
    }

    let segments = episodeText
      ? annotateSegmentHighlights(buildSegmentsFromText(episodeText, durationSec))
      : buildStarterListeningSegments({
          title: resolvedTitle,
          sourceLabel: creatorName,
        });

    segments = await enrichSegmentsWithGemini({
      title: resolvedTitle,
      segments,
    });

    const accent: AccentPreference | "Global" =
      input.accent ??
      (matchedFeed?.accent === "UK" ? "UK" : "US");

    const item: MediaItemDto = {
      id,
      title: resolvedTitle,
      sourceType: "podcast",
      sourceUrl: rssUrl,
      youtubeVideoId: null,
      audioUrl,
      durationSec,
      cefrLevel: input.cefrLevel ?? "B2",
      accent,
      creatorName,
      tags: usedSampleFallback
        ? ["podcast", "rss", "sample-fallback"]
        : ["podcast", "rss", "imported"],
      thumbnailUrl: null,
      segments,
      createdAt: nowIso,
    };
    item.comprehensionCheck = buildDeterministicQuizQuestions(item);

    return saveMediaItem({ userId: input.userId, item });
  }

  // Article URL or pasted reading passage
  const articleUrl = input.url?.trim() || null;
  let articleTitle = input.title?.trim() || "Imported Reading & Listening Article";
  let articleBody = input.transcriptText?.trim() || "";
  let creatorName = "Web Article";

  if (articleUrl) {
    try {
      creatorName = new URL(articleUrl).hostname.replace(/^www\./, "");
    } catch {
      creatorName = "Web Article";
    }
  }

  if (articleUrl && !articleBody) {
    try {
      const res = await safeFetchText(articleUrl, {
        timeoutMs: 4000,
        maxBytes: 1_500_000,
        headers: DEFAULT_FETCH_HEADERS,
      });
      if (res.ok && res.text) {
        const raw = res.text;
        if (/<html/i.test(raw)) {
          const parsed = extractArticleFromHtml(raw, articleUrl);
          if (!input.title?.trim()) articleTitle = parsed.title;
          articleBody = parsed.text;
        } else {
          articleBody = stripHtmlToText(raw).slice(0, 4000);
        }
      }
    } catch {
      // Offline / blocked / invalid target -> handled below
    }
  }

  if (!articleBody || articleBody.trim().length < 20) {
    throw new MediaImportError(
      "Could not fetch readable text from this URL. The host may be unreachable, blocked, or private — retry or paste the article text directly.",
      422,
      "FETCH_FAILED",
      "معرفناش نسحب نص المقال من الرابط ده — جرب تاني أو الصق نص المقال مباشرة.",
    );
  }

  let segments = annotateSegmentHighlights(buildSegmentsFromText(articleBody));

  segments = await enrichSegmentsWithGemini({
    title: articleTitle,
    segments,
  });

  const item: MediaItemDto = {
    id,
    title: articleTitle,
    sourceType: "article",
    sourceUrl: articleUrl,
    youtubeVideoId: null,
    audioUrl: null,
    durationSec: segments[segments.length - 1]?.endSec
      ? Math.ceil(segments[segments.length - 1].endSec)
      : 120,
    cefrLevel: input.cefrLevel ?? "B2",
    accent: input.accent ?? "UK",
    creatorName,
    tags: ["article", "reader-mode", "imported"],
    thumbnailUrl: null,
    segments,
    createdAt: nowIso,
  };
  item.comprehensionCheck = buildDeterministicQuizQuestions(item);

  return saveMediaItem({ userId: input.userId, item });
}
