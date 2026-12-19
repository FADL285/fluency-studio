/**
 * One place for every client query key, so reads and invalidations always agree.
 * The first segment is the "root" used for invalidation and persistence decisions.
 */
export const queryKeys = {
  /** Profile + daily plan, served together by /api/me. */
  me: () => ["me"] as const,
  vocab: (filters: Record<string, string>) => ["vocab", filters] as const,
  grammar: (filters: Record<string, string>) => ["grammar", filters] as const,
};

/** Query roots kept in IndexedDB so the next app open can draw them instantly. */
export const PERSISTED_QUERY_ROOTS: ReadonlySet<string> = new Set([
  "me",
  "vocab",
  "grammar",
]);

/** Roots whose data changes when the learner saves, reviews or deletes study items. */
export const STUDY_DATA_ROOTS = ["me", "vocab", "grammar"] as const;
