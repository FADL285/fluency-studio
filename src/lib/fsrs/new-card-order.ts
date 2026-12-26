import { CEFR_LEVELS } from "@/lib/levels";
import type { CefrLevel } from "@/lib/types/domain";

/**
 * Which new cards start first when more are waiting than a day allows.
 *
 * Words from the learner's own courses come first, at any level, in lesson order. Courses
 * take turns, starting with the course of today's lesson, so each gets an equal share of the
 * day while it has cards waiting. Everything
 * saved outside a course follows, closest to the learner's level first (by due date while
 * the level is unknown). Nothing is dropped:
 * a word that is too hard only waits longer.
 */
export interface NewCardFacts {
  /** The course the word or rule belongs to, if any. */
  course: { id: string; lessonPosition: number } | null;
  /** Null when unknown. */
  cefrLevel: CefrLevel | null;
}

/** Lower is a better fit: the learner's level, one above, then easier, then much harder. */
function levelDistance(level: CefrLevel | null, learnerLevel: CefrLevel | null): number {
  if (!learnerLevel) return 0;
  if (!level) return 1;
  const gap = CEFR_LEVELS.indexOf(level) - CEFR_LEVELS.indexOf(learnerLevel);
  if (gap >= 2) return CEFR_LEVELS.length + gap;
  return gap >= 0 ? gap : 1 - gap;
}

/** Gives each place to the course that started the fewest cards today, so shares stay equal. */
function shareEqually<T>(
  courses: { id: string; cards: T[] }[],
  startedToday: ReadonlyMap<string, number>,
  firstCourseId: string | null,
): T[] {
  // Ties go to the course of today's lesson, then by id, so they always go the same way.
  const waiting = courses
    .toSorted((a, b) => {
      if (a.id === firstCourseId) return -1;
      if (b.id === firstCourseId) return 1;
      return a.id < b.id ? -1 : 1;
    })
    .map(({ id, cards }) => ({ cards, next: 0, places: startedToday.get(id) ?? 0 }));
  const shared: T[] = [];
  for (;;) {
    const open = waiting.filter(({ cards, next }) => next < cards.length);
    if (open.length === 0) return shared;
    const turn = open.reduce((fewest, course) => (course.places < fewest.places ? course : fewest));
    shared.push(turn.cards[turn.next]);
    turn.next += 1;
    turn.places += 1;
  }
}

/**
 * Orders new cards (given by due date, which decides between equals). `startedToday` counts
 * the new cards each course already started today, so the shares hold when the queue is
 * loaded again or the learner reviewed one lesson on its own. `firstCourseId` is the course
 * of today's lesson, so a small daily limit still reaches the lesson that Today shows.
 */
export function orderNewCards<T>(
  cards: T[],
  factsOf: (card: T) => NewCardFacts,
  {
    learnerLevel,
    startedToday = new Map(),
    firstCourseId = null,
  }: {
    learnerLevel: CefrLevel | null;
    startedToday?: ReadonlyMap<string, number>;
    firstCourseId?: string | null;
  },
): T[] {
  const byCourse = new Map<string, { card: T; position: number }[]>();
  const outside: { card: T; distance: number }[] = [];
  for (const card of cards) {
    const { course, cefrLevel } = factsOf(card);
    if (!course) {
      outside.push({ card, distance: levelDistance(cefrLevel, learnerLevel) });
      continue;
    }
    const list = byCourse.get(course.id) ?? [];
    list.push({ card, position: course.lessonPosition });
    byCourse.set(course.id, list);
  }
  const courses = [...byCourse].map(([id, list]) => ({
    id,
    cards: list.toSorted((a, b) => a.position - b.position).map(({ card }) => card),
  }));
  return [
    ...shareEqually(courses, startedToday, firstCourseId),
    ...outside.toSorted((a, b) => a.distance - b.distance).map(({ card }) => card),
  ];
}
