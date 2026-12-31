/** "3 Dec 2026" from "2026-12-03". The day is a date, not a moment, so no time zone moves it. */
export function formatExamDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
