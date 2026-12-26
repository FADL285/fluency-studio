import {
  DefaultScheduler,
  Rating,
  State,
  type DefaultSchedulerCard,
  type Grade,
} from "ts-fsrs";
import type {
  FsrsCardDto,
  FsrsItemType,
  FsrsRatingKey,
} from "@/lib/types/domain";

type Fsrs6Scheduler = DefaultScheduler<"FSRS-6">;
type Fsrs6Card = DefaultSchedulerCard<"FSRS-6">;
type ScheduleStatus = Fsrs6Card["scheduleStatus"];

const RATING_TO_GRADE: Record<FsrsRatingKey, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

const GRADE_TO_RATING: Record<number, FsrsRatingKey> = {
  [Rating.Again]: "again",
  [Rating.Hard]: "hard",
  [Rating.Good]: "good",
  [Rating.Easy]: "easy",
};

const STATE_TO_STATUS: Record<number, ScheduleStatus> = {
  [State.New]: "new",
  [State.Learning]: "learning",
  [State.Review]: "review",
  [State.Relearning]: "learning",
};

let schedulerPromise: Promise<Fsrs6Scheduler> | null = null;

async function getScheduler(): Promise<Fsrs6Scheduler> {
  if (!schedulerPromise) {
    schedulerPromise = DefaultScheduler({
      version: "FSRS-6",
      enableShortTerm: true,
    });
  }
  return schedulerPromise;
}

function computeElapsedDays(lastReviewIso: string | null, now: Date): number {
  if (!lastReviewIso) return 0;
  const lastMs = new Date(lastReviewIso).getTime();
  if (Number.isNaN(lastMs)) return 0;
  return Math.max(0, Math.round((now.getTime() - lastMs) / 86_400_000));
}

function toScheduleStatus(state: number): ScheduleStatus {
  return STATE_TO_STATUS[state] ?? "new";
}

/** The scheduler's learning steps ("1m", then "10m"), and its single relearning step ("10m"). */
export const FIRST_STEP_MS = 60_000;
const SECOND_STEP_MS = 10 * 60_000;
export const RELEARNING_STEP_MS = 10 * 60_000;

function waitOf(card: Pick<FsrsCardDto, "due" | "lastReview">): number {
  return card.lastReview ? new Date(card.due).getTime() - new Date(card.lastReview).getTime() : 0;
}

/**
 * Whether the answer behind the card's current schedule was Again, so the learner should try it
 * again in this session. Read from the wait it was given: Hard and Good on a step wait longer.
 */
export function wasJustForgotten(card: Pick<FsrsCardDto, "state" | "due" | "lastReview">): boolean {
  if (!card.lastReview) return false;
  if (card.state === State.Learning) return waitOf(card) <= FIRST_STEP_MS;
  return card.state === State.Relearning && waitOf(card) <= RELEARNING_STEP_MS;
}

/**
 * Which learning step a card is on. The step isn't stored, but the wait it gave is: the first
 * step (after Again or Hard) waits less than the second one. Relearning has a single step.
 * Hard on the second step waits as little as on the first, so it counts as the first: that
 * card gets one more ten-minute step than ts-fsrs would give it.
 */
function learningStepOf(card: Pick<FsrsCardDto, "due" | "lastReview">): number {
  return waitOf(card) >= SECOND_STEP_MS ? 1 : 0;
}

function toFsrs6Card(card: FsrsCardDto): Fsrs6Card {
  const scheduleStatus = toScheduleStatus(card.state);
  const learningStep = card.state === State.Learning ? learningStepOf(card) : 0;

  return {
    cardId: card.id,
    state: card.state as Fsrs6Card["state"],
    scheduleStatus,
    dueAt: new Date(card.due),
    lastReviewAt: card.lastReview ? new Date(card.lastReview) : null,
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    scheduledDays: card.scheduledDays,
    learningStep,
  };
}

function fromFsrs6Card(
  next: Fsrs6Card,
  base: Pick<FsrsCardDto, "id" | "userId" | "itemType" | "itemId">,
  elapsedDays: number,
): FsrsCardDto {
  return {
    id: base.id,
    userId: base.userId,
    itemType: base.itemType,
    itemId: base.itemId,
    state: next.state,
    due: next.dueAt.toISOString(),
    stability: next.stability,
    difficulty: next.difficulty,
    elapsedDays,
    scheduledDays: Math.round(next.scheduledDays),
    reps: next.reps,
    lapses: next.lapses,
    lastReview: next.lastReviewAt ? next.lastReviewAt.toISOString() : null,
  };
}

/**
 * Formats the interval between `now` and `dueAt` into a concise UI label (e.g., "1m", "10m", "4d", "2mo").
 */
function formatIntervalLabel(dueAt: Date, now: Date): string {
  const diffMs = Math.max(0, dueAt.getTime() - now.getTime());
  const diffMins = Math.round(diffMs / 60_000);
  if (diffMins < 1) return "<1m";
  if (diffMins < 60) return `${diffMins}m`;

  const diffHours = Math.round(diffMs / 3_600_000);
  if (diffHours < 24) return `${diffHours}h`;

  const diffDays = Math.max(1, Math.round(diffMs / 86_400_000));
  if (diffDays < 30) return `${diffDays}d`;

  const diffMonths = Math.round(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo`;

  const diffYears = Math.round((diffDays / 365) * 10) / 10;
  return `${diffYears}y`;
}

export interface CreateInitialCardInput {
  id: string;
  userId: string;
  itemType: FsrsItemType;
  itemId: string;
  now?: Date;
}

/**
 * Creates a brand-new FSRS-6 card in New state (`state: 0, reps: 0, lapses: 0`).
 */
export async function createInitialFsrsCard({
  id,
  userId,
  itemType,
  itemId,
  now = new Date(),
}: CreateInitialCardInput): Promise<FsrsCardDto> {
  const scheduler = await getScheduler();
  const initial = scheduler.newCard({ now, cardId: id });

  return {
    id,
    userId,
    itemType,
    itemId,
    state: initial.state,
    due: initial.dueAt.toISOString(),
    stability: initial.stability,
    difficulty: initial.difficulty,
    elapsedDays: 0,
    scheduledDays: Math.round(initial.scheduledDays),
    reps: initial.reps,
    lapses: initial.lapses,
    lastReview: null,
  };
}

/**
 * Previews human-readable next review intervals for all four FSRS ratings.
 */
export async function previewReviewIntervals(
  card: FsrsCardDto,
  now: Date = new Date(),
): Promise<Record<FsrsRatingKey, string>> {
  const scheduler = await getScheduler();
  const preview = scheduler.preview({
    card: toFsrs6Card(card),
    now,
  });

  const result: Record<FsrsRatingKey, string> = {
    again: "1m",
    hard: "6m",
    good: "10m",
    easy: "4d",
  };

  for (const item of preview) {
    const key = GRADE_TO_RATING[item.grade];
    if (key) {
      result[key] = formatIntervalLabel(item.card.dueAt, now);
    }
  }

  return result;
}

export interface ReviewFsrsCardResult {
  nextCard: FsrsCardDto;
  revlog: {
    rating: number;
    state: number;
    due: string;
    stability: number;
    difficulty: number;
    elapsedDays: number;
    scheduledDays: number;
    reviewedAt: string;
  };
}

/**
 * Applies an FSRS-6 rating to a card and returns the updated card state + revlog record.
 */
export async function reviewFsrsCard(
  card: FsrsCardDto,
  rating: FsrsRatingKey,
  now: Date = new Date(),
): Promise<ReviewFsrsCardResult> {
  const scheduler = await getScheduler();
  const grade = RATING_TO_GRADE[rating];
  const elapsedDays = computeElapsedDays(card.lastReview, now);

  const outcome = scheduler.review({
    card: toFsrs6Card(card),
    now,
    grade,
  });

  const nextCard = fromFsrs6Card(outcome.card, card, elapsedDays);

  return {
    nextCard,
    revlog: {
      rating: outcome.revlog.rating,
      state: outcome.revlog.state,
      due: outcome.revlog.dueAt.toISOString(),
      stability: outcome.revlog.stability,
      difficulty: outcome.revlog.difficulty,
      elapsedDays,
      scheduledDays: Math.round(outcome.revlog.scheduledDays),
      reviewedAt: outcome.revlog.reviewTime.toISOString(),
    },
  };
}

/**
 * Pulls a far-future card closer when a learner repeatedly looks up or struggles with the term,
 * without mutating `reps`, `lapses`, or pushing overdue cards further out. A card on a learning
 * step is due within minutes anyway, and its wait says which step it is on, so it is left alone.
 */
export async function applyStruggleBoost(
  card: FsrsCardDto,
  now: Date = new Date(),
): Promise<FsrsCardDto> {
  const currentDueMs = new Date(card.due).getTime();
  const nowMs = now.getTime();

  if (Number.isNaN(currentDueMs) || currentDueMs <= nowMs || card.state === State.Learning) {
    return { ...card };
  }

  const remainingMs = currentDueMs - nowMs;
  // Pull future due date to 40% of remaining interval (strictly <= 50% and >= now).
  const boostedRemainingMs = Math.floor(remainingMs * 0.4);
  const boostedDueMs = Math.min(currentDueMs - 1, nowMs + boostedRemainingMs);

  return {
    ...card,
    due: new Date(Math.max(nowMs, boostedDueMs)).toISOString(),
  };
}
