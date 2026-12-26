import "server-only";
import { and, asc, eq, gte } from "drizzle-orm";
import { courseCardKey, getCurrentCourseId } from "@/lib/courses/store";
import { getDb, schema } from "@/lib/db";
import { NEW_CARD_STATE } from "@/lib/fsrs/daily-limit";
import { orderNewCards, type NewCardFacts } from "@/lib/fsrs/new-card-order";
import { baseItemType } from "@/lib/fsrs/siblings";
import { knownLevel } from "@/lib/levels";
import type { FsrsCardDto } from "@/lib/types/domain";

/** Puts the new cards among `cards` in the order they should start. Reviews keep their order. */
export async function putNewCardsInOrder(
  userId: string,
  cards: FsrsCardDto[],
  { dayStart, lessonId, courseId }: { dayStart: Date; lessonId?: string; courseId?: string },
): Promise<FsrsCardDto[]> {
  const fresh = cards.filter((card) => card.state === NEW_CARD_STATE);
  if (fresh.length < 2) return cards;

  const db = getDb();
  const { courseLessons, courses, fsrsCards, grammarNotes, lessonItems, reviewLogs, userProfile, vocabItems } = schema;
  const [links, words, rules, profiles, started, firstCourseId] = await Promise.all([
    db
      .select({
        itemType: lessonItems.itemType,
        itemId: lessonItems.itemId,
        courseId: courseLessons.courseId,
        lessonPosition: courseLessons.position,
      })
      .from(lessonItems)
      .innerJoin(courseLessons, eq(courseLessons.id, lessonItems.lessonId))
      .innerJoin(courses, eq(courses.id, courseLessons.courseId))
      .where(
        and(
          eq(lessonItems.userId, userId),
          // Reviewing one lesson or course: its own lesson order counts, not another course's.
          lessonId ? eq(courseLessons.id, lessonId) : undefined,
          courseId ? eq(courses.id, courseId) : undefined,
        ),
      )
      // A word in several lessons counts for the first one of the oldest course. Never by last
      // use: that changes during the day, and today's started cards would move between courses.
      .orderBy(asc(courses.createdAt), asc(courses.id), asc(courseLessons.position)),
    db
      .select({ id: vocabItems.id, cefrLevel: vocabItems.cefrLevel, type: vocabItems.type })
      .from(vocabItems)
      .where(eq(vocabItems.userId, userId)),
    db
      .select({ id: grammarNotes.id, cefrLevel: grammarNotes.cefrLevel })
      .from(grammarNotes)
      .where(eq(grammarNotes.userId, userId)),
    db
      .select({ cefrBySkill: userProfile.cefrBySkill })
      .from(userProfile)
      .where(eq(userProfile.userId, userId))
      .limit(1),
    db
      .select({ itemType: fsrsCards.itemType, itemId: fsrsCards.itemId })
      .from(reviewLogs)
      .innerJoin(fsrsCards, eq(fsrsCards.id, reviewLogs.cardId))
      .where(
        and(
          eq(reviewLogs.userId, userId),
          eq(reviewLogs.state, NEW_CARD_STATE),
          gte(reviewLogs.reviewedAt, dayStart),
        ),
      ),
    lessonId || courseId ? null : getCurrentCourseId(userId),
  ]);

  const learnerLevel = knownLevel(profiles[0]?.cefrBySkill);
  const courseOf = new Map<string, NewCardFacts["course"]>();
  for (const { itemType, itemId, courseId, lessonPosition } of links) {
    const key = courseCardKey(itemType, itemId);
    if (!courseOf.has(key)) courseOf.set(key, { id: courseId, lessonPosition });
  }
  const keyOf = (card: Pick<FsrsCardDto, "itemType" | "itemId">) =>
    courseCardKey(baseItemType(card.itemType), card.itemId);
  const startedToday = new Map<string, number>();
  for (const card of started) {
    const course = courseOf.get(keyOf(card));
    if (course) startedToday.set(course.id, (startedToday.get(course.id) ?? 0) + 1);
  }
  const levelOf = new Map([
    ...words.map(
      ({ id, cefrLevel, type }) =>
        // The learner's own mistake is always worth fixing now.
        [courseCardKey("vocab", id), type === "correction" ? learnerLevel : cefrLevel] as const,
    ),
    ...rules.map(({ id, cefrLevel }) => [courseCardKey("grammar", id), cefrLevel] as const),
  ]);

  const ordered = orderNewCards(
    fresh,
    (card) => {
      const key = keyOf(card);
      return { course: courseOf.get(key) ?? null, cefrLevel: levelOf.get(key) ?? null };
    },
    { learnerLevel, startedToday, firstCourseId },
  );
  return [...cards.filter((card) => card.state !== NEW_CARD_STATE), ...ordered];
}
