import { count, eq } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vitest";
import { getDb, isDemoMode, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";

beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "");
});

it("runs Local Demo Mode on a migrated, seeded in-process database", async () => {
  expect(isDemoMode()).toBe(true);
  const db = getDb();

  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, DEMO_USER_ID));
  expect(user?.name).toBe("Ahmed (Demo)");

  const tally = async (table: typeof schema.curriculumUnits | typeof schema.fsrsCards) =>
    Number((await db.select({ n: count() }).from(table))[0]?.n ?? 0);
  expect(await tally(schema.curriculumUnits)).toBe(43);
  expect(await tally(schema.fsrsCards)).toBeGreaterThan(0);

  // batch() runs every query, in order, like neon-http's.
  const [users, units] = await db.batch([
    db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, DEMO_USER_ID)),
    db.select({ id: schema.curriculumUnits.id }).from(schema.curriculumUnits).limit(2),
  ]);
  expect(users).toHaveLength(1);
  expect(units).toHaveLength(2);
});
