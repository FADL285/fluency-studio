/**
 * A realistic, deterministic study history for one learner: ~8 weeks of reviews with a few
 * missed days, a 9-day current streak, a mix of new/learning/young/long-term cards and one course.
 */

const DAY_MS = 86_400_000;

/** Small seeded PRNG so every run builds the same history. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FixtureCard {
  id: string;
  userId: string;
  itemType: "vocab" | "grammar";
  itemId: string;
  state: number;
  due: Date;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  lastReview: Date | null;
}

export interface FixtureLog {
  id: string;
  cardId: string;
  userId: string;
  rating: number;
  state: number;
  due: Date;
  stability: number;
  difficulty: number;
  durationMs: number | null;
  reviewedAt: Date;
}

export interface StudyHistory {
  cards: FixtureCard[];
  logs: FixtureLog[];
  /** Days (offset back from today, 0 = today) with no reviews. */
  missedOffsets: number[];
}

/** Builds the history relative to `now` (expected around 20:30 Cairo time). */
export function buildStudyHistory(userId: string, now: Date): StudyHistory {
  const rand = mulberry32(285);
  const cards: FixtureCard[] = [];
  const total = 140;
  for (let i = 0; i < total; i += 1) {
    const itemType = i % 7 === 0 ? "grammar" : "vocab";
    // 0-17 new, 18-31 learning, 32-89 young review, 90-139 long-term review.
    const state = i < 18 ? 0 : i < 32 ? (i % 5 === 0 ? 3 : 1) : 2;
    const stability = state === 0 ? 0 : i < 32 ? 0.8 + rand() : i < 90 ? 2 + rand() * 16 : 22 + rand() * 60;
    // Spread due dates: new cards due now, a few overdue, the rest over the next ~10 days.
    let dueOffsetDays: number;
    if (state === 0) dueOffsetDays = -0.05;
    else if (i < 40) dueOffsetDays = -rand() * 2;
    else dueOffsetDays = rand() * (i < 90 ? 8 : 30);
    cards.push({
      id: `card-${i}`,
      userId,
      itemType,
      itemId: `item-${i}`,
      state,
      due: new Date(now.getTime() + dueOffsetDays * DAY_MS),
      stability,
      difficulty: 3 + rand() * 5,
      scheduledDays: state === 2 ? Math.max(1, Math.round(stability * 0.9)) : 0,
      reps: state === 0 ? 0 : 2 + Math.floor(rand() * 8),
      lapses: Math.floor(rand() * 2),
      lastReview: state === 0 ? null : new Date(now.getTime() - rand() * 10 * DAY_MS),
    });
  }

  const missedOffsets = [9, 13, 14, 22, 30, 31, 32, 41, 47];
  const logs: FixtureLog[] = [];
  let logId = 0;
  for (let offset = 56; offset >= 0; offset -= 1) {
    if (missedOffsets.includes(offset)) continue;
    // Today: a short session this morning (goal not yet met).
    const reviews = offset === 0 ? 34 : 15 + Math.floor(rand() * 45);
    const sessionStart = now.getTime() - offset * DAY_MS - (offset === 0 ? 11 : 2 + rand() * 6) * 3_600_000;
    for (let r = 0; r < reviews; r += 1) {
      const card = cards[18 + Math.floor(rand() * (total - 18))];
      const roll = rand();
      const rating = roll < 0.09 ? 1 : roll < 0.2 ? 2 : roll < 0.93 ? 3 : 4;
      logs.push({
        id: `log-${logId++}`,
        cardId: card.id,
        userId,
        rating,
        state: rand() < 0.15 ? 0 : 2,
        due: card.due,
        stability: card.stability,
        difficulty: card.difficulty,
        // Older offline-synced reviews have no duration.
        durationMs: offset > 50 ? null : Math.round(6_000 + rand() * 18_000),
        reviewedAt: new Date(sessionStart + r * 9_000),
      });
    }
  }
  return { cards, logs, missedOffsets };
}
