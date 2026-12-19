import { describe, expect, it, vi } from "vitest";
import {
  computeStreak,
  reviewMsToMinutes,
  studyDayKey,
} from "@/lib/daily-plan/activity";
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

  it("rounds review time to whole minutes", () => {
    expect(reviewMsToMinutes(0)).toBe(0);
    expect(reviewMsToMinutes(20_000 * 9)).toBe(3);
    expect(reviewMsToMinutes(-5)).toBe(0);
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
  it("answers 405 right away instead of holding an SSE stream open", async () => {
    const response = mcpGet();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST, DELETE");
    await expect(response.json()).resolves.toMatchObject({ jsonrpc: "2.0" });
  });
});
