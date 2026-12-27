/** Study days roll over at local midnight for the learner (Cairo). */
export const STUDY_TIME_ZONE = "Africa/Cairo";

/** Returns the YYYY-MM-DD calendar day of `date` in the study time zone. */
export function studyDayKey(date: Date, timeZone = STUDY_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
