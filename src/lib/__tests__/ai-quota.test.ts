import { and, eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiQuotaExceededError, claimAiRequest, dailyAiRequestLimit } from "@/lib/ai/quota";
import { getDb, schema } from "@/lib/db";
import { addDemoUser } from "./fixtures/demo-user";

// 10:00 in Cairo on Dec 22, and 23:30 in Cairo on the same day (21:30 UTC).
const MORNING = new Date("2026-12-22T08:00:00Z");
const LATE_EVENING = new Date("2026-12-22T21:30:00Z");
// 00:30 in Cairo on Dec 23: a new study day, though it is still Dec 22 in UTC.
const AFTER_MIDNIGHT_CAIRO = new Date("2026-12-22T22:30:00Z");

async function usedOn(userId: string, day: string): Promise<number | undefined> {
  const t = schema.aiUsageDaily;
  const [row] = await getDb()
    .select({ requests: t.requests })
    .from(t)
    .where(and(eq(t.userId, userId), eq(t.day, day)));
  return row?.requests;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("dailyAiRequestLimit", () => {
  it("defaults to 50, takes a whole number from the env, and 0 means no limit", () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "");
    expect(dailyAiRequestLimit()).toBe(50);
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "120");
    expect(dailyAiRequestLimit()).toBe(120);
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "0");
    expect(dailyAiRequestLimit()).toBeNull();
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "lots");
    expect(dailyAiRequestLimit()).toBe(50);
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "-3");
    expect(dailyAiRequestLimit()).toBe(50);
  });
});

describe("claimAiRequest", () => {
  it("counts each request and refuses the one past the limit", async () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "3");
    const learner = await addDemoUser("quota-learner");

    for (let i = 0; i < 3; i++) await claimAiRequest(learner, MORNING);
    await expect(claimAiRequest(learner, LATE_EVENING)).rejects.toBeInstanceOf(AiQuotaExceededError);

    expect(await usedOn(learner, "2026-12-22")).toBe(3);
  });

  it("starts over at midnight Cairo time", async () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "1");
    const learner = await addDemoUser("quota-new-day");

    await claimAiRequest(learner, LATE_EVENING);
    await expect(claimAiRequest(learner, LATE_EVENING)).rejects.toBeInstanceOf(AiQuotaExceededError);
    await claimAiRequest(learner, AFTER_MIDNIGHT_CAIRO);

    expect(await usedOn(learner, "2026-12-23")).toBe(1);
  });

  it("lets exactly the limit through when requests arrive together", async () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "4");
    const learner = await addDemoUser("quota-parallel");

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => claimAiRequest(learner, MORNING)),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(4);
    expect(await usedOn(learner, "2026-12-22")).toBe(4);
  });

  it("keeps each learner's count separate", async () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "1");
    const first = await addDemoUser("quota-first");
    const second = await addDemoUser("quota-second");

    await claimAiRequest(first, MORNING);
    await expect(claimAiRequest(second, MORNING)).resolves.toBeUndefined();
  });

  it("never limits the owner, whose own key pays for the calls", async () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "1");
    const owner = await addDemoUser("quota-owner");
    vi.stubEnv("OWNER_EMAIL", "Quota-Owner@test.invalid");

    for (let i = 0; i < 5; i++) await claimAiRequest(owner, MORNING);

    expect(await usedOn(owner, "2026-12-22")).toBeUndefined();
  });

  it("does not block AI when the table has not been migrated yet", async () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "1");
    const learner = await addDemoUser("quota-unmigrated");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = getDb();
    await db.execute(sql`alter table ai_usage_daily rename to ai_usage_daily_hidden`);
    try {
      await claimAiRequest(learner, MORNING);
      await claimAiRequest(learner, MORNING);
    } finally {
      await db.execute(sql`alter table ai_usage_daily_hidden rename to ai_usage_daily`);
    }
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("db:migrate"));
  });

  it("counts nothing when the limit is off", async () => {
    vi.stubEnv("AI_DAILY_REQUEST_LIMIT", "0");
    const learner = await addDemoUser("quota-off");

    for (let i = 0; i < 5; i++) await claimAiRequest(learner, MORNING);

    expect(await usedOn(learner, "2026-12-22")).toBeUndefined();
  });
});
