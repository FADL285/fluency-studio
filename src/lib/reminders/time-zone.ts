import "server-only";
import { sql } from "drizzle-orm";
import { STUDY_TIME_ZONE } from "@/lib/daily-plan/activity";
import { getDb } from "@/lib/db";

/**
 * The IANA name of a time zone the browser reported, in its canonical spelling, or null
 * when neither this runtime nor Postgres knows it. Postgres must know it too, because the
 * hourly sweep converts times with it in SQL, and an unknown name there would fail the run.
 */
export async function acceptedTimeZone(value: string | undefined): Promise<string | null> {
  if (!value) return null;
  let canonical: string;
  try {
    canonical = new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
  try {
    // Postgres refuses a zone it doesn't know.
    await getDb().execute(sql`select now() at time zone ${canonical}`);
    return canonical;
  } catch (error) {
    if (/time zone/i.test(errorText(error))) return null;
    throw error;
  }
}

/** The time zone the learner's reminder follows. */
export function reminderTimeZone(stored: string | null | undefined): string {
  return stored || STUDY_TIME_ZONE;
}

function errorText(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return `${error.message} ${error.cause instanceof Error ? error.cause.message : ""}`;
}
