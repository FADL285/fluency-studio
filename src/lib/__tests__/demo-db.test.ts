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
  expect(await tally(schema.curriculumUnits)).toBe(52);
  expect(await tally(schema.fsrsCards)).toBeGreaterThan(0);

  // batch() runs every query, in order, like neon-http's.
  const [users, units] = await db.batch([
    db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, DEMO_USER_ID)),
    db.select({ id: schema.curriculumUnits.id }).from(schema.curriculumUnits).limit(2),
  ]);
  expect(users).toHaveLength(1);
  expect(units).toHaveLength(2);
});

it("rolls back the whole batch when one of its writes fails, like neon-http", async () => {
  const db = getDb();
  const id = "demo-batch-rollback";
  const failing = db.batch([
    db.insert(schema.users).values({ id, name: id, email: `${id}@test.invalid` }),
    // Same primary key again: this insert fails, so the first one must not stick.
    db.insert(schema.users).values({ id, name: id, email: `${id}-2@test.invalid` }),
  ]);
  await expect(failing).rejects.toThrow();

  const rows = await db.select().from(schema.users).where(eq(schema.users.id, id));
  expect(rows).toHaveLength(0);
});

it("seeds the model answers of the demo IELTS attempts", async () => {
  const { getIeltsAttemptsForUser } = await import("@/lib/ielts/store");
  const attempts = await getIeltsAttemptsForUser(DEMO_USER_ID);
  expect(attempts.some((attempt) => attempt.modelAnswer)).toBe(true);
});
