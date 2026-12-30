// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, schema } from "@/lib/db";
import { getProgressForUser } from "@/lib/progress/store";
import { ListeningLog, MAX_LISTENING_SEC, youtubePlaying } from "@/lib/media/listening";
import { addDemoUser } from "./fixtures/demo-user";

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/session")>()),
  resolveRequestUser: async () => auth.user,
}));

describe("ListeningLog", () => {
  const START = Date.parse("2026-12-26T20:00:00Z");

  it("ignores a stray tap and sends the running total of longer listening", () => {
    const log = new ListeningLog();
    log.add(3_000, START);
    expect(log.pending()).toEqual([]);
    log.add(4_500, START + 60_000);
    const [row] = log.pending();
    expect(row.durationSec).toBe(7);

    log.markSaved(row);
    expect(log.pending()).toEqual([]);
    log.add(10_000, START + 90_000);
    expect(log.pending()).toMatchObject([{ id: row.id, durationSec: 17 }]);
  });

  it("starts a new row after 15 minutes and keeps an unsaved one", () => {
    const log = new ListeningLog();
    for (let second = 1; second <= 20 * 60; second += 1) log.add(1_000, START + second * 1_000);
    const rows = log.pending();
    expect(rows).toHaveLength(2);
    expect(rows[0].id).not.toBe(rows[1].id);
    expect(rows[0].durationSec).toBeLessThanOrEqual(MAX_LISTENING_SEC);
    expect(rows[0].durationSec + rows[1].durationSec).toBe(20 * 60);
  });

  it("splits a lesson at Cairo midnight and remembers when each part began", () => {
    const log = new ListeningLog();
    const midnight = Date.parse("2026-12-26T22:00:00Z");
    for (let second = -30; second < 30; second += 1) log.add(1_000, midnight + second * 1_000);
    expect(log.pending()).toMatchObject([
      { durationSec: 30, startedAt: midnight - 30_000 },
      { durationSec: 30, startedAt: midnight },
    ]);

    // The same minute reported at once by a tab in the background.
    const background = new ListeningLog();
    background.add(60_000, midnight + 30_000);
    const parts = background.pending().map((row) => row.durationSec);
    expect(parts).toHaveLength(2);
    expect(Math.abs(parts[0] - parts[1])).toBeLessThanOrEqual(2);
  });
});

describe("youtubePlaying", () => {
  it("reads the state from each message shape and ignores the rest", () => {
    expect(youtubePlaying(JSON.stringify({ event: "onStateChange", info: 1 }))).toBe(true);
    expect(youtubePlaying(JSON.stringify({ event: "infoDelivery", info: { playerState: 2 } }))).toBe(false);
    expect(youtubePlaying(JSON.stringify({ event: "initialDelivery", info: { playerState: 1 } }))).toBe(true);
    expect(youtubePlaying(JSON.stringify({ event: "infoDelivery", info: { currentTime: 4 } }))).toBeNull();
    expect(youtubePlaying(JSON.stringify({ event: "onReady", info: null }))).toBeNull();
    expect(youtubePlaying("not json")).toBeNull();
    expect(youtubePlaying("null")).toBeNull();
  });
});

describe("POST /api/media/listening", () => {
  const post = async (fields: object | null) => {
    const { POST } = await import("@/app/api/media/listening/route");
    const body = JSON.stringify(fields && { userId: auth.user?.id ?? "nobody", ...fields });
    return POST(new Request("http://localhost/api/media/listening", { method: "POST", body }));
  };
  const today = async (id: string) => (await getProgressForUser({ id })).today;
  const rows = () => getDb().select().from(schema.listeningSessions);

  beforeEach(async () => {
    await getDb().delete(schema.listeningSessions);
  });

  it("counts toward today's minutes and the streak, once per row", async () => {
    const id = "listener-1";
    await addDemoUser(id);
    auth.user = { id };
    expect(await today(id)).toMatchObject({ minutes: 0, listeningMinutes: 0 });

    const row = { id: crypto.randomUUID(), mediaId: "seed-podcast", startedAgoMs: 0 };
    expect((await post({ ...row, durationSec: 60 })).status).toBe(200);
    await post({ ...row, durationSec: 240 });
    // Late and repeated requests change nothing.
    await post({ ...row, durationSec: 120 });
    await post({ ...row, durationSec: 240 });
    await post({ ...row, id: crypto.randomUUID(), durationSec: 60 });

    expect(await today(id)).toMatchObject({
      minutes: 5,
      listeningMinutes: 5,
      speakingMinutes: 0,
      quizMinutes: 0,
      reviews: 0,
    });
    expect((await getProgressForUser({ id })).streak).toBe(1);
  });

  it("keeps time that is sent late on the day it was heard", async () => {
    const id = "listener-late";
    await addDemoUser(id);
    auth.user = { id };
    const row = { id: crypto.randomUUID(), mediaId: "seed-podcast", durationSec: 60 };
    await post({ ...row, startedAgoMs: 86_400_000 });
    // The next total of the same row doesn't move it to today.
    await post({ ...row, durationSec: 120, startedAgoMs: 0 });
    const { today: now, history, streak } = await getProgressForUser({ id });
    expect(now.minutes).toBe(0);
    expect(history.at(-2)?.minutes).toBe(2);
    expect(streak).toBe(1);
  });

  it("never changes another learner's row", async () => {
    await addDemoUser("listener-2");
    await addDemoUser("listener-3");
    const row = { id: crypto.randomUUID(), mediaId: "seed-podcast", startedAgoMs: 0 };
    auth.user = { id: "listener-2" };
    await post({ ...row, durationSec: 60 });
    auth.user = { id: "listener-3" };
    expect((await post({ ...row, durationSec: 600 })).status).toBe(409);
    const saved = await getDb()
      .select()
      .from(schema.listeningSessions)
      .where(eq(schema.listeningSessions.id, row.id));
    expect(saved).toMatchObject([{ userId: "listener-2", durationSec: 60 }]);
  });

  it("refuses time that another account on this browser listened to", async () => {
    await addDemoUser("listener-4");
    auth.user = { id: "listener-4" };
    const row = { id: crypto.randomUUID(), mediaId: "seed-podcast", startedAgoMs: 0, durationSec: 60 };
    expect((await post({ ...row, userId: "listener-5" })).status).toBe(403);
    expect(await rows()).toEqual([]);
  });

  it("refuses signed-out requests and impossible times", async () => {
    const row = { id: crypto.randomUUID(), mediaId: "seed-podcast", startedAgoMs: 0 };
    auth.user = null;
    expect((await post({ ...row, durationSec: 60 })).status).toBe(401);
    auth.user = { id: "listener-1" };
    for (const durationSec of [0, 4, 901, 12.5, "60"]) {
      expect((await post({ ...row, durationSec })).status).toBe(400);
    }
    expect((await post(null)).status).toBe(400);
    expect(await rows()).toEqual([]);
  });
});
