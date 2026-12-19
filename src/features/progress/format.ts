/** Minutes for display: whole minutes, but never "0" once some practice happened. */
export function displayMinutes(minutes: number): string {
  if (minutes <= 0) return "0";
  if (minutes < 1) return "<1";
  return String(Math.floor(minutes));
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
