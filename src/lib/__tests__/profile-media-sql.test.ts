// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildAiCacheKey } from "@/lib/ai/cache";
import * as schema from "@/lib/db/schema";

/**
 * Runs the profile loader and the media list against a real Postgres (PGlite in-process):
 * concurrent first loads must not fail on the unique user_id, and the media list must
 * not issue queries per item.
 */
const holder = vi.hoisted(() => ({ db: null as unknown, queries: 0 }));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return { ...actual, isDatabaseConfigured: () => true, getDb: () => holder.db };
});

const USER = { id: "user-new", name: "New Learner", email: "new@example.test", isDemoMode: false };

let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite({ extensions: { vector } });
  await pg.exec("create extension if not exists vector;");
  const db = drizzle({
    client: pg,
    schema,
    logger: { logQuery: () => void holder.queries++ },
  });
  holder.db = db;

  const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  for (const statement of statements) await pg.exec(statement);

  await db.insert(schema.users).values({
    id: USER.id,
    name: USER.name,
    email: USER.email,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}, 60_000);

afterAll(async () => {
  await pg?.close();
});

beforeEach(() => {
  holder.queries = 0;
});

describe("getProfileForUser", () => {
  it("creates one profile when two first loads run at the same time", async () => {
    const { getProfileForUser } = await import("@/lib/profile/load");

    const [a, b, c] = await Promise.all([
      getProfileForUser(USER),
      getProfileForUser(USER),
      getProfileForUser(USER),
    ]);

    expect(a.dailyGoalMinutes).toBe(30);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    const rows = await (holder.db as ReturnType<typeof drizzle<typeof schema>>)
      .select()
      .from(schema.userProfile)
      .where(eq(schema.userProfile.userId, USER.id));
    expect(rows).toHaveLength(1);
  });

  it("returns the saved values on later loads", async () => {
    const db = holder.db as ReturnType<typeof drizzle<typeof schema>>;
    await db
      .update(schema.userProfile)
      .set({ dailyGoalMinutes: 15 })
      .where(eq(schema.userProfile.userId, USER.id));
    const { getProfileForUser } = await import("@/lib/profile/load");

    const profile = await getProfileForUser(USER);

    expect(profile.dailyGoalMinutes).toBe(15);
    expect(profile.isDemoMode).toBe(false);
  });
});

describe("listMediaLibrary", () => {
  it("loads every item's segments and metadata in a fixed number of queries", async () => {
    const db = holder.db as ReturnType<typeof drizzle<typeof schema>>;
    const ids = Array.from({ length: 12 }, (_, i) => `media-${i}`);
    await db.insert(schema.mediaItems).values(
      ids.map((id, i) => ({
        id,
        userId: USER.id,
        title: `Episode ${i}: Office small talk`,
        sourceType: "youtube",
        createdAt: new Date(Date.UTC(2026, 11, 1 + i)),
      })),
    );
    await db.insert(schema.transcriptSegments).values(
      ids.flatMap((id) =>
        [2, 0, 1].map((index) => ({
          id: `${id}-seg-${index}`,
          mediaItemId: id,
          segmentIndex: index,
          startSec: index * 4,
          endSec: index * 4 + 4,
          textEn: `${id} line ${index}`,
        })),
      ),
    );
    await db.insert(schema.aiCache).values({
      id: "meta-3",
      cacheKey: buildAiCacheKey("media_meta", "media-3"),
      task: "media_meta",
      model: "system",
      response: { creatorName: "BBC Learning English", accent: "UK" },
    });
    await db.insert(schema.aiCache).values({
      id: "meta-4-expired",
      cacheKey: buildAiCacheKey("media_meta", "media-4"),
      task: "media_meta",
      model: "system",
      response: { creatorName: "Old Name" },
      expiresAt: new Date(Date.now() - 60_000),
    });
    const { listMediaLibrary } = await import("@/lib/media/store");
    holder.queries = 0;

    const library = await listMediaLibrary({ userId: USER.id });

    // media rows + all segments + all metadata, whatever the item count.
    expect(holder.queries).toBe(3);
    const item3 = library.items.find((item) => item.id === "media-3");
    expect(item3?.creatorName).toBe("BBC Learning English");
    expect(item3?.segments.map((s) => s.textEn)).toEqual([
      "media-3 line 0",
      "media-3 line 1",
      "media-3 line 2",
    ]);
    const item4 = library.items.find((item) => item.id === "media-4");
    expect(item4?.creatorName).not.toBe("Old Name");
    expect(library.items.filter((item) => ids.includes(item.id))).toHaveLength(12);
  });

  it("still finds items by transcript text", async () => {
    const { listMediaLibrary } = await import("@/lib/media/store");

    const library = await listMediaLibrary({ userId: USER.id, q: "media-7 line 2" });

    expect(library.items.map((item) => item.id)).toEqual(["media-7"]);
  });
});
