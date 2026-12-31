import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

/** GET /api/vocab/terms: the normalized form of every saved word, for "is this one saved?". */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rows = await getDb()
    .select({ lemma: schema.vocabItems.normalizedLemma })
    .from(schema.vocabItems)
    .where(eq(schema.vocabItems.userId, user.id));
  return NextResponse.json({ terms: rows.map(({ lemma }) => lemma) });
}
