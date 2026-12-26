import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { courseCardKey } from "@/lib/courses/store";
import { getDb, schema } from "@/lib/db";
import { NEW_CARD_STATE } from "@/lib/fsrs/daily-limit";
import { orderNewCards, type NewCardFacts } from "@/lib/fsrs/new-card-order";
import { baseItemType } from "@/lib/fsrs/siblings";
import { DEFAULT_CEFR_BY_SKILL, computeOverallCefr } from "@/lib/levels";
import type { FsrsCardDto } from "@/lib/types/domain";

/** Puts the new cards among `cards` in the order they should start. Reviews keep their order. */
export async function putNewCardsInOrder(
  userId: string,
  cards: FsrsCardDto[],
  startedToday: number,
): Promise<FsrsCardDto[]> {
  const fresh = cards.filter((card) => card.state === NEW_CARD_STATE);
  if (fresh.length < 2) return cards;

  const db = getDb();
  const { courseLessons, courses, grammarNotes, lessonItems, userProfile, vocabItems } = schema;
  const [links, words, rules, profiles] = await Promise.all([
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
      .where(eq(lessonItems.userId, userId))
      // A word in several lessons counts for the first one of the course used last.
      .orderBy(desc(courses.updatedAt), asc(courses.id), asc(courseLessons.position)),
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
  ]);

  const learnerLevel = computeOverallCefr(profiles[0]?.cefrBySkill ?? DEFAULT_CEFR_BY_SKILL);
  const courseOf = new Map<string, NewCardFacts["course"]>();
  for (const { itemType, itemId, courseId, lessonPosition } of links) {
    const key = courseCardKey(itemType, itemId);
    if (!courseOf.has(key)) courseOf.set(key, { id: courseId, lessonPosition });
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
      const key = courseCardKey(baseItemType(card.itemType), card.itemId);
      return { course: courseOf.get(key) ?? null, cefrLevel: levelOf.get(key) ?? null };
    },
    { learnerLevel, startedToday },
  );
  return [...cards.filter((card) => card.state !== NEW_CARD_STATE), ...ordered];
}
