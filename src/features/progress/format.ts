import type { ProgressResponse } from "@/lib/progress/types";

/** Minutes for display: whole minutes, but never "0" once some practice happened. */
export function displayMinutes(minutes: number): string {
  if (minutes <= 0) return "0";
  if (minutes < 1) return "<1";
  return String(Math.floor(minutes));
}

/** "5 reviews · 12 min listening": what today's minutes are made of, or null before any practice. */
export function practiceSummary(today: ProgressResponse["today"]): string | null {
  const parts = [
    today.reviews > 0 && `${today.reviews} ${today.reviews === 1 ? "review" : "reviews"}`,
    today.speakingMinutes > 0 && `${displayMinutes(today.speakingMinutes)} min speaking`,
    today.listeningMinutes > 0 && `${displayMinutes(today.listeningMinutes)} min listening`,
    // Missing in a copy saved by an older version of the app.
    (today.quizMinutes ?? 0) > 0 && `${displayMinutes(today.quizMinutes)} min quiz`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Sat" for a YYYY-MM-DD key, read as a calendar date (no time zone shift). */
export function weekdayLabel(dayKey: string): string {
  return WEEKDAY.format(new Date(`${dayKey}T12:00:00Z`));
}

/** "Dec 19" for a YYYY-MM-DD key. */
export function dateLabel(dayKey: string): string {
  return MONTH_DAY.format(new Date(`${dayKey}T12:00:00Z`));
}

/** 0-23 as "8 PM" / "12 AM". */
export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "AM" : "PM";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${suffix}`;
}

/** "Africa/Cairo" as "Cairo time", "America/New_York" as "New York time". */
export function timeZoneLabel(timeZone: string): string {
  const city = timeZone.split("/").pop()?.replace(/_/g, " ");
  return city ? `${city} time` : timeZone;
}

/** The device's IANA time zone, or undefined when the browser won't say. */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
