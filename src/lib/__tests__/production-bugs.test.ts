import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeStreak,
  getStudyActivity,
  reviewMsToMinutes,
  studyDayKey,
} from "@/lib/daily-plan/activity";
import type { AppDatabase } from "@/lib/db";
import { createNeonRetryFetch, isRetryableNeonResponse } from "@/lib/db/neon-retry";
import { GET as mcpGet } from "@/app/api/mcp/route";

describe("study streak", () => {
  it("counts consecutive days ending today", () => {
    expect(
      computeStreak(["2026-12-17", "2026-12-18", "2026-12-19"], "2026-12-19"),
    ).toBe(3);
  });

  it("keeps yesterday's streak alive before today's first review", () => {
    expect(computeStreak(["2026-12-17", "2026-12-18"], "2026-12-19")).toBe(2);
  });

  it("resets after a missed day", () => {
    expect(computeStreak(["2026-12-15", "2026-12-16"], "2026-12-19")).toBe(0);
    expect(computeStreak(["2026-12-16", "2026-12-18", "2026-12-19"], "2026-12-19")).toBe(2);
  });

  it("crosses month and year boundaries", () => {
    expect(computeStreak(["2026-12-31", "2027-01-01"], "2027-01-01")).toBe(2);
    expect(computeStreak(["2027-02-28", "2027-03-01"], "2027-03-01")).toBe(2);
  });

  it("uses Cairo's calendar day, not UTC", () => {
    // 23:30 UTC on Dec 18 is already 01:30 on Dec 19 in Cairo (UTC+2).
    expect(studyDayKey(new Date("2026-12-18T23:30:00Z"))).toBe("2026-12-19");
    expect(studyDayKey(new Date("2026-12-18T21:30:00Z"))).toBe("2026-12-18");
  });

  it("keeps counting a long streak", () => {
    const days: string[] = [];
    const cursor = new Date("2027-12-31T12:00:00Z");
    for (let i = 0; i < 450; i += 1) {
      days.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    expect(computeStreak(days, "2027-12-31")).toBe(450);
  });

  it("rounds review time to whole minutes", () => {
    expect(reviewMsToMinutes(0)).toBe(0);
    expect(reviewMsToMinutes(20_000 * 9)).toBe(3);
    expect(reviewMsToMinutes(-5)).toBe(0);
  });
});

describe("getStudyActivity", () => {
  /** Fake db: page k of the streak walk covers [now - 400(k+1) days, now - 400k days). */
  function fakeDb(reviews: Date[], now: Date, weeklyMs: number) {
    let page = 0;
    const pageDays = 400 * 86_400_000;
    const selectDistinct = vi.fn(() => ({
      from: () => ({
        where: async () => {
          const end = now.getTime() - page * pageDays;
          const start = end - pageDays;
          page += 1;
          const keys = new Set(
            reviews
              .filter((d) => d.getTime() >= start && d.getTime() < end)
              .map((d) => studyDayKey(d)),
          );
          return [...keys].map((day) => ({ day }));
        },
      }),
    }));
    const select = () => ({ from: () => ({ where: async () => [{ totalMs: String(weeklyMs) }] }) });
    return { db: { selectDistinct, select } as unknown as AppDatabase, selectDistinct };
  }

  it("walks past the first page for a streak longer than 400 days", async () => {
    const now = new Date("2027-12-31T18:00:00Z");
    const reviews = Array.from(
      { length: 450 },
      (_, i) => new Date(Date.UTC(2027, 11, 31 - i, 12)),
    );
    const { db, selectDistinct } = fakeDb(reviews, now, 9 * 60_000);

    const activity = await getStudyActivity(db, "u1", now);

    expect(activity).toEqual({ streakCount: 450, studiedToday: true, weeklyMinutes: 9 });
    expect(selectDistinct).toHaveBeenCalledTimes(2);
  });

  it("reads one page for a short streak", async () => {
    const now = new Date("2027-12-31T18:00:00Z");
    const reviews = [new Date("2027-12-30T12:00:00Z"), new Date("2027-12-31T08:00:00Z")];
    const { db, selectDistinct } = fakeDb(reviews, now, 0);

    await expect(getStudyActivity(db, "u1", now)).resolves.toEqual({
      streakCount: 2,
      studiedToday: true,
      weeklyMinutes: 0,
    });
    expect(selectDistinct).toHaveBeenCalledTimes(1);
  });
});

function neonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const wakingUp = () =>
  neonResponse(500, {
    message: "The endpoint is taking longer than expected to become active.",
    "neon:retryable": true,
  });

describe("Neon cold-start retry", () => {
  it("detects only responses Neon marks as retryable", async () => {
    expect(await isRetryableNeonResponse(wakingUp())).toBe(true);
    expect(await isRetryableNeonResponse(neonResponse(500, { message: "syntax error" }))).toBe(false);
    expect(await isRetryableNeonResponse(neonResponse(200, { rows: [] }))).toBe(false);
    expect(await isRetryableNeonResponse(new Response("oops", { status: 502 }))).toBe(false);
  });

  it("retries a waking endpoint and returns the successful response", async () => {
    const base = vi
      .fn()
      .mockResolvedValueOnce(wakingUp())
      .mockResolvedValueOnce(wakingUp())
      .mockResolvedValueOnce(neonResponse(200, { rows: [{ ok: 1 }] }));
    const wait = vi.fn().mockResolvedValue(undefined);
    const retryFetch = createNeonRetryFetch(base, [1, 2, 3], wait);

    const response = await retryFetch("https://example.neon.tech/sql", { method: "POST" });

    expect(response.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
  });

  it("does not retry real query errors", async () => {
    const base = vi.fn().mockResolvedValue(neonResponse(400, { message: "bad query" }));
    const retryFetch = createNeonRetryFetch(base, [1, 2, 3], vi.fn());

    const response = await retryFetch("https://example.neon.tech/sql");

    expect(response.status).toBe(400);
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("gives up after the last delay and returns the error response", async () => {
    const base = vi.fn().mockImplementation(async () => wakingUp());
    const retryFetch = createNeonRetryFetch(base, [1, 2], vi.fn().mockResolvedValue(undefined));

    const response = await retryFetch("https://example.neon.tech/sql");

    expect(response.status).toBe(500);
    expect(base).toHaveBeenCalledTimes(3);
  });
});

describe("MCP GET", () => {
  const url = "http://localhost:3000/api/mcp";

  // Run in Local Demo Mode regardless of the developer's environment.
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("still advertises OAuth discovery to unauthenticated clients", async () => {
    const response = await mcpGet(new Request(url));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'resource_metadata="http://localhost:3000/.well-known/oauth-protected-resource"',
    );
  });

  it("answers 405 right away instead of holding an SSE stream open", async () => {
    const response = await mcpGet(
      new Request(url, { headers: { "x-demo-mcp": "1", accept: "text/event-stream" } }),
    );
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST, DELETE");
    await expect(response.json()).resolves.toMatchObject({ jsonrpc: "2.0" });
  });
});
