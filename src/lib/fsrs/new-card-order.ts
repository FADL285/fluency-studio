import { CEFR_LEVELS } from "@/lib/levels";
import type { CefrLevel } from "@/lib/types/domain";

/**
 * Which new cards start first when more are waiting than a day allows.
 *
 * Words from the learner's own courses come first, at any level, in lesson order. Courses
 * take turns, so each gets an equal share of the day while it has cards waiting. Everything
 * saved outside a course follows, closest to the learner's level first. Nothing is dropped:
 * a word that is too hard only waits longer.
 */
export interface NewCardFacts {
  /** The course the word or rule belongs to, if any. */
  course: { id: string; lessonPosition: number } | null;
  /** Null when unknown. */
  cefrLevel: CefrLevel | null;
}

/** Lower is a better fit: the learner's level, one above, then easier, then much harder. */
function levelDistance(level: CefrLevel | null, learnerLevel: CefrLevel): number {
  if (!level) return 1;
  const gap = CEFR_LEVELS.indexOf(level) - CEFR_LEVELS.indexOf(learnerLevel);
  if (gap >= 2) return CEFR_LEVELS.length + gap;
  return gap >= 0 ? gap : 1 - gap;
}

/** Takes one from each list in turn until all are empty. */
function takeTurns<T>(lists: T[][]): T[] {
  const longest = Math.max(0, ...lists.map((list) => list.length));
  return Array.from({ length: longest }, (_, i) => lists.flatMap((list) => list.slice(i, i + 1))).flat();
}

/**
 * Orders new cards (given by due date, which decides between equals). `startedToday` lets
 * the next course take its turn when the queue is loaded again in the middle of a day.
 */
export function orderNewCards<T>(
  cards: T[],
  factsOf: (card: T) => NewCardFacts,
  { learnerLevel, startedToday = 0 }: { learnerLevel: CefrLevel; startedToday?: number },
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
  // By id, so the turns stay the same while cards leave the queue.
  const courses = [...byCourse.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, list]) => list.sort((a, b) => a.position - b.position).map(({ card }) => card));
  const next = courses.length > 0 ? startedToday % courses.length : 0;
  return [
    ...takeTurns([...courses.slice(next), ...courses.slice(0, next)]),
    ...outside.sort((a, b) => a.distance - b.distance).map(({ card }) => card),
  ];
}
