import { after, NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { indexImportedItems } from "@/lib/capture/bulk-capture";
import { vocabEditSchema } from "@/lib/capture/schemas";
import { updateVocabForUser, VocabEditConflictError } from "@/lib/capture/update-vocab";

type Context = { params: Promise<{ id: string }> };

/** PATCH /api/vocab/[id] — corrects the word's Arabic text; its review schedule stays as it is. */
export async function PATCH(request: Request, context: Context) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = vocabEditSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check the text and try again. The meaning can't be empty.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  let result;
  try {
    result = await updateVocabForUser(user.id, { id }, parsed.data);
  } catch (error) {
    if (!(error instanceof VocabEditConflictError)) throw error;
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  if (!result) return NextResponse.json({ error: "Word not found." }, { status: 404 });

  if (result.needsIndexing) {
    after(() => indexImportedItems(user.id, { vocabIds: [id], grammarIds: [] }));
  }
  return NextResponse.json({ item: result.item });
}
