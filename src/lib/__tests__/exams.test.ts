// @vitest-environment node
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as answerPost } from "@/app/api/exams/[examId]/answer/route";
import { DELETE as examDelete, GET as examGet } from "@/app/api/exams/[examId]/route";
import { POST as retakePost } from "@/app/api/exams/[examId]/retakes/route";
import { POST as readPost } from "@/app/api/exams/read/route";
import { GET as examsGet, POST as examsPost } from "@/app/api/exams/route";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { askAi } from "@/lib/ai/ask";
import { DEMO_USER } from "@/lib/auth/session";
import { countTalksSince, getStudyActivity } from "@/lib/daily-plan/activity";
import { getDb, schema } from "@/lib/db";
import { compareByText } from "@/lib/exams/compare";
import type { ExamQuestion } from "@/lib/exams/schemas";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: () => undefined };
});
vi.mock("@/lib/ai/ask", { spy: true });

const raw = async (name: string, args: unknown = {}) => {
  const response = await mcpPost(
    new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: { "x-demo-mcp": "1", "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }),
  );
  return (await response.json()).result;
};
const call = async (name: string, args: unknown = {}) => {
  const result = await raw(name, args);
  expect(result.isError, result.content[0].text).toBeFalsy();
  return JSON.parse(result.content[0].text);
};
const post = (body: unknown) =>
  new Request("http://localhost:3000/api/exams", { method: "POST", body: JSON.stringify(body) });
const at = (examId: string) => ({ params: Promise.resolve({ examId }) });

const mistake = (n: number, severity = "medium") => ({
  userSentence: `I wrong number ${n}`,
  correctedSentence: `I am right number ${n}`,
  explanationAr: "محتاجين am هنا.",
  errorType: "grammar",
  severity,
});
const today = new Date().toISOString().slice(0, 10);
const exam = (over: object = {}) => ({
  title: "Level 9 speaking exam",
  takenOn: today,
  score: "78/100",
  summaryAr: "كويس جدًا.",
  strengths: ["كلامك واضح"],
  weakPoints: ["الـ articles", "زمن الماضي"],
  questions: [
    {
      question: "How do you handle stress?",
      answer: "I wrong number 1 and I wrong number 2.",
      suggestedAnswer: "I am right number 1.",
      explanationAr: "الجملة محتاجة فعل.",
      mistakes: [mistake(1, "low"), mistake(2)],
    },
    {
      question: "Describe your last trip.",
      answer: "I wrong number 3.",
      suggestedAnswer: "I am right number 3.",
      explanationAr: "",
      mistakes: [mistake(3, "high"), mistake(4, "high")],
    },
  ],
  ...over,
});
const corrections = () => getDb().select().from(schema.speakingCorrections);
const cards = () => getDb().select().from(schema.vocabItems).where(eq(schema.vocabItems.type, "correction"));

beforeEach(async () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.mocked(askAi).mockReset();
  vi.mocked(askAi).mockResolvedValue({ ok: false, reason: "off", error: new Error("off") });
  const db = getDb();
  await db.delete(schema.examRetakes);
  await db.delete(schema.exams);
  await db.delete(schema.speakingCorrections);
  await db.delete(schema.speakingSessions);
  await db.delete(schema.journalEntries);
  await db.delete(schema.courses);
  await db.delete(schema.fsrsCards);
  await db.delete(schema.vocabItems);
});

describe("save_exam", () => {
  it("saves the exam once, logs its mistakes and makes cards of the three most serious", async () => {
    const saved = await call("save_exam", exam());
    expect(saved).toMatchObject({ status: "saved", questions: 2, mistakesLogged: 4 });
    expect(saved.cardsForReview).toEqual(["I am right number 3", "I am right number 4", "I am right number 2"]);
    expect(await call("save_exam", exam({ title: " level 9  Speaking exam" }))).toMatchObject({
      status: "already_saved",
      examId: saved.examId,
    });
    expect(await corrections()).toHaveLength(4);
    expect(await cards()).toHaveLength(3);

    const { exam: full } = await call("get_exams", { examId: saved.examId });
    expect(full).toMatchObject({ ...exam(), course: null, retakes: [] });
  });

  it("logs a mistake once when two exams that share it are saved at the same time", async () => {
    await Promise.all([call("save_exam", exam()), call("save_exam", exam({ title: "Mock exam" }))]);
    expect(await getDb().select().from(schema.exams)).toHaveLength(2);
    expect(await corrections()).toHaveLength(4);
    expect((await cards()).every((card) => card.lookupStruggleCount === 0)).toBe(true);
  });

  it("adds nothing twice when the exam was saved as a speaking practice before", async () => {
    await call("save_speaking_session", {
      topic: "Level 9 speaking exam",
      spoken: true,
      durationMinutes: 10,
      transcript: "Coach: How do you handle stress?\nUser: I wrong number 1.",
      summaryAr: "تمام",
      estimatedBand: 6,
      cefrEstimate: "B1",
      corrections: [mistake(1), mistake(2), { ...mistake(3), correctedSentence: "Said another way" }, mistake(4)],
    });
    const before = await cards();
    const saved = await call("save_exam", exam());
    expect(saved).toMatchObject({ mistakesLogged: 0, cardsForReview: [] });
    expect(await corrections()).toHaveLength(4);
    expect(await cards()).toEqual(before);
  });

  it("logs nothing when told the mistakes were saved, and links a course by its title", async () => {
    await call("add_lesson", { courseTitle: "Pro English", createCourse: true, lessonTitle: "One", words: [{ term: "risk", meaningAr: "خطر" }] });
    expect((await raw("save_exam", exam({ courseTitle: "Other" }))).content[0].text).toContain('"Pro English"');
    await call("save_exam", exam({ courseTitle: "pro english", mistakesSavedBefore: true }));
    expect(await corrections()).toHaveLength(0);
    expect((await call("get_exams")).exams).toMatchObject([
      { course: { title: "Pro English" }, questionCount: 2, mistakeCount: 4, retakeCount: 0, fixedCount: null },
    ]);
  });

  it("puts the weak points of a recent exam in the speaking plan, and drops an old one", async () => {
    await call("save_exam", exam({ takenOn: "2020-01-01", title: "Old" }));
    expect((await call("get_speaking_plan")).lastExam).toBeNull();
    await call("save_exam", exam());
    await call("save_exam", exam({ takenOn: "2099-01-01", title: "Wrong year", weakPoints: ["المستقبل"] }));
    expect((await call("get_speaking_plan")).lastExam).toEqual({
      title: "Level 9 speaking exam",
      weakPoints: ["الـ articles", "زمن الماضي"],
    });
  });
});

describe("retakes", () => {
  const retake = (over: object = {}) => ({
    id: "0b9d5f5e-5f0c-4d5e-9d59-6d3b2a2f1c11",
    durationSec: 240,
    answers: [
      { question: 0, answer: "I am right number 1.", oldMistakes: ["fixed", "repeated"], newMistakes: [mistake(9), mistake(2)] },
    ],
    ...over,
  });

  it("counts as one talk with its minutes, and logs only new mistakes", async () => {
    const { examId } = await call("save_exam", exam());
    const { weeklyMinutes } = await getStudyActivity(getDb(), DEMO_USER.id);
    expect((await retakePost(post(retake()), at(examId))).status).toBe(201);
    expect((await retakePost(post(retake()), at(examId))).status).toBe(201);
    const now = await getStudyActivity(getDb(), DEMO_USER.id);
    expect(now.weeklyMinutes - weeklyMinutes).toBe(4);
    expect(await countTalksSince(getDb(), DEMO_USER.id, new Date(Date.now() - 60_000))).toEqual({ talks: 1, conversations: 0 });
    expect(await corrections()).toHaveLength(5);
    expect(await cards()).toHaveLength(3);
    expect((await call("get_exams")).exams).toMatchObject([{ retakeCount: 1, fixedCount: 1 }]);
  });

  it("refuses answers that don't fit the exam, and an id used for another one", async () => {
    const { examId } = await call("save_exam", exam());
    const { examId: other } = await call("save_exam", exam({ title: "Another" }));
    const [answer] = retake().answers;
    expect((await retakePost(post(retake({ answers: [{ ...answer, question: 2 }] })), at(examId))).status).toBe(409);
    expect((await retakePost(post(retake({ answers: [answer, answer] })), at(examId))).status).toBe(409);
    expect((await retakePost(post(retake({ answers: [] })), at(examId))).status).toBe(400);
    expect((await retakePost(post(retake()), at("nope"))).status).toBe(404);
    await retakePost(post(retake()), at(examId));
    expect((await retakePost(post(retake()), at(other))).status).toBe(409);
  });

  it("saves one held by an assistant once, and keeps its time when the exam is removed", async () => {
    const { examId } = await call("save_exam", exam());
    const args = { examId, retakeId: "first", durationMinutes: 5, answers: [{ question: 1, answer: "I am right number 3" }] };
    expect(await call("save_exam_retake", args)).toEqual({ status: "saved" });
    expect(await call("save_exam_retake", args)).toEqual({ status: "already_saved" });
    const { exam: full } = await call("get_exams", { examId });
    expect(full.retakes[0].answers[0].oldMistakes).toEqual(["not_used", "not_used"]);

    expect((await examDelete(post({}), at(examId))).status).toBe(200);
    expect((await examGet(post({}), at(examId))).status).toBe(404);
    expect(await getDb().select().from(schema.examRetakes)).toMatchObject([{ examId: null, durationSec: 300 }]);
    expect(await corrections()).toHaveLength(4);
  });
});

describe("another learner's exam", () => {
  it("can't be read, answered, retaken or removed", async () => {
    const db = getDb();
    await db.insert(schema.users).values({ id: "other", name: "Other", email: "other@example.com" }).onConflictDoNothing();
    await db.insert(schema.exams).values({ id: "theirs", userId: "other", title: "Theirs", takenOn: today, questions: exam().questions as ExamQuestion[] });
    expect((await examGet(post({}), at("theirs"))).status).toBe(404);
    expect((await examDelete(post({}), at("theirs"))).status).toBe(404);
    expect((await answerPost(post({ question: 0, text: "Hi" }), at("theirs"))).status).toBe(404);
    expect((await raw("get_exams", { examId: "theirs" })).isError).toBe(true);
    expect((await (await examsGet(post({}))).json()).exams).toEqual([]);
  });
});

describe("checking a new answer", () => {
  const answer = async (examId: string, body: object) => {
    const response = await answerPost(post({ question: 0, ...body }), at(examId));
    return { status: response.status, body: await response.json() };
  };

  it("without the AI, keeps a typed answer with what the text shows and refuses a recording", async () => {
    const { examId } = await call("save_exam", exam());
    expect(await answer(examId, { text: "Well, I am right number 1. But I wrong number 2!" })).toMatchObject({
      status: 200,
      body: { checked: false, result: { question: 0, oldMistakes: ["fixed", "repeated"], newMistakes: [], feedbackAr: "" } },
    });
    expect((await answer(examId, { audioBase64: "AAAA" })).status).toBe(503);
    expect((await answer(examId, {})).status).toBe(400);
    expect((await answer(examId, { question: 7, text: "Hi" })).status).toBe(404);
  });

  it("keeps what the AI heard in a recording, and nothing from a silent one", async () => {
    const { examId } = await call("save_exam", exam());
    const heard = { spoke: true, transcript: "I am right", feedbackAr: "أحسن", oldMistakes: ["fixed", "not_used"], newMistakes: [] };
    vi.mocked(askAi).mockResolvedValue({ ok: true, data: heard, cached: false, model: "test" });
    expect((await answer(examId, { audioBase64: "AAAA" })).body).toEqual({
      checked: true,
      result: { question: 0, answer: "I am right", feedbackAr: "أحسن", oldMistakes: ["fixed", "not_used"], newMistakes: [] },
    });
    vi.mocked(askAi).mockResolvedValue({ ok: true, data: { ...heard, spoke: false }, cached: false, model: "test" });
    expect((await answer(examId, { audioBase64: "AAAA" })).status).toBe(422);
  });

  it("tells a mistake from a correction that holds the same words", () => {
    const question = {
      mistakes: [{ userSentence: "I am agree", correctedSentence: "I agree" }, { userSentence: "agree", correctedSentence: "agree with" }],
    } as ExamQuestion;
    expect(compareByText(question, "Yes, I am agree with you")).toEqual(["repeated", "fixed"]);
    expect(compareByText(question, "I agree, totally")).toEqual(["fixed", "repeated"]);
    const walk = { mistakes: [{ userSentence: "go for walk", correctedSentence: "go for a walk" }] } as ExamQuestion;
    expect(compareByText(walk, "I go for a walk every day, but sometimes I go for walk after work.")).toEqual(["repeated"]);
    expect(compareByText(walk, "I go for a walk. Go for a walk!")).toEqual(["fixed"]);
    const happy = { mistakes: [{ userSentence: "I am", correctedSentence: "I am happy" }] } as ExamQuestion;
    expect(compareByText(happy, "I am happy. I am happy.")).toEqual(["fixed"]);
    expect(compareByText(question, "I disagree")).toEqual(["not_used", "not_used"]);
  });
});

describe("reading an exam", () => {
  const text = "Q: How do you handle stress at work? A: I am go walking every day.";

  it("returns what the AI found, dated today when the text has no day, and saves nothing", async () => {
    vi.mocked(askAi).mockResolvedValue({ ok: true, data: { isExam: true, exam: exam({ takenOn: "", title: "" }) }, cached: false, model: "test" });
    const response = await readPost(post({ text }));
    const { exam: found } = await response.json();
    expect(found).toMatchObject({ title: "My exam", takenOn: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
    expect(await getDb().select().from(schema.exams)).toHaveLength(0);
    expect((await examsPost(post(found))).status).toBe(201);
    expect((await examsPost(post(found))).status).toBe(200);
  });

  it("refuses a text without an exam, one that is too short, and answers when the AI is off", async () => {
    expect((await readPost(post({ text }))).status).toBe(503);
    expect((await readPost(post({ text: "short" }))).status).toBe(400);
    vi.mocked(askAi).mockResolvedValue({
      ok: true,
      data: { isExam: false, exam: exam({ title: "", takenOn: "", questions: [] }) },
      cached: false,
      model: "test",
    });
    expect((await readPost(post({ text }))).status).toBe(422);
  });
});
