import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { getDb, schema } from "@/lib/db";
import { getIeltsAttemptsForUser, saveIeltsAttemptForUser } from "@/lib/ielts/store";
import { ingestAndSaveMedia, listMediaLibrary } from "@/lib/media/store";
import { getJournalEntriesForUser, createJournalEntryForUser } from "@/lib/speaking/store";
import { getWeakSoundsForUser, practiceWeakSoundForUser, recordWeakSounds } from "@/lib/speaking/weak-sounds";

const USER = "learner-extras";

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  const db = getDb();
  await db.delete(schema.users).where(eq(schema.users.id, USER));
  await db.insert(schema.users).values({ id: USER, name: "Omar", email: "extras@example.com", emailVerified: true });
});

/** The AI cache holds answers that can be asked for again, so losing it must lose nothing else. */
const emptyTheAiCache = async () => {
  await getDb().delete(schema.aiCache);
};

it("keeps an IELTS attempt's model answer and line fixes", async () => {
  const lineByLineFixes = [{ original: "I am agree", improved: "I agree", reasonAr: "agree فعل" }];
  await saveIeltsAttemptForUser(USER, {
    track: "academic",
    section: "writing_t2",
    prompt: "Discuss both views.",
    userResponse: "I am agree with the first view.",
    bandScore: 6,
    criteriaScores: {},
    feedbackAr: "كويس",
    modelAnswer: "I agree with the first view.",
    lineByLineFixes,
  });
  await emptyTheAiCache();
  const [attempt] = await getIeltsAttemptsForUser(USER);
  expect(attempt).toMatchObject({ modelAnswer: "I agree with the first view.", lineByLineFixes });
});

it("keeps a journal entry's takeaways", async () => {
  const saved = await createJournalEntryForUser(USER, { entryText: "Yesterday I go to work and I am agree with my manager." });
  await emptyTheAiCache();
  const [entry] = await getJournalEntriesForUser(USER);
  expect(saved.keyTakeaways.length).toBeGreaterThan(0);
  expect(entry.keyTakeaways).toEqual(saved.keyTakeaways);
  // Not just worked out again from the text, which loses what the AI said.
  const [row] = await getDb().select().from(schema.journalEntries).where(eq(schema.journalEntries.id, saved.id));
  expect(row.keyTakeaways).toEqual(saved.keyTakeaways);
});

it("keeps who made an imported item and its accent", async () => {
  const saved = await ingestAndSaveMedia({
    userId: USER,
    title: "Notes on caching",
    sourceType: "article",
    transcriptText: "A cache keeps recent answers close. It saves time when the same question comes back again.",
  });
  await emptyTheAiCache();
  const { items } = await listMediaLibrary({ userId: USER });
  const found = items.find((item) => item.id === saved.id)!;
  expect(saved.creatorName).toBeTruthy();
  expect(found).toMatchObject({ creatorName: saved.creatorName, accent: saved.accent, audioUrl: saved.audioUrl });
  expect(found.comprehensionCheck).toEqual(saved.comprehensionCheck);
});

it("keeps the mastery a learner earned on a sound", async () => {
  const sound = (await getWeakSoundsForUser(USER))[0];
  await practiceWeakSoundForUser(USER, sound.id, 95);
  const [own] = await recordWeakSounds(USER, [
    { phonemeOrPattern: "/r/ vs /l/", label: "R and L", exampleWord: "right", tipAr: "لسانك" },
  ]);
  const before = await getWeakSoundsForUser(USER);
  await emptyTheAiCache();
  const after = await getWeakSoundsForUser(USER);
  expect(after).toEqual(before);
  expect(after.find((item) => item.id === own.id)).toMatchObject({ label: "R and L", masteryScore: 45 });
});
