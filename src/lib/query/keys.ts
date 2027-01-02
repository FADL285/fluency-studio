/**
 * One place for every client query key, so reads and invalidations always agree.
 * The first segment is the "root" used for invalidation and persistence decisions.
 */
export const queryKeys = {
  /** Profile + daily plan, served together by /api/me. */
  me: () => ["me"] as const,
  vocab: (filters: Record<string, string>) => ["vocab", filters] as const,
  /** Every saved word's normalized form, from /api/vocab/terms. */
  savedTerms: () => ["saved-terms"] as const,
  grammar: (filters: Record<string, string>) => ["grammar", filters] as const,
  /** The lessons of one Learn track with the learner's progress, from /api/curriculum. */
  curriculum: (track: string) => ["curriculum", track] as const,
  /** Goal minutes, streak, history and forecast from /api/progress. */
  progress: () => ["progress"] as const,
  /** Today's lesson and words for the speaking coach, from /api/speaking/plan. */
  speakingPlan: (conversationId?: string) =>
    conversationId ? (["speaking-plan", conversationId] as const) : (["speaking-plan"] as const),
  /** Exams and level tests from /api/exams. */
  exams: () => ["exams"] as const,
  /** One exam with its retakes, from /api/exams/[examId]. */
  exam: (examId: string) => ["exams", examId] as const,
  /** The AI Tutor's chats and the newest one's messages, from /api/assistant. */
  tutorChats: () => ["tutor-chats"] as const,
  /** Daily reminder settings from /api/reminders (not persisted: depends on this device). */
  reminders: () => ["reminders"] as const,
};

/** Query roots kept in IndexedDB so the next app open can draw them instantly. */
export const PERSISTED_QUERY_ROOTS: ReadonlySet<string> = new Set([
  "me",
  "vocab",
  "grammar",
  "progress",
  "saved-terms",
]);

/** Roots whose data changes when the learner saves, reviews or deletes study items. */
export const STUDY_DATA_ROOTS = ["me", "vocab", "grammar", "progress", "speaking-plan", "saved-terms", "exams"] as const;
