import { DefaultScheduler, Rating, State } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import {
  applyStruggleBoost,
  createInitialFsrsCard,
  previewReviewIntervals,
  reviewFsrsCard,
  wasJustForgotten,
} from "@/lib/fsrs/scheduler";
import type { FsrsCardDto } from "@/lib/types/domain";

describe("FSRS scheduler (@/lib/fsrs/scheduler)", () => {
  const fixedNow = new Date("2026-05-01T10:00:00.000Z");

  it("createInitialFsrsCard returns a valid FsrsCardDto in New state (state: 0, reps: 0, lapses: 0)", async () => {
    const card = await createInitialFsrsCard({
      id: "card-1",
      userId: "user-1",
      itemType: "vocab",
      itemId: "vocab-1",
      now: fixedNow,
    });

    expect(card).toMatchObject({
      id: "card-1",
      userId: "user-1",
      itemType: "vocab",
      itemId: "vocab-1",
      state: 0,
      reps: 0,
      lapses: 0,
    });
    expect(Number.isNaN(new Date(card.due).getTime())).toBe(false);
    expect(card.lastReview).toBeNull();
  });

  it("previewReviewIntervals returns human-readable non-empty intervals for all 4 ratings", async () => {
    const card = await createInitialFsrsCard({
      id: "card-2",
      userId: "user-1",
      itemType: "vocab",
      itemId: "vocab-2",
      now: fixedNow,
    });

    const intervals = await previewReviewIntervals(card, fixedNow);

    expect(Object.keys(intervals).sort()).toEqual(["again", "easy", "good", "hard"]);
    for (const key of ["again", "hard", "good", "easy"] as const) {
      expect(typeof intervals[key]).toBe("string");
      expect(intervals[key].trim().length).toBeGreaterThan(0);
    }
  });

  it("reviewFsrsCard schedules nextCard with incremented reps, future due date, and revlog", async () => {
    const initialCard = await createInitialFsrsCard({
      id: "card-3",
      userId: "user-1",
      itemType: "grammar",
      itemId: "grammar-1",
      now: fixedNow,
    });

    const result = await reviewFsrsCard(initialCard, "good", fixedNow);

    expect(result.nextCard.reps).toBe(initialCard.reps + 1);
    expect(new Date(result.nextCard.due).getTime()).toBeGreaterThanOrEqual(fixedNow.getTime());
    expect(result.nextCard.lastReview).toBeTruthy();
    expect(typeof result.revlog.rating).toBe("number");
    expect(Number.isNaN(new Date(result.revlog.reviewedAt).getTime())).toBe(false);
  });

  it("reviewFsrsCard schedules easy at least as far out as good on a new card", async () => {
    const initialCard = await createInitialFsrsCard({
      id: "card-4",
      userId: "user-1",
      itemType: "vocab",
      itemId: "vocab-4",
      now: fixedNow,
    });

    const goodRes = await reviewFsrsCard(initialCard, "good", fixedNow);
    const easyRes = await reviewFsrsCard(initialCard, "easy", fixedNow);

    expect(new Date(easyRes.nextCard.due).getTime()).toBeGreaterThanOrEqual(
      new Date(goodRes.nextCard.due).getTime(),
    );
  });

  it("applyStruggleBoost pulls a far-future due date closer without mutating reps or lapses", async () => {
    const tenDaysMs = 10 * 24 * 60 * 60 * 1000;
    const originalDue = new Date(fixedNow.getTime() + tenDaysMs).toISOString();
    const card: FsrsCardDto = {
      id: "card-5",
      userId: "user-1",
      itemType: "vocab",
      itemId: "vocab-5",
      state: 2,
      due: originalDue,
      stability: 12.5,
      difficulty: 4.2,
      elapsedDays: 3,
      scheduledDays: 10,
      reps: 4,
      lapses: 1,
      lastReview: "2026-04-21T10:00:00.000Z",
    };

    const boosted = await applyStruggleBoost(card, fixedNow);
    const boostedDueMs = new Date(boosted.due).getTime();
    const originalDueMs = new Date(originalDue).getTime();

    expect(boosted.reps).toBe(4);
    expect(boosted.lapses).toBe(1);
    expect(boostedDueMs).toBeGreaterThanOrEqual(fixedNow.getTime());
    expect(boostedDueMs).toBeLessThan(originalDueMs);
    expect(boostedDueMs).toBeLessThanOrEqual(fixedNow.getTime() + tenDaysMs / 2);
    expect(card.due).toBe(originalDue);
  });

  it("wasJustForgotten is true only after Again, on every kind of card", async () => {
    const ratings = ["again", "hard", "good", "easy"] as const;
    const fresh = await createInitialFsrsCard({ id: "c", userId: "u", itemType: "vocab", itemId: "v", now: fixedNow });
    expect(wasJustForgotten(fresh)).toBe(false);
    const walk = async (card: FsrsCardDto, depth: number): Promise<void> => {
      for (const rating of ratings) {
        const { nextCard } = await reviewFsrsCard(card, rating, new Date(Math.max(Date.parse(card.due), fixedNow.getTime())));
        expect(wasJustForgotten(nextCard), `${rating} from state ${card.state}`).toBe(rating === "again");
        if (depth > 1) await walk(nextCard, depth - 1);
      }
    };
    await walk(fresh, 4);
  });

  it("applyStruggleBoost keeps a card on its learning step", async () => {
    const at = (minutes: number) => new Date(fixedNow.getTime() + minutes * 60_000);
    const fresh = await createInitialFsrsCard({ id: "c", userId: "u", itemType: "vocab", itemId: "v", now: fixedNow });
    const { nextCard: secondStep } = await reviewFsrsCard(fresh, "good", fixedNow);
    const lookedUp = await applyStruggleBoost(secondStep, at(2));
    expect(lookedUp.due).toBe(secondStep.due);
    expect((await reviewFsrsCard(lookedUp, "good", at(10))).nextCard.state).toBe(2);
  });

  it("applyStruggleBoost never pushes due further out when card is already due soon or overdue", async () => {
    const overdueCard: FsrsCardDto = {
      id: "card-6",
      userId: "user-1",
      itemType: "vocab",
      itemId: "vocab-6",
      state: 2,
      due: new Date(fixedNow.getTime() - 2 * 60 * 60 * 1000).toISOString(),
      stability: 3,
      difficulty: 5,
      elapsedDays: 1,
      scheduledDays: 1,
      reps: 2,
      lapses: 0,
      lastReview: "2026-04-29T10:00:00.000Z",
    };

    const boosted = await applyStruggleBoost(overdueCard, fixedNow);

    expect(new Date(boosted.due).getTime()).toBeLessThanOrEqual(
      new Date(overdueCard.due).getTime(),
    );
    expect(boosted.reps).toBe(overdueCard.reps);
    expect(boosted.lapses).toBe(overdueCard.lapses);
  });

  it("schedules like ts-fsrs does when it keeps the learning step itself", async () => {
    const scheduler = await DefaultScheduler({ version: "FSRS-6", enableShortTerm: true });
    const grades = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const;
    const keys = ["again", "hard", "good", "easy"] as const;

    // Every order of four ratings, each given when the card is due.
    for (let n = 0; n < keys.length ** 4; n += 1) {
      const ratings = [0, 1, 2, 3].map((place) => keys[Math.floor(n / 4 ** place) % 4]);
      let now = fixedNow;
      let expected = scheduler.newCard({ now, cardId: "card-steps" });
      let card = await createInitialFsrsCard({ id: "card-steps", userId: "user-1", itemType: "vocab", itemId: "v", now });
      for (const rating of ratings) {
        // The one case the stored card can't tell apart (see learningStepOf).
        if (rating === "hard" && expected.state === State.Learning && expected.learningStep === 1) break;
        expected = scheduler.review({ card: expected, now, grade: grades[rating] }).card;
        card = (await reviewFsrsCard(card, rating, now)).nextCard;
        expect({ state: card.state, due: card.due }, ratings.join(" > ")).toEqual({
          state: expected.state,
          due: expected.dueAt.toISOString(),
        });
        now = expected.dueAt;
      }
    }
  });

  it("gives a forgotten new card ten more minutes before it waits a day", async () => {
    const card = await createInitialFsrsCard({ id: "c", userId: "u", itemType: "vocab", itemId: "v", now: fixedNow });
    const { nextCard } = await reviewFsrsCard(card, "again", fixedNow);
    expect((await previewReviewIntervals(nextCard, new Date(nextCard.due))).good).toBe("10m");
  });
});
