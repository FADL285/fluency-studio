import { eq } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vitest";
import { updateCurriculumProgressForUser } from "@/lib/curriculum/store";
import { getDb, schema } from "@/lib/db";
import { ALL_SEED_UNITS } from "@/lib/db/seed-data";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";
import { buildRagContextAndRetrieve } from "@/lib/assistant/learner-context";

beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "");
});

it("tells the tutor about the units Learn serves, even ones without a database row yet", async () => {
  await getDb().delete(schema.curriculumUnits).where(eq(schema.curriculumUnits.id, "exp-1"));
  const before = (await buildRagContextAndRetrieve(DEMO_USER_ID, "hi")).snapshot;
  expect(before.curriculumTotalCount).toBe(ALL_SEED_UNITS.length);

  await updateCurriculumProgressForUser({ userId: DEMO_USER_ID, unitId: "exp-1", quizScore: 100 });
  const after = (await buildRagContextAndRetrieve(DEMO_USER_ID, "hi")).snapshot;
  expect(after.curriculumTotalCount).toBe(ALL_SEED_UNITS.length);
  expect(after.curriculumCompletedCount).toBe(before.curriculumCompletedCount + 1);
});
