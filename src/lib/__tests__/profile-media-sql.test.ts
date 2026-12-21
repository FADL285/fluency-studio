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
const holder = vi.hoisted(() => ({ db: null as unknown, queries: 0, user: null as unknown, afterProfileRead: null as null | (() => Promise<void>) }));

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return { ...actual, isDatabaseConfigured: () => true, getDb: () => holder.db };
});

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return { ...actual, resolveRequestUser: async () => holder.user };
});

// Lets a test land another write between the PATCH handler's read and its update.
vi.mock("@/lib/profile/load", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/profile/load")>();
  return {
    ...actual,
    getProfileForUser: async (...args: Parameters<typeof actual.getProfileForUser>) => {
      const profile = await actual.getProfileForUser(...args);
      const hook = holder.afterProfileRead;
      holder.afterProfileRead = null;
      if (hook) await hook();
      return profile;
    },
  };
});

type TestDb = ReturnType<typeof drizzle<typeof schema>>;
type TestUser = { id: string; name: string; email: string; isDemoMode: false };

const testDb = () => holder.db as TestDb;

/** A fresh learner with no profile row yet, so each test starts from a first visit. */
async function newUser(id: string): Promise<TestUser> {
  const user = { id, name: "New Learner", email: `${id}@example.test`, isDemoMode: false as const };
  await testDb().insert(schema.users).values({
    id,
    name: user.name,
    email: user.email,
    emailVerified: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return user;
}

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
}, 60_000);

afterAll(async () => {
  await pg?.close();
});

beforeEach(() => {
  holder.queries = 0;
});

describe("getProfileForUser", () => {
  it("creates one profile when two first loads run at the same time", async () => {
    const user = await newUser("user-race");
    const { getProfileForUser } = await import("@/lib/profile/load");

    const [a, b, c] = await Promise.all([
      getProfileForUser(user),
      getProfileForUser(user),
      getProfileForUser(user),
    ]);

    expect(a.dailyGoalMinutes).toBe(30);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    const rows = await testDb()
      .select()
      .from(schema.userProfile)
      .where(eq(schema.userProfile.userId, user.id));
    expect(rows).toHaveLength(1);
  });

  it("returns the saved values on later loads", async () => {
    const user = await newUser("user-saved");
    await testDb().insert(schema.userProfile).values({ id: "profile-saved", userId: user.id, dailyGoalMinutes: 15 });
    const { getProfileForUser } = await import("@/lib/profile/load");

    const profile = await getProfileForUser(user);

    expect(profile.dailyGoalMinutes).toBe(15);
    expect(profile.isDemoMode).toBe(false);
  });
});

describe("PATCH /api/profile", () => {
  const patch = async (body: unknown) => {
    const { PATCH } = await import("@/app/api/profile/route");
    return PATCH(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  };

  it("changes only the fields it was sent, so a concurrent save is not undone", async () => {
    holder.user = await newUser("user-patch");
    // Another tab saves a new daily goal after this request read the profile.
    holder.afterProfileRead = async () => {
      await testDb()
        .update(schema.userProfile)
        .set({ dailyGoalMinutes: 15 })
        .where(eq(schema.userProfile.userId, "user-patch"));
    };

    const response = await patch({ preferredAccent: "UK", cefrBySkill: { speaking: "B2" } });

    expect(response.status).toBe(200);
    const [row] = await testDb()
      .select()
      .from(schema.userProfile)
      .where(eq(schema.userProfile.userId, "user-patch"));
    expect(row.dailyGoalMinutes).toBe(15);
    expect(row.preferredAccent).toBe("UK");
    expect(row.cefrBySkill).toEqual({ reading: "B2", listening: "B2", writing: "B1", speaking: "B2" });
    const body = (await response.json()) as { profile: { preferredAccent: string; dailyGoalMinutes: number } };
    expect(body.profile).toMatchObject({ preferredAccent: "UK", dailyGoalMinutes: 15 });
  });
});

describe("listMediaLibrary", () => {
  const MEDIA_USER = "user-media";
  const ids = Array.from({ length: 12 }, (_, i) => `media-${i}`);

  beforeAll(async () => {
    await newUser(MEDIA_USER);
    const db = testDb();
    await db.insert(schema.mediaItems).values(
      ids.map((id, i) => ({
        id,
        userId: MEDIA_USER,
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
    await db.insert(schema.aiCache).values([
      {
        id: "meta-3",
        cacheKey: buildAiCacheKey("media_meta", "media-3"),
        task: "media_meta",
        model: "system",
        response: { creatorName: "BBC Learning English", accent: "UK" },
      },
      {
        id: "meta-4-expired",
        cacheKey: buildAiCacheKey("media_meta", "media-4"),
        task: "media_meta",
        model: "system",
        response: { creatorName: "Old Name" },
        expiresAt: new Date(Date.now() - 60_000),
      },
    ]);
  });

  it("loads every item's segments and metadata in a fixed number of queries", async () => {
    const { listMediaLibrary } = await import("@/lib/media/store");
    holder.queries = 0;

    const library = await listMediaLibrary({ userId: MEDIA_USER });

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

    const library = await listMediaLibrary({ userId: MEDIA_USER, q: "media-7 line 2" });

    expect(library.items.map((item) => item.id)).toEqual(["media-7"]);
  });

  it("falls back to metadata saved by this process when the metadata query fails", async () => {
    const cache = await import("@/lib/ai/cache");
    await cache
      .createRuntimeAiCacheStore("media_meta")
      .set(cache.buildAiCacheKey("media_meta", "media-5"), { creatorName: "Saved Here", accent: "UK" });
    const { listMediaLibrary } = await import("@/lib/media/store");
    await pg.exec("alter table ai_cache rename to ai_cache_offline");

    try {
      const library = await listMediaLibrary({ userId: MEDIA_USER });
      expect(library.items.find((item) => item.id === "media-5")?.creatorName).toBe("Saved Here");
    } finally {
      await pg.exec("alter table ai_cache_offline rename to ai_cache");
    }
  });
});
