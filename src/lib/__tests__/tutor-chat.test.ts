import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Handlers = { onText: (text: string) => void; onThought: (text: string) => void };
const holder = vi.hoisted(() => ({
  streamForTask: vi.fn(),
  demo: false,
  userId: "tutor-mona",
  after: vi.fn(),
}));
vi.mock("@/lib/ai/generate", () => ({ streamForTask: holder.streamForTask }));
vi.mock("@/lib/ai/key", () => ({ geminiApiKey: () => "test-key" }));
vi.mock("@/lib/ai/embeddings", () => ({ generateEmbedding768: async () => null, cosineSimilarity: () => 0 }));
// The data still lives in the local demo database; only what the app believes about it changes.
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  isDemoMode: () => holder.demo,
}));
vi.mock("@/lib/auth/session", () => ({ resolveRequestUser: async () => ({ id: holder.userId }) }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: holder.after,
}));

import { POST } from "@/app/api/assistant/route";
import { AiQuotaExceededError } from "@/lib/ai/quota";
import { deleteTutorChat, getTutorChat, getTutorChats } from "@/lib/assistant/chats";
import { answerQuestion, describeLearner } from "@/lib/assistant/reply";
import { buildRagContextAndRetrieve } from "@/lib/assistant/learner-context";
import { readPartialContent } from "@/lib/assistant/reply-shape";
import type { TutorEvent } from "@/lib/assistant/types";
import { getDb, schema } from "@/lib/db";

const MONA = "tutor-mona";
const ALI = "tutor-ali";
const { streamForTask } = holder;

const ANSWER = {
  content: "استخدم \"since\" مع نقطة البداية.\nمثلاً: since 2023.",
  citations: ["Grammar: Present Perfect"],
  suggestedVocab: [{ term: "since", meaningAr: "من ساعة", exampleEn: "I've lived here since 2023." }],
};

/** A model that writes its JSON a few characters at a time. */
function writes(answer: unknown) {
  return async (_ai: unknown, _user: string, _task: string, _request: unknown, handlers: Handlers) => {
    const json = JSON.stringify(answer);
    handlers.onThought("Looking at the tenses");
    for (let i = 0; i < json.length; i += 7) handlers.onText(json.slice(i, i + 7));
    return json;
  };
}

async function ask(message: string, options: { id?: string; chatId?: string; userId?: string } = {}) {
  const events: TutorEvent[] = [];
  const messageId = options.id ?? crypto.randomUUID();
  const chatId = options.chatId ?? crypto.randomUUID();
  await answerQuestion(
    { userId: options.userId ?? MONA, chatId, messageId, message },
    (event) => events.push(event),
  );
  return { events, messageId, chatId, last: events.at(-1)! };
}

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  holder.demo = false;
  streamForTask.mockReset();
  streamForTask.mockImplementation(writes(ANSWER));
  const db = getDb();
  for (const [id, name] of [[MONA, "Mona"], [ALI, "Ali"]]) {
    await db.delete(schema.users).where(eq(schema.users.id, id));
    await db.insert(schema.users).values({ id, name, email: `${id}@example.com`, emailVerified: true });
  }
});

describe("a tutor reply", () => {
  it("arrives in pieces that add up to the saved reply", async () => {
    const { events, chatId, last } = await ask("When do I use since?");
    const text = events.flatMap((event) => (event.type === "text" ? [event.text] : []));
    expect(text.length).toBeGreaterThan(3);
    expect(text.join("")).toBe(ANSWER.content);
    expect(events.slice(0, 3).map((event) => event.type)).toEqual(["saved", "thinking", "thought"]);
    expect(last).toMatchObject({ type: "done", reply: ANSWER });
    expect((await getTutorChat(MONA, chatId))?.messages.map((m) => m.content)).toEqual([
      "When do I use since?",
      ANSWER.content,
    ]);
  });

  it("starts over when the fallback model takes over", async () => {
    streamForTask.mockImplementationOnce(async (_a, _u, _t, _r, handlers: Handlers) => {
      handlers.onText('{"content":"نص ناقص');
      throw new DOMException("silent", "TimeoutError");
    });
    const { events, last } = await ask("When do I use since?");
    const restart = events.findLastIndex((event) => event.type === "thinking");
    const text = events.slice(restart).flatMap((event) => (event.type === "text" ? [event.text] : []));
    expect(text.join("")).toBe(ANSWER.content);
    expect(last.type).toBe("done");
  });

  it("reads the earlier messages of its own chat only", async () => {
    const first = await ask("My first question");
    await ask("A question in another chat");
    await ask("And now?", { chatId: first.chatId });
    const { contents } = streamForTask.mock.calls.at(-1)![3];
    expect(contents).toContain("Learner: My first question");
    expect(contents).not.toContain("another chat");
  });
});

describe("a question the AI could not answer", () => {
  it.each([
    ["the service is out of requests", Object.assign(new Error("RESOURCE_EXHAUSTED"), { status: 429 }), /request limit/],
    ["both models are silent", new DOMException("silent", "TimeoutError"), /took too long/],
    ["the learner used today's requests", new AiQuotaExceededError(50), /used today's 50 AI requests/],
    ["anything else breaks", new Error("boom"), /had a problem/],
  ])("is kept and says why when %s", async (_why, error, message) => {
    streamForTask.mockRejectedValue(error);
    const { chatId, last } = await ask("Keep me");
    expect(last).toEqual({ type: "error", message: expect.stringMatching(message) });
    expect((await getTutorChat(MONA, chatId))?.messages.map((m) => m.content)).toEqual(["Keep me"]);
  });

  it("is answered once when asked again, without a second copy", async () => {
    streamForTask.mockRejectedValue(new Error("boom"));
    const failed = await ask("Keep me");
    streamForTask.mockReset();
    streamForTask.mockImplementation(writes(ANSWER));

    const again = await ask("Keep me", { id: failed.messageId, chatId: failed.chatId });
    // The reply was ready but never reached the learner: it must not cost another request.
    const third = await ask("Keep me", { id: failed.messageId });
    expect(third.last).toEqual(again.last);
    expect(streamForTask).toHaveBeenCalledTimes(1);
    expect((await getTutorChat(MONA, failed.chatId))?.messages).toHaveLength(2);
  });
});

describe("the chat history", () => {
  it("lists each chat by its first question, newest first, and skips chats nobody wrote in", async () => {
    const db = getDb();
    // What older versions left behind: one fixed title and a made-up greeting.
    await db.insert(schema.assistantThreads).values([
      { id: "old-chat", userId: MONA, title: "Personal RAG AI Coach", contextType: "rag_coach", updatedAt: new Date("2026-12-01") },
      { id: "only-greeting", userId: MONA, title: "Personal RAG AI Coach", contextType: "general" },
    ]);
    await db.insert(schema.assistantMessages).values([
      { id: "welcome-old-chat", threadId: "old-chat", role: "assistant", content: "أهلاً يا بطل", createdAt: new Date("2026-12-01T10:00:00Z") },
      { id: "old-question", threadId: "old-chat", role: "user", content: "An old question", createdAt: new Date("2026-12-01T10:01:00Z") },
      { id: "welcome-only-greeting", threadId: "only-greeting", role: "assistant", content: "أهلاً يا بطل" },
    ]);
    const recent = await ask("A new question");
    await ask("A follow-up", { chatId: recent.chatId });

    const { chats, latest } = await getTutorChats(MONA);
    expect(chats.map((chat) => chat.title)).toEqual(["A new question", "An old question"]);
    expect(latest?.messages).toHaveLength(4);
    expect((await getTutorChat(MONA, "old-chat"))?.messages.map((m) => m.id)).toEqual(["old-question"]);

    // Answering the first question late moves it down, but the chat keeps its name.
    await ask("Asked later", { chatId: "old-chat" });
    await ask("An old question", { chatId: "old-chat", id: "old-question" });
    const [answered] = (await getTutorChats(MONA)).chats;
    expect(answered).toMatchObject({ id: "old-chat", title: "An old question" });
  });

  it("keeps a late reply with its question, and the chat's name when a question is asked again", async () => {
    const chatId = crypto.randomUUID();
    let finishFirst = () => {};
    const firstMayFinish = new Promise<void>((resolve) => (finishFirst = resolve));
    streamForTask.mockImplementationOnce(async (...args: Parameters<ReturnType<typeof writes>>) => {
      await firstMayFinish;
      return writes({ ...ANSWER, content: "رد الأول" })(...args);
    });
    const first = ask("First", { chatId });
    await vi.waitFor(() => expect(streamForTask).toHaveBeenCalledTimes(1));
    await ask("Second", { chatId });
    finishFirst();
    await first;
    const contents = async () => (await getTutorChat(MONA, chatId))?.messages.map((m) => m.content);
    expect(await contents()).toEqual(["First", "رد الأول", "Second", ANSWER.content]);

    const other = crypto.randomUUID();
    streamForTask.mockRejectedValueOnce(new Error("boom"));
    const failed = await ask("Failed first", { chatId: other });
    await ask("Then this", { chatId: other });
    await ask("Failed first", { chatId: other, id: failed.messageId });
    expect((await getTutorChats(MONA)).chats[0].title).toBe("Failed first");
  });

  it("is closed to other learners", async () => {
    const mona = await ask("Private");
    expect(await getTutorChat(ALI, mona.chatId)).toBeNull();
    expect(await deleteTutorChat(ALI, mona.chatId)).toBe(false);
    expect((await ask("Hi", { userId: ALI, chatId: mona.chatId })).last.type).toBe("error");
    expect((await ask("Private", { userId: ALI, id: mona.messageId })).events.map((e) => e.type)).toEqual(["error"]);
    expect((await getTutorChat(MONA, mona.chatId))?.messages).toHaveLength(2);

    expect(await deleteTutorChat(MONA, mona.chatId)).toBe(true);
    expect((await getTutorChats(MONA)).chats).toEqual([]);
  });
});

it("saves the reply even when the learner's connection drops", async () => {
  const response = await POST(
    new Request("http://localhost/api/assistant", {
      method: "POST",
      body: JSON.stringify({ message: "Still there?", chatId: crypto.randomUUID(), messageId: crypto.randomUUID() }),
    }),
  );
  await response.body!.cancel();
  await holder.after.mock.calls.at(-1)![0]();
  expect((await getTutorChats(MONA)).latest?.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
});

it("tells the tutor nothing measured about a new learner, and never a field name", async () => {
  const facts = JSON.stringify(describeLearner(await buildRagContextAndRetrieve(MONA, "How do I use the app?")));
  expect(facts).toContain("not measured yet");
  expect(facts).not.toMatch(/benchmarkDue|B1|B2|band \d|about \d/);
});

it.each([
  ['{"con', ""],
  ['{"content": "', ""],
  ['{"content":"a\\', "a"],
  ['{"content":"a\\u06', "a"],
  ['{"content":"a\\n\\"b\\" c', 'a\n"b" c'],
  ['{"content":"done","citations":["x"]}', "done"],
])("reads what is written so far of %s", (json, content) => {
  expect(readPartialContent(json)).toBe(content);
});
