import "server-only";
import { eq, sql } from "drizzle-orm";
import { isOwnerEmail } from "@/lib/auth/invitations";
import { studyDayKey } from "@/lib/daily-plan/activity";
import { getDb, schema } from "@/lib/db";
import { isMissingTableError } from "@/lib/db/errors";

/** Gemini requests a learner may make per study day when `AI_DAILY_REQUEST_LIMIT` is unset. */
const DEFAULT_DAILY_LIMIT = 50;

/** Thrown before a Gemini call once the learner has used today's requests. */
export class AiQuotaExceededError extends Error {
  readonly limit: number;

  constructor(limit: number) {
    super(`Daily AI limit of ${limit} requests reached. It resets at midnight Cairo time.`);
    this.name = "AiQuotaExceededError";
    this.limit = limit;
  }
}

/** What to tell a learner whose request was refused because of the daily limit. */
export function aiQuotaMessage(error: AiQuotaExceededError): string {
  return `You've used today's ${error.limit} AI requests. Try again after midnight Cairo time.`;
}

/**
 * The per-learner daily limit, or `null` for no limit. `AI_DAILY_REQUEST_LIMIT=0` turns the
 * limit off; anything that is not a whole number keeps the default.
 */
export function dailyAiRequestLimit(): number | null {
  const raw = process.env.AI_DAILY_REQUEST_LIMIT?.trim();
  if (!raw) return DEFAULT_DAILY_LIMIT;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) return DEFAULT_DAILY_LIMIT;
  return value === 0 ? null : value;
}

/** Whether a user is the owner, remembered per process: a user's email does not change. */
const ownerByUserId = new Map<string, boolean>();

async function isOwner(userId: string): Promise<boolean> {
  const known = ownerByUserId.get(userId);
  if (known !== undefined) return known;
  const [row] = await getDb()
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  const owner = isOwnerEmail(row?.email);
  ownerByUserId.set(userId, owner);
  return owner;
}

/**
 * Claims one Gemini request for the learner today, or throws `AiQuotaExceededError`.
 * The owner's own key pays for the owner, so the owner has no limit. One conditional
 * upsert both checks and counts, so parallel requests cannot pass the limit together.
 */
export async function claimAiRequest(userId: string, now = new Date()): Promise<void> {
  const limit = dailyAiRequestLimit();
  if (limit === null || (await isOwner(userId))) return;

  const t = schema.aiUsageDaily;
  let claimed: { requests: number }[];
  try {
    claimed = await getDb()
      .insert(t)
      .values({ userId, day: studyDayKey(now), requests: 1 })
      .onConflictDoUpdate({
        target: [t.userId, t.day],
        set: { requests: sql`${t.requests} + 1`, updatedAt: now },
        setWhere: sql`${t.requests} < ${limit}`,
      })
      .returning({ requests: t.requests });
  } catch (error) {
    // Deployed before `pnpm db:migrate` created the table: let AI work, unlimited, until it is.
    if (!isMissingTableError(error)) throw error;
    console.warn("[ai-quota] ai_usage_daily is missing; run `pnpm db:migrate`. Requests are not limited.");
    return;
  }

  if (claimed.length === 0) throw new AiQuotaExceededError(limit);
}
