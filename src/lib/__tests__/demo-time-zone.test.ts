import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDb, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";

beforeEach(() => vi.stubEnv("DATABASE_URL", ""));
afterEach(() => vi.unstubAllEnvs());

it.each(["America/New_York", "UTC", "Africa/Cairo"])(
  "reads back the exact time it saved on a computer in %s",
  async (timeZone) => {
    vi.stubEnv("TZ", timeZone);
    const due = new Date("2027-01-05T09:00:00.000Z");
    const id = `time-zone-${timeZone}`;
    await getDb().insert(schema.fsrsCards).values({
      id,
      userId: DEMO_USER_ID,
      itemType: "vocab",
      itemId: id,
      due,
    });

    const [card] = await getDb()
      .select({ due: schema.fsrsCards.due })
      .from(schema.fsrsCards)
      .where(eq(schema.fsrsCards.id, id));

    expect(card.due.toISOString()).toBe(due.toISOString());
  },
);
