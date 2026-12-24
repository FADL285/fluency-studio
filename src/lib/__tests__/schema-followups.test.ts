import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { getDb, schema } from "@/lib/db";

const USER = "learner-race";

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  const db = getDb();
  await db.delete(schema.users).where(eq(schema.users.id, USER));
  await db.insert(schema.users).values({
    id: USER,
    name: "Salma",
    email: "salma@example.com",
    emailVerified: true,
  });
});

it("gives a new learner one row per starter sound even when two screens load at once", async () => {
  const { getWeakSoundsForUser } = await import("@/lib/speaking/weak-sounds");
  await Promise.all([getWeakSoundsForUser(USER), getWeakSoundsForUser(USER)]);

  const rows = await getDb()
    .select({ key: schema.pronunciationWeaknesses.patternKey })
    .from(schema.pronunciationWeaknesses)
    .where(eq(schema.pronunciationWeaknesses.userId, USER));
  expect(rows.length).toBeGreaterThan(0);
  expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
});

it("opens one coach conversation even when two first visits race", async () => {
  const { getAssistantStateForUser } = await import("@/lib/ielts/assistant");
  const [a, b] = await Promise.all([
    getAssistantStateForUser(USER),
    getAssistantStateForUser(USER),
  ]);

  expect(a.threadId).toBe(b.threadId);
  // Both visits show the welcome message, also the one that lost the race.
  expect(a.messages.map((m) => m.id)).toEqual([`welcome-${a.threadId}`]);
  expect(b.messages.map((m) => m.id)).toEqual([`welcome-${a.threadId}`]);
  const threads = await getDb()
    .select({ id: schema.assistantThreads.id })
    .from(schema.assistantThreads)
    .where(eq(schema.assistantThreads.userId, USER));
  expect(threads).toHaveLength(1);
});

it("remembers which persona a speaking session was with", async () => {
  const { getSpeakingOverviewForUser, saveSpeakingSessionForUser } = await import(
    "@/lib/speaking/store"
  );
  await saveSpeakingSessionForUser({
    userId: USER,
    personaId: "ielts_examiner",
    mode: "push_to_talk",
    accent: "UK",
    // A topic that names no persona: before, the persona was guessed from it.
    topic: "My favourite neighbourhood café",
    transcript: "I usually go there on weekends because it is quiet and the coffee is great.",
    durationSec: 95,
    summaryAr: "كلامك واضح، حاول تنوّع في الـ linking words.",
    estimatedBand: 6.5,
    cefrEstimate: "B2",
    corrections: [],
    detectedWeakSounds: [],
  });

  const { sessions } = await getSpeakingOverviewForUser(USER);
  expect(sessions[0]).toMatchObject({
    topic: "My favourite neighbourhood café",
    personaId: "ielts_examiner",
  });
});

it("reports a drill on a sound that no longer exists instead of a silent success", async () => {
  const { getWeakSoundsForUser, practiceWeakSoundForUser } = await import("@/lib/speaking/weak-sounds");
  const sounds = await getWeakSoundsForUser(USER);

  // The page still holds the id of a copy that migration 0003 merged away.
  await expect(practiceWeakSoundForUser(USER, "merged-away-copy", 80)).resolves.toBeNull();
  const saved = await practiceWeakSoundForUser(USER, sounds[0].id, 80);
  const practised = saved?.find((item) => item.id === sounds[0].id);
  expect(practised).toBeDefined();
  expect(typeof practised?.lastPracticedAt).toBe("string");
});
