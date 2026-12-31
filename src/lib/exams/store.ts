import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { correctionCard } from "@/lib/capture/capture-service";
import { isPgError, ROLLED_BACK, rollBackUnless, saveWords } from "@/lib/capture/save-words";
import { titleKey } from "@/lib/courses/dedup";
import { CourseNotFoundError } from "@/lib/courses/store";
import { studyDayKey } from "@/lib/daily-plan/study-day";
import { getDb, schema } from "@/lib/db";
import { alignOldMistakes, countFixed } from "@/lib/exams/compare";
import type { ExamInput, ExamMistake, RetakeAnswer } from "@/lib/exams/schemas";
import type { ExamDto, ExamSummaryDto, LevelTestDto } from "@/lib/exams/types";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import { getBenchmarksForUser } from "@/lib/ielts/store";
import { MAX_CARDS_PER_SESSION, realCorrections, SEVERITY_ORDER } from "@/lib/speaking/assistant-session";

/** One retake never counts for more than this, however long the page stayed open. */
const MAX_RETAKE_SEC = 30 * 60;

export class ExamNotFoundError extends Error {
  constructor() {
    super("Exam not found.");
    this.name = "ExamNotFoundError";
  }
}

export class ExamConflictError extends Error {}

type ExamRow = typeof schema.exams.$inferSelect;
type CourseRef = { id: string; title: string } | null;

/**
 * The mistakes that weren't logged before. The same exam may already be here as a speaking
 * practice, so one that has the learner's words or the corrected sentence of a saved one is known.
 * `logged` is how many corrections the learner had when this was read.
 */
async function newMistakes(userId: string, mistakes: ExamMistake[]): Promise<{ mistakes: ExamMistake[]; logged: number }> {
  if (mistakes.length === 0) return { mistakes, logged: 0 };
  const { speakingCorrections } = schema;
  const saved = await getDb()
    .select({ said: speakingCorrections.userSentence, corrected: speakingCorrections.correctedSentence })
    .from(speakingCorrections)
    .where(eq(speakingCorrections.userId, userId));
  const known = new Set(saved.flatMap(({ said, corrected }) => [normalizeLemma(said), normalizeLemma(corrected)]));
  return {
    mistakes: realCorrections(mistakes).filter(
      ({ userSentence, correctedSentence }) =>
        !known.has(normalizeLemma(userSentence)) && !known.has(normalizeLemma(correctedSentence)),
    ),
    logged: saved.length,
  };
}

function correctionInserts(userId: string, { mistakes, logged }: { mistakes: ExamMistake[]; logged: number }, now: Date) {
  const db = getDb();
  if (mistakes.length === 0) return [];
  const { speakingCorrections } = schema;
  return [
    // Another exam or retake of this learner waits here. One that came first may have logged
    // the same mistake since the read, so then nothing is saved and `retryStale` reads again.
    db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`exam-mistakes:${userId}`}::text, 0))`),
    rollBackUnless(
      sql`(select count(*) from ${speakingCorrections} where ${speakingCorrections.userId} = ${userId}) = ${logged}`,
    ),
    db.insert(schema.speakingCorrections).values(
      mistakes.map((mistake, i) => ({
        ...mistake,
        id: crypto.randomUUID(),
        userId,
        // Lists show the newest first, so this keeps them in the order of the exam.
        createdAt: new Date(now.getTime() - i),
      })),
    ),
  ];
}

/** Saves again, with a fresh read, when the learner's corrections changed under it. */
async function retryStale<T>(save: () => Promise<T>, tries = 3): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (tries <= 1 || !isPgError(error, ROLLED_BACK)) throw error;
    return retryStale(save, tries - 1);
  }
}

export interface SavedExam {
  id: string;
  /** True when this exam was saved before: then nothing was written now. */
  alreadySaved: boolean;
  mistakesLogged: number;
  /** Corrected sentences that became review cards. */
  cards: string[];
  cardItemIds: string[];
}

/**
 * Saves an exam once per title and day. Its new mistakes are logged with the learner's other
 * corrections, and the most serious ones become review cards, all together or not at all.
 */
export function saveExam(...input: Parameters<typeof saveExamOnce>): Promise<SavedExam> {
  return retryStale(() => saveExamOnce(...input));
}

async function saveExamOnce(
  userId: string,
  { courseId, ...exam }: ExamInput & { courseId?: string | null },
  { mistakesSavedBefore = false }: { mistakesSavedBefore?: boolean } = {},
): Promise<SavedExam> {
  const { courses, exams, vocabItems } = schema;
  const db = getDb();
  const id = `exam-${createHash("sha256").update(JSON.stringify([userId, titleKey(exam.title), exam.takenOn])).digest("hex")}`;
  const isSaved = async () => (await db.select({ id: exams.id }).from(exams).where(eq(exams.id, id))).length > 0;
  const savedBefore = { id, alreadySaved: true, mistakesLogged: 0, cards: [], cardItemIds: [] };
  if (await isSaved()) return savedBefore;

  if (courseId) {
    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.id, courseId), eq(courses.userId, userId)));
    if (!course) throw new CourseNotFoundError("course");
  }

  const now = new Date();
  const fresh = mistakesSavedBefore
    ? { mistakes: [], logged: 0 }
    : await newMistakes(userId, exam.questions.flatMap((question) => question.mistakes));
  const { mistakes } = fresh;
  // A sentence already in the vault keeps its schedule: an exam is not a second look-up.
  const inVault = new Set(
    mistakes.length > 0
      ? (await db.select({ lemma: vocabItems.normalizedLemma }).from(vocabItems).where(eq(vocabItems.userId, userId))).map(
          ({ lemma }) => lemma,
        )
      : [],
  );
  const cards = mistakes
    .toSorted((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .slice(0, MAX_CARDS_PER_SESSION)
    .filter(({ correctedSentence }) => !inVault.has(normalizeLemma(correctedSentence)));

  const insert = db.insert(exams).values({ ...exam, id, userId, courseId: courseId || null, createdAt: now });
  const corrections = correctionInserts(userId, fresh, now);
  try {
    let cardItemIds: string[] = [];
    if (cards.length > 0) {
      const saved = await saveWords({
        userId,
        words: cards.map(correctionCard),
        now,
        // One that got into the vault since the read keeps its schedule too.
        repeatable: true,
        alongside: [insert, ...corrections],
      });
      cardItemIds = saved.map((item) => item.id);
    } else {
      await db.batch([insert, ...corrections]);
    }
    return {
      id,
      alreadySaved: false,
      mistakesLogged: mistakes.length,
      cards: cards.map((card) => card.correctedSentence),
      cardItemIds,
    };
  } catch (error) {
    // The same exam was sent twice at once and the other one saved it.
    if (await isSaved()) return savedBefore;
    throw error;
  }
}

function toExamInput(row: ExamRow): ExamInput {
  const { title, takenOn, score, summaryAr, strengths, weakPoints, questions } = row;
  return { title, takenOn, score, summaryAr, strengths, weakPoints, questions };
}

const courseRef = { id: schema.courses.id, title: schema.courses.title };

async function findExam(userId: string, examId: string): Promise<{ exam: ExamRow; course: CourseRef }> {
  const { courses, exams } = schema;
  const [row] = await getDb()
    .select({ exam: exams, course: courseRef })
    .from(exams)
    .leftJoin(courses, eq(courses.id, exams.courseId))
    .where(and(eq(exams.id, examId), eq(exams.userId, userId)));
  if (!row) throw new ExamNotFoundError();
  return row;
}

/** The exam with its retakes. Throws ExamNotFoundError. */
export async function getExam(userId: string, examId: string): Promise<ExamDto> {
  const { examRetakes } = schema;
  const [{ exam, course }, retakes] = await Promise.all([
    findExam(userId, examId),
    getDb()
      .select()
      .from(examRetakes)
      .where(and(eq(examRetakes.examId, examId), eq(examRetakes.userId, userId)))
      .orderBy(desc(examRetakes.createdAt)),
  ]);
  return {
    id: exam.id,
    ...toExamInput(exam),
    course,
    retakes: retakes.map(({ id, answers, createdAt }) => ({ id, answers, createdAt: createdAt.toISOString() })),
  };
}

export async function getExamQuestion(userId: string, examId: string, index: number) {
  return (await findExam(userId, examId)).exam.questions.at(index) ?? null;
}

/** The learner's exams, the last taken first. */
export async function listExams(userId: string): Promise<ExamSummaryDto[]> {
  const { courses, exams, examRetakes } = schema;
  const db = getDb();
  const [rows, retakes] = await Promise.all([
    db
      .select({ exam: exams, course: courseRef })
      .from(exams)
      .leftJoin(courses, eq(courses.id, exams.courseId))
      .where(eq(exams.userId, userId))
      .orderBy(desc(exams.takenOn), desc(exams.createdAt)),
    db.select().from(examRetakes).where(eq(examRetakes.userId, userId)).orderBy(desc(examRetakes.createdAt)),
  ]);
  return rows.map(({ exam, course }) => {
    const own = retakes.filter((retake) => retake.examId === exam.id);
    return {
      id: exam.id,
      title: exam.title,
      takenOn: exam.takenOn,
      score: exam.score,
      course,
      questionCount: exam.questions.length,
      mistakeCount: exam.questions.reduce((sum, question) => sum + question.mistakes.length, 0),
      retakeCount: own.length,
      fixedCount: own.length > 0 ? countFixed(own[0].answers) : null,
    };
  });
}

/** EF SET, IELTS and placement results, the last taken first. */
export async function listLevelTests(userId: string): Promise<LevelTestDto[]> {
  const { benchmarks } = await getBenchmarksForUser(userId);
  return benchmarks.toReversed().map(({ id, title, testDate, overallScore100, cefrLevel }) => ({
    id,
    title,
    takenOn: studyDayKey(new Date(testDate)),
    score: overallScore100,
    cefrLevel,
  }));
}

/** Removes the exam. Its mistakes and cards stay, and so does the time spent on retakes. */
export async function deleteExam(userId: string, examId: string): Promise<void> {
  const { exams } = schema;
  const deleted = await getDb()
    .delete(exams)
    .where(and(eq(exams.id, examId), eq(exams.userId, userId)))
    .returning({ id: exams.id });
  if (deleted.length === 0) throw new ExamNotFoundError();
}

/**
 * Saves a finished retake and logs its new mistakes. Returns false when it was saved before.
 * Throws ExamConflictError when the answers don't fit the exam or the id belongs to another retake.
 */
export function saveRetake(...input: Parameters<typeof saveRetakeOnce>): Promise<boolean> {
  return retryStale(() => saveRetakeOnce(...input));
}

async function saveRetakeOnce(
  userId: string,
  retake: {
    /** Made by the caller, so sending the same retake again never saves it twice. */
    id: string;
    examId: string;
    durationSec: number;
    answers: RetakeAnswer[];
  },
): Promise<boolean> {
  const { examRetakes } = schema;
  const db = getDb();
  const { exam } = await findExam(userId, retake.examId);
  const isSaved = async () => {
    const [saved] = await db
      .select({ userId: examRetakes.userId, examId: examRetakes.examId })
      .from(examRetakes)
      .where(eq(examRetakes.id, retake.id));
    if (!saved) return false;
    if (saved.userId !== userId || saved.examId !== exam.id) {
      throw new ExamConflictError("Another retake was saved with this id.");
    }
    return true;
  };
  if (await isSaved()) return false;

  if (new Set(retake.answers.map(({ question }) => question)).size !== retake.answers.length) {
    throw new ExamConflictError("Send one answer for each question.");
  }
  const answers = retake.answers.map((answer) => {
    const question = exam.questions.at(answer.question);
    if (!question) throw new ExamConflictError(`This exam has no question ${answer.question}.`);
    return { ...answer, oldMistakes: alignOldMistakes(question, answer.oldMistakes) };
  });

  const now = new Date();
  const fresh = await newMistakes(userId, answers.flatMap((answer) => answer.newMistakes));
  const insert = db.insert(examRetakes).values({
    id: retake.id,
    userId,
    examId: exam.id,
    answers,
    durationSec: Math.min(MAX_RETAKE_SEC, Math.max(0, Math.round(retake.durationSec))),
    createdAt: now,
  });
  try {
    await db.batch([insert, ...correctionInserts(userId, fresh, now)]);
    return true;
  } catch (error) {
    if (await isSaved()) return false;
    throw error;
  }
}

/** What to work on after the last exam, for the speaking coach. Null after two months. */
export async function getLastExamWeakPoints(userId: string): Promise<{ title: string; weakPoints: string[] } | null> {
  const { exams } = schema;
  const [exam] = await getDb()
    .select({ title: exams.title, takenOn: exams.takenOn, weakPoints: exams.weakPoints })
    .from(exams)
    // An exam dated in the future by mistake must not hide the real last one.
    .where(and(eq(exams.userId, userId), lte(exams.takenOn, studyDayKey(new Date()))))
    .orderBy(desc(exams.takenOn), desc(exams.createdAt))
    .limit(1);
  if (!exam || exam.weakPoints.length === 0) return null;
  if (Date.now() - Date.parse(exam.takenOn) > 60 * 86_400_000) return null;
  return { title: exam.title, weakPoints: exam.weakPoints.slice(0, 3) };
}
