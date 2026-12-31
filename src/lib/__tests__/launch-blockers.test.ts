import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as curriculumUnitPost } from "@/app/api/curriculum/[unitId]/route";
import { POST as fsrsSyncPost } from "@/app/api/fsrs/sync/route";
import { POST as mediaPost } from "@/app/api/media/route";
import { ALL_SEED_UNITS } from "@/lib/db/seed-data";
import { createDemoStudyData } from "@/lib/demo/seed-data";

describe("Audit P1 Launch Blocker Regressions (B1–B3)", () => {
  const originalDbUrl = process.env.DATABASE_URL;
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalDbUrl !== undefined) {
      process.env.DATABASE_URL = originalDbUrl;
    } else {
      delete process.env.DATABASE_URL;
    }
    if (originalGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  describe("B1: Mastery quiz completion enforcement", () => {
    const unitWithQuiz = ALL_SEED_UNITS.find((u) => u.quiz.length >= 2)!;

    it("blocks completing a quiz unit without graded answers (even if quizScore=100 is spoofed)", async () => {
      const noAnswersRes = await curriculumUnitPost(
        new Request(`http://localhost/api/curriculum/${unitWithQuiz.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "completed" }),
        }),
        { params: Promise.resolve({ unitId: unitWithQuiz.id }) },
      );
      expect(noAnswersRes.status).toBe(400);

      const spoofedScoreRes = await curriculumUnitPost(
        new Request(`http://localhost/api/curriculum/${unitWithQuiz.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "completed", quizScore: 100 }),
        }),
        { params: Promise.resolve({ unitId: unitWithQuiz.id }) },
      );
      expect(spoofedScoreRes.status).toBe(400);
    });

    it("rejects partial quiz submissions, keeps failing scores in_progress, and completes at >= 60%", async () => {
      const partialRes = await curriculumUnitPost(
        new Request(`http://localhost/api/curriculum/${unitWithQuiz.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answers: { [unitWithQuiz.quiz[0].id]: unitWithQuiz.quiz[0].correctIndex },
          }),
        }),
        { params: Promise.resolve({ unitId: unitWithQuiz.id }) },
      );
      expect(partialRes.status).toBe(400);

      const failingAnswers = Object.fromEntries(
        unitWithQuiz.quiz.map((q) => [q.id, (q.correctIndex + 1) % q.options.length]),
      );
      const failRes = await curriculumUnitPost(
        new Request(`http://localhost/api/curriculum/${unitWithQuiz.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: failingAnswers }),
        }),
        { params: Promise.resolve({ unitId: unitWithQuiz.id }) },
      );
      expect(failRes.status).toBe(200);
      const failBody = (await failRes.json()) as {
        unit: { status: string; quizScore: number | null };
      };
      expect(failBody.unit.status).toBe("in_progress");
      expect(failBody.unit.quizScore).toBe(0);

      const passingAnswers = Object.fromEntries(
        unitWithQuiz.quiz.map((q) => [q.id, q.correctIndex]),
      );
      const passRes = await curriculumUnitPost(
        new Request(`http://localhost/api/curriculum/${unitWithQuiz.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: passingAnswers }),
        }),
        { params: Promise.resolve({ unitId: unitWithQuiz.id }) },
      );
      expect(passRes.status).toBe(200);
      const passBody = (await passRes.json()) as {
        unit: { status: string; quizScore: number | null };
      };
      expect(passBody.unit.status).toBe("completed");
      expect(passBody.unit.quizScore).toBe(100);

      const retakeRes = await curriculumUnitPost(
        new Request(`http://localhost/api/curriculum/${unitWithQuiz.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: failingAnswers }),
        }),
        { params: Promise.resolve({ unitId: unitWithQuiz.id }) },
      );
      const retakeBody = (await retakeRes.json()) as { unit: { status: string } };
      expect(retakeBody.unit.status).toBe("completed");

      // "Mark In Progress" in a tab that was opened before the unit was finished.
      const staleTabRes = await curriculumUnitPost(
        new Request(`http://localhost/api/curriculum/${unitWithQuiz.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "in_progress", percentComplete: 50 }),
        }),
        { params: Promise.resolve({ unitId: unitWithQuiz.id }) },
      );
      const staleTabBody = (await staleTabRes.json()) as { unit: { status: string; percentComplete: number } };
      expect(staleTabBody.unit).toMatchObject({ status: "completed", percentComplete: 100 });
    });
  });

  describe("B2: Failed media imports fail explicitly instead of saving synthetic lessons", () => {
    it("returns 422 FETCH_FAILED for unreachable article URLs and private SSRF targets", async () => {
      const unreachableRes = await mediaPost(
        new Request("http://localhost/api/media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: "https://example.invalid/cairo-weather",
            title: "Cairo weather",
            sourceType: "article",
          }),
        }),
      );
      expect(unreachableRes.status).toBe(422);
      const unreachableBody = (await unreachableRes.json()) as { code?: string };
      expect(unreachableBody.code).toBe("FETCH_FAILED");

      const ssrfRes = await mediaPost(
        new Request("http://localhost/api/media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: "http://127.0.0.1/internal",
            sourceType: "article",
          }),
        }),
      );
      expect(ssrfRes.status).toBe(422);
      const ssrfBody = (await ssrfRes.json()) as { code?: string };
      expect(ssrfBody.code).toBe("FETCH_FAILED");
    });

    it("returns 400 INVALID_URL for non-YouTube URLs on youtube imports and 201 for pasted transcripts", async () => {
      const badYtRes = await mediaPost(
        new Request("http://localhost/api/media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: "https://not-youtube.invalid/watch?v=dQw4w9WgXcQ",
            sourceType: "youtube",
          }),
        }),
      );
      expect(badYtRes.status).toBe(400);

      const pastedRes = await mediaPost(
        new Request("http://localhost/api/media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "Verified Transcript Drill",
            sourceType: "article",
            transcriptText:
              "Connected speech links words naturally across phrases. Practicing short segments daily builds listening confidence.",
          }),
        }),
      );
      expect(pastedRes.status).toBe(201);
      const pastedBody = (await pastedRes.json()) as {
        item: { segments: Array<{ textEn: string }> };
      };
      expect(pastedBody.item.segments.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("B3: Per-item acknowledgment on offline FSRS sync", () => {
    it("returns appliedIds, duplicateIds, and unresolvedIds so unresolved reviews stay queued", async () => {
      const store = createDemoStudyData();
      const validCardId = store.cards[0]!.id;
      const missingCardId = "non-existent-card-id";
      const reviewedAt = new Date().toISOString();
      const validEntryId = `entry-${Date.now()}-valid`;
      const missingEntryId = `entry-${Date.now()}-missing`;

      const firstSyncRes = await fsrsSyncPost(
        new Request("http://localhost/api/fsrs/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reviews: [
              { id: validEntryId, cardId: validCardId, rating: "good", reviewedAt },
              { id: missingEntryId, cardId: missingCardId, rating: "hard", reviewedAt },
            ],
          }),
        }),
      );
      expect(firstSyncRes.status).toBe(200);
      const firstBody = (await firstSyncRes.json()) as {
        syncedCount: number;
        skippedCount: number;
        appliedIds: string[];
        duplicateIds: string[];
        unresolvedIds: string[];
      };

      expect(firstBody.syncedCount).toBe(1);
      expect(firstBody.skippedCount).toBe(1);
      expect(firstBody.appliedIds).toEqual([validEntryId]);
      expect(firstBody.duplicateIds).toEqual([]);
      expect(firstBody.unresolvedIds).toEqual([missingEntryId]);

      const replayRes = await fsrsSyncPost(
        new Request("http://localhost/api/fsrs/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reviews: [
              { id: validEntryId, cardId: validCardId, rating: "good", reviewedAt },
              { id: missingEntryId, cardId: missingCardId, rating: "hard", reviewedAt },
            ],
          }),
        }),
      );
      expect(replayRes.status).toBe(200);
      const replayBody = (await replayRes.json()) as {
        appliedIds: string[];
        duplicateIds: string[];
        unresolvedIds: string[];
      };
      expect(replayBody.appliedIds).toEqual([]);
      expect(replayBody.duplicateIds).toEqual([validEntryId]);
      expect(replayBody.unresolvedIds).toEqual([missingEntryId]);
    });
  });
});
