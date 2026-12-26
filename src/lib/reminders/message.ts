/** Average seconds to flip and rate one card (same estimate as the Today page). */
const SECONDS_PER_CARD = 8;

export interface ReminderFacts {
  dueCards: number;
  reviewedToday: number;
  streak: number;
  /** Whether today already counts toward the streak: a conversation does too, not only reviews. */
  studiedToday: boolean;
}

export interface ReminderMessage {
  title: string;
  body: string;
  /** Page the notification opens. */
  url: string;
}

/**
 * Picks the reminder text, or null when no cards are due: with nothing to review there is
 * nothing worth interrupting the learner for.
 */
export function buildReminderMessage(facts: ReminderFacts): ReminderMessage | null {
  const { dueCards, reviewedToday, streak, studiedToday } = facts;
  const streakAtRisk = streak > 0 && !studiedToday;

  if (dueCards <= 0) return null;

  const minutes = Math.max(1, Math.ceil((dueCards * SECONDS_PER_CARD) / 60));
  const cards = `${dueCards} ${dueCards === 1 ? "card" : "cards"}`;
  const title = reviewedToday > 0 ? `${cards} still due today` : `${cards} waiting for you`;
  const nudge = streakAtRisk
    ? `Keep your ${streak}-day streak going.`
    : "Review them before you forget.";
  return { title, body: `About ${minutes} min. ${nudge}`, url: "/vault" };
}
