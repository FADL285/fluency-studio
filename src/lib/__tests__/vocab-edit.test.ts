import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/vocab/[id]/route";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { indexImportedItems } from "@/lib/capture/bulk-capture";
import { updateVocabForUser } from "@/lib/capture/update-vocab";
import { filledVocabText } from "@/lib/capture/vocab-text";
import { addDemoUser } from "@/lib/__tests__/fixtures/demo-user";
import { getDb, rowToVocabDto, schema } from "@/lib/db";
import { DEMO_USER_ID } from "@/lib/demo/seed-data";

const { afterTasks, embed } = vi.hoisted(() => ({
  afterTasks: [] as Array<() => unknown>,
  embed: vi.fn<(texts: string[]) => Promise<number[][] | null>>(async () => null),
}));
vi.mock("@/lib/ai/embeddings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/embeddings")>()),
  generateEmbeddings768: embed,
}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => unknown) => afterTasks.push(task),
}));

const WRONG = "كلمة أيس (الحرفين اللي في الأول مش بيتنطقوا)";
const RIGHT = "كلمة آيل (حرف الـ s بس مش بيتنطق)";
const SENTENCE = "Please keep the aisle clear of your bags.";
const DUE = new Date("2027-01-05T09:00:00Z");

async function saveAisle(userId: string) {
  const db = getDb();
  const id = `aisle-${userId}`;
  await db.delete(schema.fsrsCards).where(eq(schema.fsrsCards.itemId, id));
  await db.delete(schema.vocabItems).where(eq(schema.vocabItems.id, id));
  await db.insert(schema.vocabItems).values({
    id,
    userId,
    term: "aisle",
    normalizedLemma: "aisle",
    primaryMeaningAr: "الممر",
    nuanceAr: WRONG,
    mnemonicAr: "افتكر ممر الطيارة",
    examples: [{ sentenceEn: SENTENCE, meaningAr: "سيب الممر فاضي", contextTag: "everyday" }],
    allMeanings: [
      { partOfSpeech: "noun", meaningAr: "الممر", nuanceAr: WRONG, exampleEn: SENTENCE, exampleAr: "سيب الممر فاضي" },
      { partOfSpeech: "noun", meaningAr: "رف", exampleEn: "It is in aisle five." },
    ],
    lookupStruggleCount: 2,
    embedding: new Array(768).fill(0.1),
  });
  await db.insert(schema.fsrsCards).values({ id: `card-${id}`, userId, itemType: "vocab", itemId: id, due: DUE });
  return id;
}

const readWord = async (id: string) =>
  (await getDb().select().from(schema.vocabItems).where(eq(schema.vocabItems.id, id)))[0];

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  afterTasks.length = 0;
});

describe("updateVocabForUser", () => {
  it("corrects only the given field, everywhere the card repeats it, and keeps the schedule", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);

    const result = await updateVocabForUser(user, { term: " Aisle " }, { nuanceAr: RIGHT });
    expect(result?.needsIndexing).toBe(false);

    const row = await readWord(id);
    expect(row).toMatchObject({
      primaryMeaningAr: "الممر",
      nuanceAr: RIGHT,
      mnemonicAr: "افتكر ممر الطيارة",
      lookupStruggleCount: 2,
    });
    expect(row.allMeanings[0].nuanceAr).toBe(RIGHT);
    expect(row.allMeanings[1]).toEqual({ partOfSpeech: "noun", meaningAr: "رف", exampleEn: "It is in aisle five." });
    expect(row.embedding).not.toBeNull();

    const [card] = await getDb()
      .select()
      .from(schema.fsrsCards)
      .where(and(eq(schema.fsrsCards.userId, user), eq(schema.fsrsCards.itemId, id)));
    expect(card.due).toEqual(DUE);
  });

  it("clears the search embedding when the meaning changes, and an emptied explanation", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);

    const result = await updateVocabForUser(
      user,
      { id },
      {
        primaryMeaningAr: "الطرقة",
        nuanceAr: "",
        examples: [{ sentenceEn: SENTENCE, meaningAr: "سيب الطرقة فاضية" }],
      },
    );
    expect(result?.needsIndexing).toBe(true);

    const row = await readWord(id);
    expect(row.nuanceAr).toBeNull();
    expect(row.embedding).toBeNull();
    expect(row.examples).toEqual([
      { sentenceEn: SENTENCE, meaningAr: "سيب الطرقة فاضية", contextTag: "everyday" },
    ]);
    expect(row.allMeanings[0]).toEqual({
      partOfSpeech: "noun",
      meaningAr: "الطرقة",
      exampleEn: SENTENCE,
      exampleAr: "سيب الطرقة فاضية",
    });
  });

  it("corrects one entry of the meanings list by its position", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);

    await updateVocabForUser(
      user,
      { id },
      { primaryMeaningAr: "الطرقة", meanings: [{ index: 1, meaningAr: "صف رفوف", nuanceAr: "في المحلات" }] },
    );

    const row = await readWord(id);
    expect(row.allMeanings[0]).toMatchObject({ meaningAr: "الطرقة", nuanceAr: WRONG });
    expect(row.allMeanings[1]).toEqual({
      partOfSpeech: "noun",
      meaningAr: "صف رفوف",
      nuanceAr: "في المحلات",
      exampleEn: "It is in aisle five.",
    });
  });

  it("keeps both of two edits made at the same time", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);

    await Promise.all([
      updateVocabForUser(user, { id }, { primaryMeaningAr: "الطرقة" }),
      updateVocabForUser(user, { id }, { nuanceAr: RIGHT }),
    ]);

    const row = await readWord(id);
    expect(row).toMatchObject({ primaryMeaningAr: "الطرقة", nuanceAr: RIGHT });
    expect(row.allMeanings[0]).toMatchObject({ meaningAr: "الطرقة", nuanceAr: RIGHT });
  });

  it("writes nothing when an example or a meaning is not on the word", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);

    await expect(
      updateVocabForUser(user, { id }, { nuanceAr: RIGHT, meanings: [{ index: 9, meaningAr: "صف" }] }),
    ).rejects.toThrow("meaning 9");
    await expect(
      updateVocabForUser(user, { id }, { nuanceAr: RIGHT, examples: [{ sentenceEn: "Other.", meaningAr: "تاني" }] }),
    ).rejects.toThrow('example "Other."');
    expect((await readWord(id)).nuanceAr).toBe(WRONG);
  });

  it("writes nothing when the edit corrects the same part twice", async () => {
    const user = await addDemoUser("vocab-edit-repeated");
    const id = await saveAisle(user);

    await expect(
      updateVocabForUser(user, { id }, { meanings: [{ index: 0, meaningAr: "ممر" }, { index: 0, nuanceAr: RIGHT }] }),
    ).rejects.toThrow("meaning 0");
    await expect(
      updateVocabForUser(
        user,
        { id },
        {
          examples: [
            { sentenceEn: SENTENCE, meaningAr: "ترجمة" },
            { sentenceEn: SENTENCE.toUpperCase(), meaningAr: "ترجمة تانية" },
          ],
        },
      ),
    ).rejects.toThrow("example");
    expect((await readWord(id)).nuanceAr).toBe(WRONG);
  });

  it("corrects a translation that only the meanings list has, and dates the edit after the saved version", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);
    const later = new Date(Date.now() + 60_000);
    const { allMeanings } = await readWord(id);
    await getDb()
      .update(schema.vocabItems)
      .set({ allMeanings: [allMeanings[0], { ...allMeanings[1], exampleAr: "في الصف الخامس" }], updatedAt: later })
      .where(eq(schema.vocabItems.id, id));

    const result = await updateVocabForUser(
      user,
      { id },
      { examples: [{ sentenceEn: "It is in aisle five.", meaningAr: "في الممر الخامس" }] },
    );
    expect(result?.item.allMeanings[1].exampleAr).toBe("في الممر الخامس");
    expect(result!.item.updatedAt > later.toISOString()).toBe(true);
  });

  it("does not index a meaning that was corrected while its embedding was being made", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);
    embed.mockImplementationOnce(async (texts: string[]) => {
      await updateVocabForUser(user, { id }, { primaryMeaningAr: "الطرقة" });
      return texts.map(() => new Array(768).fill(0.5));
    });

    await indexImportedItems(user, { vocabIds: [id], grammarIds: [] });
    expect((await readWord(id)).embedding).toBeNull();
  });

  it("keeps a correction made while the same word was being saved again", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);
    const saveAgain = async (read: Awaited<ReturnType<typeof readWord>>, nuanceAr: string) =>
      getDb()
        .update(schema.vocabItems)
        .set({ ...filledVocabText([read], { item: rowToVocabDto(read), filled: { nuanceAr } }), tags: ["again"] })
        .where(eq(schema.vocabItems.id, id));

    const before = await readWord(id);
    await updateVocabForUser(user, { id }, { nuanceAr: RIGHT });
    await saveAgain(before, WRONG);
    const corrected = await readWord(id);
    expect(corrected).toMatchObject({ nuanceAr: RIGHT, tags: ["again"] });
    expect(corrected.allMeanings[0].nuanceAr).toBe(RIGHT);

    // With no correction in between, the merged text is saved.
    await saveAgain(corrected, "شرح جديد");
    expect(await readWord(id)).toMatchObject({
      nuanceAr: "شرح جديد",
      allMeanings: corrected.allMeanings,
      examples: corrected.examples,
    });
  });

  it("keeps a type corrected while the same word was being saved again", async () => {
    const user = await addDemoUser("vocab-edit-user");
    const id = await saveAisle(user);
    const read = await readWord(id);
    await updateVocabForUser(user, { id }, { type: "slang" });
    await getDb()
      .update(schema.vocabItems)
      .set(filledVocabText([read], { item: rowToVocabDto(read), filled: { type: "idiom", nuanceAr: RIGHT } }))
      .where(eq(schema.vocabItems.id, id));
    expect(await readWord(id)).toMatchObject({ type: "slang", nuanceAr: RIGHT });
  });

  it("never changes another learner's word", async () => {
    const id = await saveAisle(await addDemoUser("vocab-edit-user"));
    const other = await addDemoUser("vocab-edit-other");
    expect(await updateVocabForUser(other, { id }, { nuanceAr: RIGHT })).toBeNull();
    expect((await readWord(id)).nuanceAr).toBe(WRONG);
  });
});

describe("PATCH /api/vocab/[id]", () => {
  const patch = (id: string, body: unknown) =>
    PATCH(
      new Request(`http://localhost/api/vocab/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
      { params: Promise.resolve({ id }) },
    );

  it("saves the correction and re-indexes a changed meaning", async () => {
    const id = await saveAisle(DEMO_USER_ID);
    const response = await patch(id, { primaryMeaningAr: "الطرقة" });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ item: { id, primaryMeaningAr: "الطرقة", nuanceAr: WRONG } });
    expect(afterTasks).toHaveLength(1);
  });

  it("rejects an empty meaning and an unknown word", async () => {
    const id = await saveAisle(DEMO_USER_ID);
    expect((await patch(id, { primaryMeaningAr: "  " })).status).toBe(400);
    expect((await patch("missing", { nuanceAr: RIGHT })).status).toBe(404);
  });
});

describe("MCP update_vocabulary_item", () => {
  const call = async (method: string, params: unknown) => {
    const response = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "x-demo-mcp": "1",
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    );
    return (await response.json()).result;
  };
  const update = (args: unknown) => call("tools/call", { name: "update_vocabulary_item", arguments: args });

  it("is listed as a write tool that needs only the word", async () => {
    const { tools } = await call("tools/list", {});
    const tool = tools.find((t: { name: string }) => t.name === "update_vocabulary_item");
    expect(tool.inputSchema.required).toEqual(["term"]);
    expect(tool.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });

  it("corrects a saved explanation", async () => {
    const id = await saveAisle(DEMO_USER_ID);
    const result = await update({ term: "aisle", explanationAr: RIGHT });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(result.content[0].text)).toMatchObject({ status: "updated", item: { id, nuanceAr: RIGHT } });
    expect((await readWord(id)).nuanceAr).toBe(RIGHT);
  });

  it("corrects the word type, but not of a logged mistake", async () => {
    const id = await saveAisle(DEMO_USER_ID);
    const result = await update({ term: "aisle", type: "idiom" });
    expect(JSON.parse(result.content[0].text)).toMatchObject({ item: { type: "idiom", nuanceAr: WRONG } });
    expect(await readWord(id)).toMatchObject({ type: "idiom", nuanceAr: WRONG });
    expect(await update({ term: "aisle", type: "correction" })).toMatchObject({ isError: true });

    await getDb().update(schema.vocabItems).set({ type: "correction" }).where(eq(schema.vocabItems.id, id));
    expect(await update({ term: "aisle", type: "word" })).toMatchObject({ isError: true });
    expect((await readWord(id)).type).toBe("correction");
  });

  it("explains what went wrong for an unknown word or an empty change", async () => {
    await saveAisle(DEMO_USER_ID);
    expect(await update({ term: "not saved", explanationAr: RIGHT })).toMatchObject({ isError: true });
    expect(await update({ term: "aisle" })).toMatchObject({ isError: true });
    expect(await update({ term: "aisle", meanings: [{ index: 9, nuanceAr: RIGHT }] })).toMatchObject({ isError: true });
  });
});
