import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { captureAndSchedule } from "@/lib/capture/capture-service";
import { newCardRow, saveWords } from "@/lib/capture/save-words";
import { mapWithConcurrency } from "@/lib/concurrency";
import { generateEmbedding768 } from "@/lib/ai/embeddings";
import {
  getDb,
  rowToFsrsCardDto,
  rowToGrammarDto,
  rowToVocabDto,
  schema,
} from "@/lib/db";
import { State } from "ts-fsrs";
import { STUDY_TIME_ZONE, studyDayKey } from "@/lib/daily-plan/activity";
import { NEW_CARD_STATE, startOfDayInTimeZone } from "@/lib/fsrs/daily-limit";
import { createInitialFsrsCard } from "@/lib/fsrs/scheduler";
import { VOCAB_SIBLING_TYPES } from "@/lib/fsrs/siblings";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import type {
  FsrsCardDto,
  FsrsItemType,
  GrammarNoteDto,
  VocabItemDto,
} from "@/lib/types/domain";
import { isAskable, MIN_QUIZ_QUESTIONS } from "@/lib/courses/quiz";
import { pickCurrentLesson } from "@/lib/courses/current-lesson";
import { isSameGrammarTopic, titleKey } from "@/lib/courses/dedup";
import type { ParsedWordLine } from "@/lib/courses/parse";
import type {
  AddWordsResult,
  ContinueLessonDto,
  CourseDetailDto,
  CourseProgressCounts,
  CourseSummaryDto,
  LessonDetailDto,
  LessonSummaryDto,
  TodayQuizDto,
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
    newCount: 0,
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
    if (card.state === State.New) counts.newCount += 1;
    if (card.state === 2 && card.scheduledDays >= LEARNED_INTERVAL_DAYS) {
      counts.learnedCount += 1;
    }
  }

  return counts;
}

function toLessonSummary(
  lesson: LessonRecord,
  { items, cardsByKey, quizzes }: Pick<CourseGraph, "items" | "cardsByKey" | "quizzes">,
): LessonSummaryDto {
  const lastQuiz = quizzes.find((quiz) => quiz.lessonId === lesson.id);
  return {
    id: lesson.id,
    courseId: lesson.courseId,
    title: lesson.title,
    position: lesson.position,
    updatedAt: lesson.updatedAt.toISOString(),
    lastQuiz: lastQuiz ? { correct: lastQuiz.correct, total: lastQuiz.total } : null,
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
  /** The last one first. */
  quizzes: Array<typeof schema.lessonQuizzes.$inferSelect>;
}

async function loadCourseGraph(userId: string): Promise<CourseGraph> {
  const db = getDb();
  const [courseRows, lessonRows, itemRows, cardRows, quizzes] = await Promise.all([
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
    db
      .select()
      .from(schema.lessonQuizzes)
      .where(eq(schema.lessonQuizzes.userId, userId))
      .orderBy(desc(schema.lessonQuizzes.createdAt)),
  ]);

  return {
    courses: courseRows,
    lessons: lessonRows,
    items: itemRows,
    quizzes,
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

  await getDb().insert(schema.courses).values(record);

  return toCourseSummary(record, [], [], new Map());
}

function toCourseDetail(course: CourseRecord, graph: CourseGraph): CourseDetailDto {
  return {
    course: toCourseSummary(course, graph.lessons, graph.items, graph.cardsByKey),
    lessons: graph.lessons
      .filter((lesson) => lesson.courseId === course.id)
      .sort((a, b) => a.position - b.position)
      .map((lesson) => toLessonSummary(lesson, graph)),
  };
}

export async function getCourseDetailForUser(
  userId: string,
  courseId: string,
): Promise<CourseDetailDto> {
  const graph = await loadCourseGraph(userId);
  const course = graph.courses.find((c) => c.id === courseId);
  if (!course) throw new CourseNotFoundError("course");
  return toCourseDetail(course, graph);
}

/** Every course with its lessons, most recently used first. */
export async function listCourseDetailsForUser(userId: string): Promise<CourseDetailDto[]> {
  const graph = await loadCourseGraph(userId);
  return graph.courses.map((course) => toCourseDetail(course, graph));
}

export async function deleteCourseForUser(userId: string, courseId: string): Promise<void> {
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

  // The lesson and the course's activity time land together.
  const db = getDb();
  await db.batch([
    db.insert(schema.courseLessons).values(record),
    db
      .update(schema.courses)
      .set({ updatedAt: now })
      .where(eq(schema.courses.id, courseId)),
  ]);

  return toLessonSummary(record, { items: [], cardsByKey: new Map(), quizzes: [] });
}

/** Finds one of the user's lessons, or throws CourseNotFoundError. */
export async function findLesson(userId: string, lessonId: string): Promise<LessonRecord> {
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
  const words: VocabItemDto[] = vocabIds
    .map((id) => vocabById.get(id))
    .filter((v): v is VocabItemDto => Boolean(v));
  const grammar: GrammarNoteDto[] = grammarIds
    .map((id) => grammarById.get(id))
    .filter((g): g is GrammarNoteDto => Boolean(g));

  return {
    lesson: toLessonSummary(lesson, graph),
    course: { id: course.id, title: course.title },
    words,
    grammar,
  };
}

/**
 * One lesson's title and the ids of its words and rules: the given lesson, or the one used
 * last that has any. Null when there is none.
 */
export async function getLessonItemIds(
  userId: string,
  lessonId?: string,
): Promise<{
  course: { id: string; title: string };
  lesson: { id: string; title: string };
  vocabIds: string[];
  grammarIds: string[];
} | null> {
  const { courses, courseLessons, lessonItems } = schema;
  const id = lessonId ?? (await loadCurrentLesson(userId)).lesson?.id;
  if (!id) return null;
  const db = getDb();
  const [found] = await db
    .select({
      course: { id: courses.id, title: courses.title },
      lesson: { id: courseLessons.id, title: courseLessons.title },
    })
    .from(courseLessons)
    .innerJoin(courses, eq(courses.id, courseLessons.courseId))
    .where(
      and(
        eq(courseLessons.userId, userId),
        eq(courseLessons.id, id),
      ),
    )
    .limit(1);
  if (!found) return null;

  const items = await db
    .select({ itemType: lessonItems.itemType, itemId: lessonItems.itemId })
    .from(lessonItems)
    .where(and(eq(lessonItems.userId, userId), eq(lessonItems.lessonId, found.lesson.id)))
    .orderBy(asc(lessonItems.createdAt));
  const idsOf = (type: FsrsItemType) => items.filter((item) => item.itemType === type).map((item) => item.itemId);
  return { ...found, vocabIds: idsOf("vocab"), grammarIds: idsOf("grammar") };
}

async function linkItemToLesson(
  lesson: LessonRecord,
  itemType: FsrsItemType,
  itemId: string,
  now: Date,
): Promise<void> {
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
  /** See `SaveWordsInput.repeatable`. */
  repeatable?: boolean;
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

  const readyWords = uniqueWords.flatMap((word) =>
    word.meaning ? [{ ...word, meaning: word.meaning }] : [],
  );
  if (readyWords.length > 0) {
    try {
      const saved = await saveWords({
        userId,
        lessonId: lesson?.id,
        words: readyWords.map((word) => ({
          term: word.term,
          primaryMeaningAr: word.meaning,
          contextSentence: word.example,
          ipa: word.ipa,
          cefrLevel: word.cefrLevel,
          sourceType,
          sourceUrl: options.sourceUrl ?? null,
          tags,
        })),
        now,
        repeatable: options.repeatable,
      });
      const createdIds = saved.filter(({ status }) => status === "created").map(({ id }) => id);
      result.added += createdIds.length;
      result.alreadySaved += saved.length - createdIds.length;
      if (createdIds.length > 0) options.onSavedWithoutDetails?.(createdIds);
    } catch (error) {
      console.error("[courses] saving words failed", error);
      readyWords.forEach(fail);
    }
  }

  const wordsToLookUp = uniqueWords.filter((word) => !word.meaning);
  const outcomes = await mapWithConcurrency<ParsedWordLine, Outcome>(wordsToLookUp, 4, async (word) => {
    try {
      const capture = await captureAndSchedule({
        userId,
        text: word.term,
        url: options.sourceUrl,
        sourceType,
        tags,
        contextSentence: word.example || undefined,
        lessonId: lesson?.id,
      });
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
  return (await addGrammarForUser(userId, lessonId, input)).note;
}

/** The same id for the same rule. A heading like "Grammar focus" fits many, so the explanation tells them apart. */
function repeatableRuleId(userId: string, title: string, explanation: string): string {
  const key = isSameGrammarTopic(title, title) ? [titleKey(title)] : [titleKey(title), explanation.trim()];
  return `rule_${createHash("sha256").update(JSON.stringify([userId, ...key])).digest("hex").slice(0, 32)}`;
}

/** Saves a grammar note with its own review card, in a lesson or (lessonId null) on its own. */
export async function addGrammarForUser(
  userId: string,
  lessonId: string | null,
  input: { title: string; explanation: string; examples: string[] },
  options: {
    /** Saves without waiting for the AI; see `indexImportedItems`. */
    skipEmbedding?: boolean;
    /** The id is made from the rule itself, so saving it twice at once makes one note and card. */
    repeatable?: boolean;
  } = {},
): Promise<{ note: GrammarNoteDto; /** False when another save got to this rule first. */ created: boolean }> {
  const lesson = lessonId ? await findLesson(userId, lessonId) : null;
  const now = new Date();

  const note: GrammarNoteDto = {
    id: options.repeatable ? repeatableRuleId(userId, input.title, input.explanation) : crypto.randomUUID(),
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
    }).onConflictDoNothing().returning({ id: schema.grammarNotes.id });
  const cardInsert = db.insert(schema.fsrsCards).values(newCardRow(card, now)).onConflictDoNothing();
  if (!lesson) {
    const [inserted] = await db.batch([noteInsert, cardInsert]);
    return { note, created: inserted.length > 0 };
  }
  const [inserted] = await db.batch([
    noteInsert,
    cardInsert,
    db.insert(schema.lessonItems).values({
      id: crypto.randomUUID(),
      lessonId: lesson.id,
      userId,
      itemType: "grammar",
      itemId: note.id,
      createdAt: now,
    }).onConflictDoNothing(),
    db
      .update(schema.courseLessons)
      .set({ updatedAt: now })
      .where(eq(schema.courseLessons.id, lesson.id)),
    db
      .update(schema.courses)
      .set({ updatedAt: now })
      .where(eq(schema.courses.id, lesson.courseId)),
  ]);
  return { note, created: inserted.length > 0 };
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
    if (!lesson || (scope.courseId && lesson.courseId !== scope.courseId)) return null;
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
): Promise<{ courseCount: number; continueLesson: ContinueLessonDto | null; quiz: TodayQuizDto | null }> {
  const now = new Date();
  const { graph, lesson } = await loadCurrentLesson(userId, now);
  return {
    courseCount: graph.courses.length,
    continueLesson: lesson && toContinueLesson(graph, lesson),
    quiz: await todayQuiz(graph, now),
  };
}

/**
 * One quiz a day: the one already taken today, or else the first lesson that was fully met in
 * Review and never quizzed. A learner with many finished lessons gets them one day at a time.
 */
async function todayQuiz(graph: CourseGraph, now: Date): Promise<TodayQuizDto | null> {
  const dayStart = startOfDayInTimeZone(now, STUDY_TIME_ZONE);
  const taken = graph.quizzes.find((quiz) => quiz.createdAt >= dayStart);
  if (taken) {
    const lesson = graph.lessons.find(({ id }) => id === taken.lessonId);
    return lesson ? { lessonId: lesson.id, lessonTitle: lesson.title, done: true } : null;
  }
  const quizzed = new Set(graph.quizzes.map(({ lessonId }) => lessonId));
  const met = graph.lessons
    .filter(({ id }) => !quizzed.has(id))
    .map((lesson) => toLessonSummary(lesson, graph))
    .filter(({ wordCount, newCount }) => wordCount >= MIN_QUIZ_QUESTIONS && newCount === 0);
  if (met.length === 0) return null;

  const { lessonItems, vocabItems } = schema;
  const words = await getDb()
    .select({ lessonId: lessonItems.lessonId, type: vocabItems.type, primaryMeaningAr: vocabItems.primaryMeaningAr })
    .from(lessonItems)
    .innerJoin(vocabItems, and(eq(lessonItems.itemType, "vocab"), eq(vocabItems.id, lessonItems.itemId)))
    .where(inArray(lessonItems.lessonId, met.map(({ id }) => id)));
  // Rules may have no sentence to ask about, so the words alone must be enough for a quiz.
  const ready = met.find(
    ({ id }) => words.filter((word) => word.lessonId === id && isAskable(word)).length >= MIN_QUIZ_QUESTIONS,
  );
  return ready ? { lessonId: ready.id, lessonTitle: ready.title, done: false } : null;
}

/** The course whose turn it is today, or null when the learner has no lessons. */
export async function getCurrentCourseId(userId: string): Promise<string | null> {
  return (await loadCurrentLesson(userId)).lesson?.courseId ?? null;
}

/** The lesson whose turn it is today (see pickCurrentLesson), with the graph it was picked from. */
async function loadCurrentLesson(
  userId: string,
  now = new Date(),
): Promise<{ graph: CourseGraph; lesson: LessonRecord | null }> {
  const { reviewLogs } = schema;
  const [graph, firstReviews] = await Promise.all([
    loadCourseGraph(userId),
    // From the log: the card itself forgets when it was first reviewed.
    getDb()
      .select({ cardId: reviewLogs.cardId })
      .from(reviewLogs)
      .where(
        and(
          eq(reviewLogs.userId, userId),
          eq(reviewLogs.state, NEW_CARD_STATE),
          gte(reviewLogs.reviewedAt, startOfDayInTimeZone(now, STUDY_TIME_ZONE)),
        ),
      ),
  ]);
  return { graph, lesson: currentLessonOf(graph, now, new Set(firstReviews.map(({ cardId }) => cardId))) };
}

function currentLessonOf(
  graph: CourseGraph,
  now: Date,
  startedToday: ReadonlySet<string>,
): LessonRecord | null {
  const isOpen = (item: LessonItemRecord) => {
    const card = graph.cardsByKey.get(cardKey(item.itemType, item.itemId));
    return card !== undefined && (card.state === State.New || startedToday.has(card.id));
  };
  // An item in several lessons is open in one of them, the first of the oldest course: the
  // review queue starts it there (see putNewCardsInOrder).
  const courseAge = new Map(
    graph.courses
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
      .map((course, index) => [course.id, index]),
  );
  const ageOf = (lesson: LessonRecord) => courseAge.get(lesson.courseId) ?? courseAge.size;
  const placed = new Set<string>();
  const standings = graph.lessons
    .toSorted((a, b) => ageOf(a) - ageOf(b) || a.position - b.position)
    .map((lesson) => {
      const items = graph.items.filter((item) => item.lessonId === lesson.id);
      const own = items.filter((item) => !placed.has(cardKey(item.itemType, item.itemId)));
      for (const item of own) placed.add(cardKey(item.itemType, item.itemId));
      return { ...lesson, itemCount: items.length, openCount: own.filter(isOpen).length };
    });
  const dayNumber = Math.floor(Date.parse(studyDayKey(now)) / 86_400_000);
  return pickCurrentLesson(standings, dayNumber);
}

function toContinueLesson(graph: CourseGraph, lesson: LessonRecord): ContinueLessonDto | null {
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
