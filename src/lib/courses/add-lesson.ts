import "server-only";
import { type SQL, and, asc, eq, notExists, sql } from "drizzle-orm";
import { isSameGrammarTopic } from "@/lib/courses/dedup";
import { annotatePreview, importForUser } from "@/lib/courses/import";
import { CourseNotFoundError, findLesson } from "@/lib/courses/store";
import type { ImportedGrammar, ImportedWord, SessionImportResult } from "@/lib/courses/types";
import { getDb, schema } from "@/lib/db";

const { users, courses, courseLessons } = schema;

/** Titles match whatever their letter case and spacing. */
function sameTitle(column: typeof courses.title | typeof courseLessons.title, title: string): SQL {
  const key = (value: unknown) => sql`lower(regexp_replace(btrim(${value}), '\\s+', ' ', 'g'))`;
  return sql`${key(column)} = ${key(title)}`;
}

/**
 * Makes "create it if it isn't there" safe for assistants, which retry calls and send several
 * at once: in a batch (one transaction), the next statement waits until any other batch
 * holding this lock has committed, and then sees what it created.
 */
function lockLearner(userId: string) {
  return getDb().select({ id: users.id }).from(users).where(eq(users.id, userId)).for("no key update");
}

const now = () => sql<Date>`(now() at time zone 'utc')`;

/** The oldest one when several share the title, so that a repeated call always finds the same. */
async function findCourse(userId: string, by: { id: string } | { title: string }) {
  const [course] = await getDb()
    .select({ id: courses.id, title: courses.title })
    .from(courses)
    .where(and(eq(courses.userId, userId), "id" in by ? eq(courses.id, by.id) : sameTitle(courses.title, by.title)))
    .orderBy(asc(courses.createdAt))
    .limit(1);
  return course;
}

async function createCourseOnce(userId: string, title: string, provider?: string): Promise<boolean> {
  const db = getDb();
  const same = db
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.userId, userId), sameTitle(courses.title, title)));
  const [, created] = await db.batch([
    lockLearner(userId),
    db
      .insert(courses)
      .select((qb) =>
        qb
          .select({
            id: sql<string>`${crypto.randomUUID()}`.as("id"),
            userId: users.id,
            title: sql<string>`${title}`.as("title"),
            provider: sql<string | null>`${provider || null}::text`.as("provider"),
            createdAt: now().as("created_at"),
            updatedAt: now().as("updated_at"),
          })
          .from(users)
          .where(and(eq(users.id, userId), notExists(same))),
      )
      .returning({ id: courses.id }),
  ]);
  return created.length > 0;
}

/** The lesson with this title in the course, created at the end of the course when it has none. */
async function findOrCreateLesson(userId: string, courseId: string, title: string) {
  const db = getDb();
  const sameLesson = and(
    eq(courseLessons.courseId, courseId),
    eq(courseLessons.userId, userId),
    sameTitle(courseLessons.title, title),
  );
  const [, created, found] = await db.batch([
    lockLearner(userId),
    db
      .insert(courseLessons)
      .select((qb) =>
        qb
          .select({
            id: sql<string>`${crypto.randomUUID()}`.as("id"),
            courseId: courses.id,
            userId: courses.userId,
            title: sql<string>`${title}`.as("title"),
            position: sql<number>`(
              select coalesce(max(l.position), 0) + 1 from course_lessons l where l.course_id = ${courseId}
            )`.as("position"),
            createdAt: now().as("created_at"),
            updatedAt: now().as("updated_at"),
          })
          .from(courses)
          .where(
            and(
              eq(courses.id, courseId),
              eq(courses.userId, userId),
              notExists(db.select({ id: courseLessons.id }).from(courseLessons).where(sameLesson)),
            ),
          ),
      )
      .returning({ id: courseLessons.id }),
    db
      .select({ id: courseLessons.id, title: courseLessons.title })
      .from(courseLessons)
      .where(sameLesson)
      .orderBy(asc(courseLessons.createdAt))
      .limit(1),
  ]);
  return found[0] ? { ...found[0], created: created.length > 0 } : null;
}

interface AddLessonInput {
  /** This exact course or lesson, whatever the titles say. For courses or lessons that share a title. */
  courseId?: string;
  lessonId?: string;
  courseTitle: string;
  /** Create the course when the learner has none with this title. */
  createCourse?: boolean;
  provider?: string;
  lessonTitle: string;
  sourceUrl?: string;
  words: ImportedWord[];
  grammar: ImportedGrammar[];
}

interface AddLessonResult {
  course: { id: string; title: string; created: boolean };
  lesson: { id: string; title: string; created: boolean };
  saved: SessionImportResult;
}

/**
 * Saves a whole lesson into a course found by its title. Calling it again with the same titles
 * adds to the same lesson, and what the learner already has is linked, never duplicated, so a
 * repeated call changes nothing. Null when no course has the title and none may be created.
 * Throws CourseNotFoundError when `courseId` or `lessonId` is given and no longer exists.
 */
export async function addLessonForUser(
  userId: string,
  input: AddLessonInput,
  options: Pick<NonNullable<Parameters<typeof importForUser>[2]>, "onSaved"> = {},
): Promise<AddLessonResult | null> {
  const exactLesson = input.lessonId ? await findLesson(userId, input.lessonId) : null;
  const courseId = exactLesson?.courseId ?? input.courseId;
  if (input.courseId && courseId !== input.courseId) throw new CourseNotFoundError("lesson");

  let course = await findCourse(userId, courseId ? { id: courseId } : { title: input.courseTitle });
  if (!course && courseId) throw new CourseNotFoundError("course");
  let courseCreated = false;
  if (!course && input.createCourse) {
    courseCreated = await createCourseOnce(userId, input.courseTitle, input.provider);
    course = await findCourse(userId, { title: input.courseTitle });
  }
  if (!course) return null;

  const lesson = exactLesson
    ? { id: exactLesson.id, title: exactLesson.title, created: false }
    : await findOrCreateLesson(userId, course.id, input.lessonTitle);
  // The course was deleted a moment ago.
  if (!lesson) return null;

  const grammar = input.grammar.filter(
    (rule, index, all) => !all.slice(0, index).some((other) => isSameGrammarTopic(other.title, rule.title)),
  );
  const known = await annotatePreview(userId, {
    isLessonMaterial: true,
    sessionTitle: lesson.title,
    words: input.words,
    grammar,
  });
  const saved = await importForUser(
    userId,
    {
      title: lesson.title,
      destination: { type: "course", courseId: course.id, lessonId: lesson.id },
      sourceUrl: input.sourceUrl,
      words: known.words,
      grammar: known.grammar,
    },
    { ...options, repeatable: true },
  );
  return { course: { ...course, created: courseCreated }, lesson, saved };
}
