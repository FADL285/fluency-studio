import type { CourseProgress, ForecastDay, ProgressDay, ProgressResponse } from "./types";

/** Days of history drawn on the progress page (12 weeks). */
export const HISTORY_DAYS = 84;
/** Days of upcoming reviews shown in the forecast. */
export const FORECAST_DAYS = 7;
/** Recent window used for the recall rate. */
export const RETENTION_DAYS = 30;
/** A card counts as "remembered long term" once FSRS stability reaches 21 days. */
export const MATURE_STABILITY_DAYS = 21;

/** FSRS card states as stored in fsrs_cards.state. */
export const CARD_STATE = { new: 0, learning: 1, review: 2, relearning: 3 } as const;

/** Moves a YYYY-MM-DD key by whole days without any time zone drift. */
export function shiftDayKey(dayKey: string, deltaDays: number): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

export interface DayAggregate {
  day: string;
  reviews: number;
  /** Summed (capped) study time in milliseconds, of every kind. */
  ms: number;
  /** The part of `ms` spent speaking, and the part spent listening in Media. */
  speakingMs?: number;
  listeningMs?: number;
  /** The part spent on lesson quizzes. */
  quizMs?: number;
}

export interface CardAggregate {
  state: number;
  mature: boolean;
  count: number;
}

export interface ProgressInputs {
  timeZone: string;
  todayKey: string;
  goalMinutes: number;
  streak: number;
  days: DayAggregate[];
  due: Array<{ day: string; due: number }>;
  retention: { remembered: number; total: number };
  cards: CardAggregate[];
  courses: CourseProgress[];
}

/** One decimal place is enough for minutes and keeps the goal ring moving after one card. */
function toMinutes(ms: number, studied = ms > 0): number {
  if (!studied) return 0;
  // Never rounded down to nothing: a day with one quick review is still a study day.
  return Math.max(0.1, Math.round(ms / 6_000) / 10);
}

/** A day with a review counts as studied even when the review stored no time. */
function dayMinutes(day: DayAggregate | undefined): number {
  return day ? toMinutes(day.ms, day.ms > 0 || day.reviews > 0) : 0;
}

/** Turns per-day and per-state aggregates into the progress page payload. */
export function buildProgress(input: ProgressInputs): Omit<ProgressResponse, "readyNow"> {
  const { todayKey } = input;
  const byDay = new Map<string, DayAggregate>();
  for (const row of input.days) {
    const prev = byDay.get(row.day);
    byDay.set(row.day, {
      day: row.day,
      reviews: (prev?.reviews ?? 0) + row.reviews,
      ms: (prev?.ms ?? 0) + row.ms,
      speakingMs: (prev?.speakingMs ?? 0) + (row.speakingMs ?? 0),
      quizMs: (prev?.quizMs ?? 0) + (row.quizMs ?? 0),
      listeningMs: (prev?.listeningMs ?? 0) + (row.listeningMs ?? 0),
    });
  }

  const history: ProgressDay[] = [];
  for (let offset = HISTORY_DAYS - 1; offset >= 0; offset -= 1) {
    const day = shiftDayKey(todayKey, -offset);
    const row = byDay.get(day);
    history.push({ day, reviews: row?.reviews ?? 0, minutes: dayMinutes(row) });
  }

  const lastWeek = history.slice(-7);
  const weekMs = lastWeek.reduce((sum, d) => sum + (byDay.get(d.day)?.ms ?? 0), 0);

  const lastForecastDay = shiftDayKey(todayKey, FORECAST_DAYS - 1);
  const dueByDay = new Map<string, number>();
  for (const row of input.due) {
    // Overdue cards are due today; anything past the window is not shown.
    const day = row.day < todayKey ? todayKey : row.day;
    if (day > lastForecastDay) continue;
    dueByDay.set(day, (dueByDay.get(day) ?? 0) + row.due);
  }
  const forecast: ForecastDay[] = [];
  for (let offset = 0; offset < FORECAST_DAYS; offset += 1) {
    const day = shiftDayKey(todayKey, offset);
    forecast.push({ day, due: dueByDay.get(day) ?? 0 });
  }

  const cards = { total: 0, new: 0, learning: 0, young: 0, mature: 0 };
  for (const row of input.cards) {
    cards.total += row.count;
    if (row.state === CARD_STATE.new) cards.new += row.count;
    else if (row.state === CARD_STATE.review) {
      if (row.mature) cards.mature += row.count;
      else cards.young += row.count;
    } else cards.learning += row.count;
  }

  const today = byDay.get(todayKey);
  return {
    timeZone: input.timeZone,
    todayKey,
    today: {
      minutes: dayMinutes(today),
      reviews: today?.reviews ?? 0,
      speakingMinutes: toMinutes(today?.speakingMs ?? 0),
      listeningMinutes: toMinutes(today?.listeningMs ?? 0),
      quizMinutes: toMinutes(today?.quizMs ?? 0),
      goalMinutes: input.goalMinutes,
    },
    streak: input.streak,
    week: {
      minutes: toMinutes(weekMs, lastWeek.some((d) => d.minutes > 0)),
      reviews: lastWeek.reduce((sum, d) => sum + d.reviews, 0),
      activeDays: lastWeek.filter((d) => d.minutes > 0).length,
    },
    history,
    forecast,
    retention: {
      rate: input.retention.total > 0 ? input.retention.remembered / input.retention.total : null,
      reviews: input.retention.total,
    },
    cards,
    courses: input.courses,
  };
}
