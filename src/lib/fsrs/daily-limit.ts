/**
 * Daily new-card limit and short review sessions.
 *
 * A big imported lesson creates dozens of brand-new cards at once. Showing them all on
 * day one makes a huge session and a pile of reviews a few days later. Instead, only
 * `newCardsPerDay` new cards are introduced each day; the rest wait for the next days.
 * Reviews of cards already learned are never held back.
 */

/** ts-fsrs `State.New`: a card that was never rated. */
export const NEW_CARD_STATE = 0;

export interface ReviewSettings {
  /** New (never-rated) cards introduced per day. */
  newCardsPerDay: number;
  /** Cards in one review session before offering a break. */
  sessionSize: number;
}

export const DEFAULT_REVIEW_SETTINGS: ReviewSettings = {
  newCardsPerDay: 15,
  sessionSize: 20,
};

export const NEW_CARDS_PER_DAY_OPTIONS = [5, 10, 15, 20, 30, 50] as const;
export const SESSION_SIZE_OPTIONS = [10, 20, 30, 50] as const;

export const NEW_CARDS_PER_DAY_RANGE = { min: 1, max: 200 } as const;
export const SESSION_SIZE_RANGE = { min: 5, max: 200 } as const;

/** Name of the cookie the app sets with the browser's IANA time zone. */
export const TIME_ZONE_COOKIE = "fs_tz";

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Fills missing or out-of-range values with safe defaults. */
export function normalizeReviewSettings(
  input: Partial<Record<keyof ReviewSettings, unknown>> | null | undefined,
): ReviewSettings {
  return {
    newCardsPerDay: clampInt(
      input?.newCardsPerDay,
      NEW_CARDS_PER_DAY_RANGE.min,
      NEW_CARDS_PER_DAY_RANGE.max,
      DEFAULT_REVIEW_SETTINGS.newCardsPerDay,
    ),
    sessionSize: clampInt(
      input?.sessionSize,
      SESSION_SIZE_RANGE.min,
      SESSION_SIZE_RANGE.max,
      DEFAULT_REVIEW_SETTINGS.sessionSize,
    ),
  };
}

/** Returns the zone if the runtime knows it, otherwise UTC. */
export function resolveTimeZone(value: string | null | undefined): string {
  if (!value) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
}

/** Reads the learner's time zone from the request's cookie (set by the app shell). */
export function timeZoneFromRequest(request: Request): string {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === TIME_ZONE_COOKIE) {
      try {
        return resolveTimeZone(decodeURIComponent(rest.join("=")));
      } catch {
        return "UTC";
      }
    }
  }
  return "UTC";
}

/** Milliseconds the zone is ahead of UTC at `date`. */
function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Local calendar parts of an instant in a zone. */
function localParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute") };
}

/**
 * The first instant of the learner's current local day. Handles DST: when midnight repeats
 * (clocks go back at 00:00) the earlier one is used, and when midnight is skipped the day
 * starts at the first local time that exists.
 */
export function startOfDayInTimeZone(now: Date, timeZone: string): Date {
  const zone = resolveTimeZone(timeZone);
  const today = localParts(now, zone);
  const localMidnight = Date.UTC(today.y, today.m - 1, today.d);
  // Every offset the zone could have around this day; real offsets lie within ±14h.
  const offsets = new Set<number>();
  for (const hours of [-30, -24, -12, 0, 12]) {
    offsets.add(zoneOffsetMs(new Date(now.getTime() + hours * 3_600_000), zone));
  }
  const candidates = [...offsets]
    .map((offset) => localMidnight - offset)
    .filter((ms) => {
      const p = localParts(new Date(ms), zone);
      return p.y === today.y && p.m === today.m && p.d === today.d && p.h === 0 && p.min === 0;
    });
  if (candidates.length > 0) return new Date(Math.min(...candidates));
  // Midnight was skipped (clocks jumped forward at 00:00): take the first hour of the day.
  for (let ms = localMidnight - 14 * 3_600_000; ms <= now.getTime(); ms += 15 * 60_000) {
    const p = localParts(new Date(ms), zone);
    if (p.y === today.y && p.m === today.m && p.d === today.d) return new Date(ms);
  }
  return new Date(localMidnight - zoneOffsetMs(now, zone));
}

/** How many more new cards may be introduced today. */
export function newCardsLeftToday(newCardsPerDay: number, introducedToday: number): number {
  return Math.max(0, newCardsPerDay - Math.max(0, introducedToday));
}

export interface DailyLimitResult<T> {
  /** Due reviews first (in input order), then today's allowed new cards. */
  cards: T[];
  /** New cards in `cards`. */
  newShown: number;
  /** Due new cards held back for the next days. */
  newHeldBack: number;
}

/**
 * Keeps every due review and only as many due new cards as today's limit still allows.
 * Input order is kept within each group (callers pass cards sorted by due date).
 */
export function applyDailyNewLimit<T>(
  items: T[],
  getState: (item: T) => number,
  newLeft: number,
): DailyLimitResult<T> {
  const reviews: T[] = [];
  const fresh: T[] = [];
  for (const item of items) {
    if (getState(item) === NEW_CARD_STATE) fresh.push(item);
    else reviews.push(item);
  }
  const allowed = fresh.slice(0, Math.max(0, newLeft));
  return {
    cards: [...reviews, ...allowed],
    newShown: allowed.length,
    newHeldBack: fresh.length - allowed.length,
  };
}

/** Due count for Today once the new-card limit applies. */
export function countDueWithLimit({
  dueReviews,
  dueNew,
  newLeft,
}: {
  dueReviews: number;
  dueNew: number;
  newLeft: number;
}): { due: number; newHeldBack: number } {
  const shownNew = Math.min(dueNew, Math.max(0, newLeft));
  return { due: dueReviews + shownNew, newHeldBack: dueNew - shownNew };
}

/**
 * Browser only: stores the device's time zone in a cookie so the server knows when the
 * learner's day starts. Cheap to call before every request that counts today's cards.
 */
export function rememberDeviceTimeZone(): void {
  if (typeof document === "undefined") return;
  let zone: string | undefined;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return;
  }
  if (!zone) return;
  const value = encodeURIComponent(zone);
  if (document.cookie.split("; ").includes(`${TIME_ZONE_COOKIE}=${value}`)) return;
  document.cookie = `${TIME_ZONE_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}
