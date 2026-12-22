import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { saveWordsWithMeaning } from "@/lib/capture/bulk-capture";
import { captureAndSchedule } from "@/lib/capture/capture-service";
import { mapWithConcurrency } from "@/lib/concurrency";
import { generateEmbedding768 } from "@/lib/ai/embeddings";
import {
  getDb,
  isDatabaseConfigured,
  rowToFsrsCardDto,
  rowToGrammarDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import { createInitialFsrsCard } from "@/lib/fsrs/scheduler";
import { VOCAB_SIBLING_TYPES } from "@/lib/fsrs/siblings";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import type {
  FsrsCardDto,
  FsrsItemType,
  GrammarNoteDto,
  VocabItemDto,
} from "@/lib/types/domain";
import type { ParsedWordLine } from "@/lib/courses/parse";
import type {
  AddWordsResult,
  ContinueLessonDto,
  CourseDetailDto,
  CourseProgressCounts,
  CourseSummaryDto,
  LessonDetailDto,
  LessonSummaryDto,
} from "@/lib/courses/types";

// ============================================================================
// Shared record shapes (DB rows and Local Demo Mode use the same fields)
// ============================================================================

interface CourseRecord {
  id: string;
  userId: string;
  title: string;
  provider: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface LessonRecord {
  id: string;
  courseId: string;
  userId: string;
  title: string;
  position: number;
  createdAt: Date;
  updatedAt: Date;
}

interface LessonItemRecord {
  id: string;
  lessonId: string;
  userId: string;
  itemType: FsrsItemType;
  itemId: string;
  createdAt: Date;
}

interface DemoCourseState {
  courses: CourseRecord[];
  lessons: LessonRecord[];
  items: LessonItemRecord[];
}

const globalForCourses = globalThis as typeof globalThis & {
  __fluencyStudioCourseStore?: DemoCourseState;
};

function getDemoCourseState(): DemoCourseState {
  if (!globalForCourses.__fluencyStudioCourseStore) {
    globalForCourses.__fluencyStudioCourseStore = {
      courses: [],
      lessons: [],
      items: [],
    };
  }
  return globalForCourses.__fluencyStudioCourseStore;
}

/** A card counts as learned once the next review is at least a week away. */
const LEARNED_INTERVAL_DAYS = 7;

export class CourseNotFoundError extends Error {
  constructor(what: "course" | "lesson") {
    super(`${what === "course" ? "Course" : "Lesson"} not found.`);
    this.name = "CourseNotFoundError";
  }
}

// ============================================================================
// Progress math (pure, shared by both storage modes)
// ============================================================================

function cardKey(itemType: string, itemId: string): string {
  return `${itemType}:${itemId}`;
}

export function computeProgress(
  items: Array<Pick<LessonItemRecord, "itemType" | "itemId">>,
  cardsByKey: Map<string, Pick<FsrsCardDto, "due" | "scheduledDays" | "state">>,
  now: Date = new Date(),
): CourseProgressCounts {
  const counts: CourseProgressCounts = {
    wordCount: 0,
    grammarCount: 0,
    dueCount: 0,
    learnedCount: 0,
  };
  const seen = new Set<string>();

  for (const item of items) {
    const key = cardKey(item.itemType, item.itemId);
    if (seen.has(key)) continue;
    seen.add(key);

    if (item.itemType === "grammar") counts.grammarCount += 1;
    else counts.wordCount += 1;

    const card = cardsByKey.get(key);
    // A word is due when any of its cards is: recognition, Arabic -> English or listening.
    const family =
      item.itemType === "vocab"
        ? [card, ...VOCAB_SIBLING_TYPES.map((t) => cardsByKey.get(cardKey(t, item.itemId)))]
        : [card];
    if (family.some((c) => c && new Date(c.due).getTime() <= now.getTime())) {
      counts.dueCount += 1;
    }
    if (!card) continue;
    if (card.state === 2 && card.scheduledDays >= LEARNED_INTERVAL_DAYS) {
      counts.learnedCount += 1;
    }
  }

  return counts;
}

function toLessonSummary(
  lesson: LessonRecord,
  items: LessonItemRecord[],
  cardsByKey: Map<string, FsrsCardDto>,
): LessonSummaryDto {
  return {
    id: lesson.id,
    courseId: lesson.courseId,
    title: lesson.title,
    position: lesson.position,
    updatedAt: lesson.updatedAt.toISOString(),
    ...computeProgress(
      items.filter((item) => item.lessonId === lesson.id),
      cardsByKey,
    ),
  };
}

function toCourseSummary(
  course: CourseRecord,
  lessons: LessonRecord[],
  items: LessonItemRecord[],
  cardsByKey: Map<string, FsrsCardDto>,
): CourseSummaryDto {
  const courseLessons = lessons.filter((lesson) => lesson.courseId === course.id);
  const lessonIds = new Set(courseLessons.map((lesson) => lesson.id));
  const lastLesson = [...courseLessons].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
  )[0];

  return {
    id: course.id,
    title: course.title,
    provider: course.provider,
    lessonCount: courseLessons.length,
    lastLesson: lastLesson ? { id: lastLesson.id, title: lastLesson.title } : null,
    updatedAt: course.updatedAt.toISOString(),
    ...computeProgress(
      items.filter((item) => lessonIds.has(item.lessonId)),
      cardsByKey,
    ),
  };
}

// ============================================================================
// Loading a user's course graph
// ============================================================================

interface CourseGraph {
  courses: CourseRecord[];
  lessons: LessonRecord[];
  items: LessonItemRecord[];
  cardsByKey: Map<string, FsrsCardDto>;
}

async function loadCourseGraph(userId: string): Promise<CourseGraph> {
  if (!isDatabaseConfigured()) {
    const state = getDemoCourseState();
    const demo = getDemoStore();
    return {
      courses: state.courses.filter((c) => c.userId === userId),
      lessons: state.lessons.filter((l) => l.userId === userId),
      items: state.items.filter((i) => i.userId === userId),
      cardsByKey: new Map(
        demo.cards.map((card) => [cardKey(card.itemType, card.itemId), card]),
      ),
    };
  }

  const db = getDb();
  const [courseRows, lessonRows, itemRows, cardRows] = await Promise.all([
    db
      .select()
      .from(schema.courses)
      .where(eq(schema.courses.userId, userId))
      .orderBy(desc(schema.courses.updatedAt)),
    db
      .select()
      .from(schema.courseLessons)
      .where(eq(schema.courseLessons.userId, userId))
      .orderBy(asc(schema.courseLessons.position)),
    db
      .select()
      .from(schema.lessonItems)
      .where(eq(schema.lessonItems.userId, userId)),
    db
      .select()
      .from(schema.fsrsCards)
      .where(eq(schema.fsrsCards.userId, userId)),
  ]);

  return {
    courses: courseRows,
    lessons: lessonRows,
    items: itemRows,
    cardsByKey: new Map(
      cardRows.map((row) => [cardKey(row.itemType, row.itemId), rowToFsrsCardDto(row)]),
    ),
  };
}

// ============================================================================
// Courses
// ============================================================================

export async function listCoursesForUser(userId: string): Promise<CourseSummaryDto[]> {
  const graph = await loadCourseGraph(userId);
  return [...graph.courses]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .map((course) =>
      toCourseSummary(course, graph.lessons, graph.items, graph.cardsByKey),
    );
}

export async function createCourseForUser(
  userId: string,
  input: { title: string; provider?: string | null },
): Promise<CourseSummaryDto> {
  const now = new Date();
  const record: CourseRecord = {
    id: crypto.randomUUID(),
    userId,
    title: input.title.trim(),
    provider: input.provider?.trim() || null,
    createdAt: now,
    updatedAt: now,
  };

  if (!isDatabaseConfigured()) {
    getDemoCourseState().courses.unshift(record);
  } else {
    await getDb().insert(schema.courses).values(record);
  }

  return toCourseSummary(record, [], [], new Map());
}

export async function getCourseDetailForUser(
  userId: string,
  courseId: string,
): Promise<CourseDetailDto> {
  const graph = await loadCourseGraph(userId);
  const course = graph.courses.find((c) => c.id === courseId);
  if (!course) throw new CourseNotFoundError("course");

  const lessons = graph.lessons
    .filter((lesson) => lesson.courseId === courseId)
    .sort((a, b) => a.position - b.position)
    .map((lesson) => toLessonSummary(lesson, graph.items, graph.cardsByKey));

  return {
    course: toCourseSummary(course, graph.lessons, graph.items, graph.cardsByKey),
    lessons,
  };
}

export async function deleteCourseForUser(userId: string, courseId: string): Promise<void> {
  if (!isDatabaseConfigured()) {
    const state = getDemoCourseState();
    const course = state.courses.find((c) => c.id === courseId && c.userId === userId);
    if (!course) throw new CourseNotFoundError("course");
    const lessonIds = new Set(
      state.lessons.filter((l) => l.courseId === courseId).map((l) => l.id),
    );
    state.courses = state.courses.filter((c) => c.id !== courseId);
    state.lessons = state.lessons.filter((l) => l.courseId !== courseId);
    state.items = state.items.filter((i) => !lessonIds.has(i.lessonId));
    return;
  }

  // Lessons and lesson links cascade; the words and their cards stay in Review.
  const deleted = await getDb()
    .delete(schema.courses)
    .where(and(eq(schema.courses.id, courseId), eq(schema.courses.userId, userId)))
    .returning({ id: schema.courses.id });
  if (deleted.length === 0) throw new CourseNotFoundError("course");
}

// ============================================================================
// Lessons
// ============================================================================

/**
 * Bumps "last activity" after items were saved. It only orders the course list,
 * so a failure here must not turn saved items into "failed" ones (a retry would
 * capture them again).
 */
async function touchLessonAndCourseQuietly(lesson: LessonRecord, now: Date): Promise<void> {
  await touchLessonAndCourse(lesson, now).catch((error) => {
    console.warn("[courses] lesson activity update failed", error);
  });
}

async function touchLessonAndCourse(lesson: LessonRecord, now: Date): Promise<void> {
  if (!isDatabaseConfigured()) {
    const state = getDemoCourseState();
    const storedLesson = state.lessons.find((l) => l.id === lesson.id);
    if (storedLesson) storedLesson.updatedAt = now;
    const storedCourse = state.courses.find((c) => c.id === lesson.courseId);
    if (storedCourse) storedCourse.updatedAt = now;
    return;
  }
  const db = getDb();
  await Promise.all([
    db
      .update(schema.courseLessons)
      .set({ updatedAt: now })
      .where(eq(schema.courseLessons.id, lesson.id)),
    db
      .update(schema.courses)
      .set({ updatedAt: now })
      .where(eq(schema.courses.id, lesson.courseId)),
  ]);
}

export async function createLessonForUser(
  userId: string,
  courseId: string,
  title: string,
): Promise<LessonSummaryDto> {
  const graph = await loadCourseGraph(userId);
  const course = graph.courses.find((c) => c.id === courseId);
  if (!course) throw new CourseNotFoundError("course");

  const now = new Date();
  const position =
    graph.lessons
      .filter((lesson) => lesson.courseId === courseId)
      .reduce((max, lesson) => Math.max(max, lesson.position), 0) + 1;

  const record: LessonRecord = {
    id: crypto.randomUUID(),
    courseId,
    userId,
    title: title.trim(),
    position,
    createdAt: now,
    updatedAt: now,
  };

  if (!isDatabaseConfigured()) {
    getDemoCourseState().lessons.push(record);
    await touchLessonAndCourse(record, now);
  } else {
    // The lesson and the course's activity time land together.
    const db = getDb();
    await db.batch([
      db.insert(schema.courseLessons).values(record),
      db
        .update(schema.courses)
        .set({ updatedAt: now })
        .where(eq(schema.courses.id, courseId)),
    ]);
  }

  return toLessonSummary(record, [], new Map());
}

/** Finds one of the user's lessons, or throws CourseNotFoundError. */
export async function findLesson(userId: string, lessonId: string): Promise<LessonRecord> {
  if (!isDatabaseConfigured()) {
    const lesson = getDemoCourseState().lessons.find(
      (l) => l.id === lessonId && l.userId === userId,
    );
    if (!lesson) throw new CourseNotFoundError("lesson");
    return lesson;
  }
  const [row] = await getDb()
    .select()
    .from(schema.courseLessons)
    .where(
      and(
        eq(schema.courseLessons.id, lessonId),
        eq(schema.courseLessons.userId, userId),
      ),
    )
    .limit(1);
  if (!row) throw new CourseNotFoundError("lesson");
  return row;
}

export async function deleteLessonForUser(userId: string, lessonId: string): Promise<void> {
  const lesson = await findLesson(userId, lessonId);
  if (!isDatabaseConfigured()) {
    const state = getDemoCourseState();
    state.lessons = state.lessons.filter((l) => l.id !== lesson.id);
    state.items = state.items.filter((i) => i.lessonId !== lesson.id);
    return;
  }
  await getDb()
    .delete(schema.courseLessons)
    .where(eq(schema.courseLessons.id, lesson.id));
}

export async function getLessonDetailForUser(
  userId: string,
  lessonId: string,
): Promise<LessonDetailDto> {
  const graph = await loadCourseGraph(userId);
  const lesson = graph.lessons.find((l) => l.id === lessonId);
  if (!lesson) throw new CourseNotFoundError("lesson");
  const course = graph.courses.find((c) => c.id === lesson.courseId);
  if (!course) throw new CourseNotFoundError("course");

  const lessonItems = graph.items
    .filter((item) => item.lessonId === lessonId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const vocabIds = lessonItems.filter((i) => i.itemType === "vocab").map((i) => i.itemId);
  const grammarIds = lessonItems
    .filter((i) => i.itemType === "grammar")
    .map((i) => i.itemId);

  let words: VocabItemDto[];
  let grammar: GrammarNoteDto[];

  if (!isDatabaseConfigured()) {
    const demo = getDemoStore();
    words = vocabIds
      .map((id) => demo.vocab.find((v) => v.id === id))
      .filter((v): v is VocabItemDto => Boolean(v));
    grammar = grammarIds
      .map((id) => demo.grammar.find((g) => g.id === id))
      .filter((g): g is GrammarNoteDto => Boolean(g));
  } else {
    const db = getDb();
    const [vocabRows, grammarRows] = await Promise.all([
      vocabIds.length > 0
        ? db
            .select()
            .from(schema.vocabItems)
            .where(
              and(
                eq(schema.vocabItems.userId, userId),
                inArray(schema.vocabItems.id, vocabIds),
              ),
            )
        : Promise.resolve([]),
      grammarIds.length > 0
        ? db
            .select()
            .from(schema.grammarNotes)
            .where(
              and(
                eq(schema.grammarNotes.userId, userId),
                inArray(schema.grammarNotes.id, grammarIds),
              ),
            )
        : Promise.resolve([]),
    ]);
    const vocabById = new Map(vocabRows.map((row) => [row.id, rowToVocabDto(row)]));
    const grammarById = new Map(
      grammarRows.map((row) => [row.id, rowToGrammarDto(row)]),
    );
    words = vocabIds
      .map((id) => vocabById.get(id))
      .filter((v): v is VocabItemDto => Boolean(v));
    grammar = grammarIds
      .map((id) => grammarById.get(id))
      .filter((g): g is GrammarNoteDto => Boolean(g));
  }

  return {
    lesson: toLessonSummary(lesson, graph.items, graph.cardsByKey),
    course: { id: course.id, title: course.title },
    words,
    grammar,
  };
}

async function linkItemToLesson(
  lesson: LessonRecord,
  itemType: FsrsItemType,
  itemId: string,
  now: Date,
): Promise<void> {
  if (!isDatabaseConfigured()) {
    const state = getDemoCourseState();
    const exists = state.items.some(
      (i) => i.lessonId === lesson.id && i.itemType === itemType && i.itemId === itemId,
    );
    if (!exists) {
      state.items.push({
        id: crypto.randomUUID(),
        lessonId: lesson.id,
        userId: lesson.userId,
        itemType,
        itemId,
        createdAt: now,
      });
    }
    return;
  }
  await getDb()
    .insert(schema.lessonItems)
    .values({
      id: crypto.randomUUID(),
      lessonId: lesson.id,
      userId: lesson.userId,
      itemType,
      itemId,
      createdAt: now,
    })
    .onConflictDoNothing();
}

/**
 * Saves each pasted word through the normal capture pipeline (AI meaning in
 * Egyptian Arabic, IPA, examples, dedup, FSRS card) and links it to the lesson.
 */
export async function addWordsToLessonForUser(
  userId: string,
  lessonId: string,
  words: ParsedWordLine[],
  options: Pick<AddWordsOptions, "onSavedWithoutDetails"> = {},
): Promise<AddWordsResult> {
  return addWordsForUser(userId, lessonId, words, options);
}

interface AddWordsOptions {
  sourceUrl?: string;
  tags?: string[];
  /**
   * Gets the ids of new words saved with the meaning they came with, without
   * the AI. Routes finish them after the response: `enrichSavedWords` for pasted
   * words, `indexImportedItems` for an import, which has its details already.
   */
  onSavedWithoutDetails?: (ids: string[]) => void;
}

/**
 * Saves words into a lesson or (lessonId null) straight into the learner's
 * review. Words that come with a meaning are saved together without waiting for
 * the AI; the others need the capture pipeline to find their meaning.
 */
export async function addWordsForUser(
  userId: string,
  lessonId: string | null,
  words: ParsedWordLine[],
  options: AddWordsOptions = {},
): Promise<AddWordsResult> {
  const lesson = lessonId ? await findLesson(userId, lessonId) : null;
  const course = lesson
    ? (await loadCourseGraph(userId)).courses.find((c) => c.id === lesson.courseId)
    : undefined;
  const tags = [...(course ? [course.title] : []), ...(options.tags ?? [])];
  const now = new Date();

  // Same lemma twice in one paste would race in the capture pipeline; keep the first.
  const seenLemmas = new Set<string>();
  const uniqueWords = words.filter((word) => {
    const lemma = normalizeLemma(word.term);
    if (seenLemmas.has(lemma)) return false;
    seenLemmas.add(lemma);
    return true;
  });

  type Outcome = { ok: true; status: "created" | "deduplicated" } | { ok: false; word: ParsedWordLine };
  const sourceType = lesson ? "course" : "import";
  const result: AddWordsResult = { added: 0, alreadySaved: 0, failed: [], failedTerms: [] };
  const fail = (word: ParsedWordLine) => {
    result.failedTerms?.push(word.term);
    result.failed.push(word.meaning ? `${word.term} - ${word.meaning}` : word.term);
  };

  const readyWords = isDatabaseConfigured()
    ? uniqueWords.flatMap((word) => (word.meaning ? [{ ...word, meaning: word.meaning }] : []))
    : [];
  if (readyWords.length > 0) {
    try {
      const saved = await saveWordsWithMeaning({
        userId,
        lessonId: lesson?.id,
        words: readyWords,
        sourceType,
        sourceUrl: options.sourceUrl,
        tags,
        now,
      });
      result.added += saved.created;
      result.alreadySaved += saved.deduplicated;
      if (saved.createdIds.length > 0) options.onSavedWithoutDetails?.(saved.createdIds);
    } catch (error) {
      console.error("[courses] saving words failed", error);
      readyWords.forEach(fail);
    }
  }

  const wordsToLookUp = isDatabaseConfigured() ? uniqueWords.filter((word) => !word.meaning) : uniqueWords;
  const outcomes = await mapWithConcurrency<ParsedWordLine, Outcome>(wordsToLookUp, 4, async (word) => {
    try {
      const capture = await captureAndSchedule({
        userId,
        text: word.term,
        url: options.sourceUrl,
        sourceType,
        tags,
        meaningArOverride: word.meaning,
        contextSentence: word.example || undefined,
      });
      if (lesson) await linkItemToLesson(lesson, "vocab", capture.item.id, now);
      return { ok: true, status: capture.status === "created" ? "created" : "deduplicated" };
    } catch {
      return { ok: false, word };
    }
  });

  for (const outcome of outcomes) {
    if (!outcome.ok) fail(outcome.word);
    else if (outcome.status === "created") result.added += 1;
    else result.alreadySaved += 1;
  }

  if (lesson) await touchLessonAndCourseQuietly(lesson, new Date());
  return result;
}

/** Saves a grammar rule from the lesson as a grammar note with its own review card. */
export async function addGrammarToLessonForUser(
  userId: string,
  lessonId: string,
  input: { title: string; explanation: string; examples: string[] },
): Promise<GrammarNoteDto> {
  return addGrammarForUser(userId, lessonId, input);
}

/** Saves a grammar note with its own review card, in a lesson or (lessonId null) on its own. */
export async function addGrammarForUser(
  userId: string,
  lessonId: string | null,
  input: { title: string; explanation: string; examples: string[] },
  options: { /** Saves without waiting for the AI; see `indexImportedItems`. */ skipEmbedding?: boolean } = {},
): Promise<GrammarNoteDto> {
  const lesson = lessonId ? await findLesson(userId, lessonId) : null;
  const now = new Date();

  const note: GrammarNoteDto = {
    id: crypto.randomUUID(),
    userId,
    title: input.title.trim(),
    cefrLevel: "B1",
    explanationAr: input.explanation.trim(),
    commonMistakesAr: "",
    examples: input.examples.map((sentenceEn) => ({ sentenceEn, meaningAr: "" })),
    youtubeVideoId: null,
    miniQuiz: [],
    sourceType: lesson ? "course" : "import",
    createdAt: now.toISOString(),
  };

  const card = await createInitialFsrsCard({
    id: crypto.randomUUID(),
    userId,
    itemType: "grammar",
    itemId: note.id,
    now,
  });

  if (!isDatabaseConfigured()) {
    const demo = getDemoStore();
    demo.grammar.unshift(note);
    demo.cards.unshift(card);
    if (lesson) {
      await linkItemToLesson(lesson, "grammar", note.id, now);
      await touchLessonAndCourseQuietly(lesson, now);
    }
  } else {
    const db = getDb();
    const embedding = options.skipEmbedding
      ? null
      : await generateEmbedding768(`${note.title} — ${note.explanationAr}`).catch(() => null);
    // Note, card, lesson link and activity time land together, so a failed save leaves nothing behind.
    const noteInsert = db.insert(schema.grammarNotes).values({
        id: note.id,
        userId,
        title: note.title,
        cefrLevel: note.cefrLevel,
        explanationAr: note.explanationAr,
        commonMistakesAr: note.commonMistakesAr,
        examples: note.examples,
        miniQuiz: [],
        sourceType: note.sourceType,
        embedding,
        createdAt: now,
        updatedAt: now,
      });
    const cardInsert = db.insert(schema.fsrsCards).values({
        id: card.id,
        userId,
        itemType: card.itemType,
        itemId: card.itemId,
        state: card.state,
        due: new Date(card.due),
        stability: card.stability,
        difficulty: card.difficulty,
        elapsedDays: card.elapsedDays,
        scheduledDays: card.scheduledDays,
        reps: card.reps,
        lapses: card.lapses,
        lastReview: null,
        createdAt: now,
        updatedAt: now,
      });
    if (!lesson) {
      await db.batch([noteInsert, cardInsert]);
      return note;
    }
    await db.batch([
      noteInsert,
      cardInsert,
      db.insert(schema.lessonItems).values({
        id: crypto.randomUUID(),
        lessonId: lesson.id,
        userId,
        itemType: "grammar",
        itemId: note.id,
        createdAt: now,
      }),
      db
        .update(schema.courseLessons)
        .set({ updatedAt: now })
        .where(eq(schema.courseLessons.id, lesson.id)),
      db
        .update(schema.courses)
        .set({ updatedAt: now })
        .where(eq(schema.courses.id, lesson.courseId)),
    ]);
  }
  return note;
}

// ============================================================================
// Review scoping & Today
// ============================================================================

/**
 * Returns the card keys (`itemType:itemId`) that belong to a lesson or a whole
 * course, used to scope a review session. Null when the scope does not exist.
 */
export async function getScopedCardKeys(
  userId: string,
  scope: { lessonId?: string; courseId?: string },
): Promise<{ keys: Set<string>; label: string } | null> {
  const graph = await loadCourseGraph(userId);

  if (scope.lessonId) {
    const lesson = graph.lessons.find((l) => l.id === scope.lessonId);
    if (!lesson) return null;
    return {
      label: lesson.title,
      keys: new Set(
        graph.items
          .filter((i) => i.lessonId === lesson.id)
          .map((i) => cardKey(i.itemType, i.itemId)),
      ),
    };
  }

  if (scope.courseId) {
    const course = graph.courses.find((c) => c.id === scope.courseId);
    if (!course) return null;
    const lessonIds = new Set(
      graph.lessons.filter((l) => l.courseId === course.id).map((l) => l.id),
    );
    return {
      label: course.title,
      keys: new Set(
        graph.items
          .filter((i) => lessonIds.has(i.lessonId))
          .map((i) => cardKey(i.itemType, i.itemId)),
      ),
    };
  }

  return null;
}

export { cardKey as courseCardKey };

/** Course info for the Today page: how many courses, and the lesson to continue. */
export async function getCourseHomeForUser(
  userId: string,
): Promise<{ courseCount: number; continueLesson: ContinueLessonDto | null }> {
  const graph = await loadCourseGraph(userId);
  return {
    courseCount: graph.courses.length,
    continueLesson: continueLessonFromGraph(graph),
  };
}

function continueLessonFromGraph(
  graph: Awaited<ReturnType<typeof loadCourseGraph>>,
): ContinueLessonDto | null {
  const lesson = [...graph.lessons].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
  )[0];
  if (!lesson) return null;
  const course = graph.courses.find((c) => c.id === lesson.courseId);
  if (!course) return null;

  const progress = computeProgress(
    graph.items.filter((i) => i.lessonId === lesson.id),
    graph.cardsByKey,
  );
  return {
    courseId: course.id,
    courseTitle: course.title,
    lessonId: lesson.id,
    lessonTitle: lesson.title,
    dueCount: progress.dueCount,
    itemCount: progress.wordCount + progress.grammarCount,
  };
}

/**
 * Links words or rules the learner already has to a lesson, without touching
 * their review schedule. Ignores ids that aren't the learner's own.
 */
export interface LinkExistingResult {
  linked: { itemType: FsrsItemType; itemId: string }[];
  missing: { itemType: FsrsItemType; itemId: string }[];
  failed: { itemType: FsrsItemType; itemId: string }[];
}

export async function linkExistingItemsToLesson(
  userId: string,
  lessonId: string,
  items: { itemType: FsrsItemType; itemId: string }[],
): Promise<LinkExistingResult> {
  const result: LinkExistingResult = { linked: [], missing: [], failed: [] };
  if (items.length === 0) return result;
  const lesson = await findLesson(userId, lessonId);
  const { cardsByKey } = await loadCourseGraph(userId);
  const now = new Date();
  for (const item of items) {
    const card = cardsByKey.get(cardKey(item.itemType, item.itemId));
    // Deleted since the preview, or not the learner's own: the caller saves it as new.
    if (!card || card.userId !== userId) {
      result.missing.push(item);
      continue;
    }
    try {
      await linkItemToLesson(lesson, item.itemType, item.itemId, now);
      result.linked.push(item);
    } catch {
      result.failed.push(item);
    }
  }
  if (result.linked.length > 0) await touchLessonAndCourseQuietly(lesson, now);
  return result;
}
