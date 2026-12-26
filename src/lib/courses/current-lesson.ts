/** One lesson as the choice of today's lesson sees it. */
export interface LessonStanding {
  id: string;
  courseId: string;
  position: number;
  /** Words and rules in the lesson. */
  itemCount: number;
  /** Items the learner hasn't started yet, or started today. */
  openCount: number;
  updatedAt: Date;
}

/**
 * The lesson whose turn it is today.
 *
 * In each course that is the first lesson with something the learner hasn't started. Items
 * started today still count, so finishing a lesson in the morning doesn't swap it for the next
 * one before the learner has spoken about it. Courses take turns by day, so each gets an equal
 * share. When everything has been started, it is the lesson used last.
 */
export function pickCurrentLesson<Lesson extends LessonStanding>(
  lessons: Lesson[],
  dayNumber: number,
): Lesson | null {
  const firstOpen = new Map<string, Lesson>();
  for (const lesson of [...lessons].sort((a, b) => a.position - b.position)) {
    if (lesson.openCount > 0 && !firstOpen.has(lesson.courseId)) firstOpen.set(lesson.courseId, lesson);
  }
  // By id, so the turns don't change when a course is edited.
  const turns = [...firstOpen.values()].sort((a, b) => (a.courseId < b.courseId ? -1 : 1));
  if (turns.length > 0) return turns[dayNumber % turns.length];

  const byLastUse = [...lessons].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  return byLastUse.find((lesson) => lesson.itemCount > 0) ?? byLastUse[0] ?? null;
}
