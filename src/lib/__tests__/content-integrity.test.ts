import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ALL_SEED_UNITS } from "@/lib/db/seed-data";
import { createDemoStudyData } from "@/lib/demo/seed-data";
import {
  EFSET_QUICK_QUESTIONS,
  IELTS_LISTENING_DRILLS,
  IELTS_READING_DRILLS,
  IELTS_WRITING_PROMPTS,
} from "@/lib/ielts/content";
import {
  CURATED_PODCAST_FEEDS,
  CURATED_YOUTUBE_CHANNELS,
  SEEDED_MEDIA_ITEMS,
} from "@/lib/media/catalog";
import { getWeakSoundsForUser } from "@/lib/speaking/weak-sounds";

describe("Base Content & Resource Integrity", () => {
  const originalDbUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    if (originalDbUrl !== undefined) {
      process.env.DATABASE_URL = originalDbUrl;
    } else {
      delete process.env.DATABASE_URL;
    }
  });

  it("validates all 52 curriculum units have valid quizzes and HTTPS refs, and any video is a curated one", () => {
    expect(ALL_SEED_UNITS).toHaveLength(52);

    const curatedIds = new Set(
      CURATED_YOUTUBE_CHANNELS.map((channel) => channel.sampleVideoId),
    );
    const nonTedCuratedIds = CURATED_YOUTUBE_CHANNELS.filter(
      (channel) => channel.id !== "yt-ted-ed",
    ).map((channel) => channel.sampleVideoId);

    const usedVideoIds = new Set<string>();

    for (const unit of ALL_SEED_UNITS) {
      expect(unit.quiz.length).toBeGreaterThan(0);
      for (const question of unit.quiz) {
        expect(question.correctIndex).toBeGreaterThanOrEqual(0);
        expect(question.correctIndex).toBeLessThan(question.options.length);
      }

      expect(unit.sourceReferences.length).toBeGreaterThan(0);
      for (const ref of unit.sourceReferences) {
        expect(ref.url.startsWith("https://")).toBe(true);
      }

      // No curated video teaches these exact idioms, so those units carry none.
      if (unit.track === "expressions") {
        expect(unit.youtubeVideoId).toBeUndefined();
        continue;
      }
      expect(typeof unit.youtubeVideoId).toBe("string");
      expect(curatedIds.has(unit.youtubeVideoId!)).toBe(true);
      usedVideoIds.add(unit.youtubeVideoId!);
    }

    for (const id of nonTedCuratedIds) {
      expect(usedVideoIds.has(id)).toBe(true);
    }
  });

  it("teaches each idiom and binomial once, with its situation and a dictionary entry", () => {
    const units = ALL_SEED_UNITS.filter((unit) => unit.track === "expressions");
    expect(new Set(units.map((unit) => unit.expressionKind))).toEqual(
      new Set(["idiom", "binomial"]),
    );

    const otherTerms = ALL_SEED_UNITS.filter((unit) => unit.track !== "expressions").flatMap(
      (unit) => unit.vocab.map((item) => item.term.toLowerCase()),
    );
    const items = units.flatMap((unit) => unit.vocab);
    const terms = items.map((item) => item.term.toLowerCase());
    expect(new Set([...terms, ...otherTerms]).size).toBe(terms.length + new Set(otherTerms).size);

    for (const item of items) {
      expect(item.whenAr, item.term).toMatch(/[\u0600-\u06FF]/);
      expect(item.dictionaryUrl, item.term).toMatch(/^https:\/\/dictionary\.cambridge\.org\//);
    }
    for (const unit of units.filter((u) => u.expressionKind === "binomial")) {
      for (const item of unit.vocab) expect(item.term).toMatch(/ (and|or) /);
    }
  });

  it("ensures corrected IPA, URLs, and Arabic coaching copy across seed, demo, and speaking modules", () => {
    const b1Unit3 = ALL_SEED_UNITS.find((u) => u.id === "gen-b1-3");
    const processVocab = b1Unit3?.vocab.find((v) => v.term === "process");
    expect(processVocab?.ipa).toBe("/ˈprəʊses/ (UK) · /ˈprɑːses/ (US)");

    const interviewsUnit = ALL_SEED_UNITS.find((u) => u.id === "biz-be-6");
    expect(
      interviewsUnit?.sourceReferences.some((r) => r.url.includes("english-for-emails")),
    ).toBe(false);
    expect(
      interviewsUnit?.sourceReferences.some((r) => r.url.includes("job-interviews")),
    ).toBe(true);

    const seedText = JSON.stringify(ALL_SEED_UNITS);
    expect(seedText).not.toContain("/prəˈses/");
    expect(seedText).not.toContain("أطبيعي");
    expect(seedText).not.toContain("وتعاير");
    expect(seedText).not.toContain("بتنسي");
    expect(seedText).not.toContain("مفشوخ");

    const demoStore = createDemoStudyData();
    const demoText = JSON.stringify(demoStore);
    expect(demoText).not.toContain("demo1");
    expect(demoText).not.toContain("أطبيعي");

    const speakingAnalysisSource = readFileSync(
      path.join(process.cwd(), "src/lib/speaking/analysis.ts"),
      "utf8",
    );
    expect(speakingAnalysisSource).not.toContain("أطبيعي");
  });

  it("stratifies Quick EF SET across A2-C2 and keeps IELTS Reading/Listening/Writing drills valid", () => {
    const bandCounts = EFSET_QUICK_QUESTIONS.reduce<Record<string, number>>(
      (acc, q) => {
        acc[q.cefrBand] = (acc[q.cefrBand] ?? 0) + 1;
        return acc;
      },
      {},
    );
    expect(bandCounts).toEqual({
      A2: 1,
      B1: 2,
      B2: 2,
      C1: 2,
      C2: 1,
    });

    expect(IELTS_READING_DRILLS.length).toBeGreaterThanOrEqual(4);
    for (const drill of IELTS_READING_DRILLS) {
      for (const q of drill.questions) {
        expect(q.options).toContain(q.correctAnswer);
      }
    }

    expect(IELTS_LISTENING_DRILLS.length).toBeGreaterThanOrEqual(4);
    for (const drill of IELTS_LISTENING_DRILLS) {
      for (const q of drill.questions) {
        expect(q.options).toContain(q.correctAnswer);
      }
    }

    expect(
      IELTS_WRITING_PROMPTS.some((p) => p.id === "ac-t1-energy-share"),
    ).toBe(false);
    expect(
      IELTS_WRITING_PROMPTS.some((p) => p.id === "ac-t1-urban-transit"),
    ).toBe(true);
  });

  it("verifies podcast RSS feeds, graded A2-B1 listening bridge media, and speaking weak-sound presets", async () => {
    const easyStoriesFeed = CURATED_PODCAST_FEEDS.find(
      (feed) => feed.id === "feed-easy-stories",
    );
    expect(easyStoriesFeed?.rssUrl).toBe("https://feeds.megaphone.fm/GLSS2276105381");

    const culipsFeed = CURATED_PODCAST_FEEDS.find(
      (feed) => feed.id === "feed-culips",
    );
    expect(culipsFeed?.rssUrl).toBe("https://esl.culips.com/feed/podcast/");

    const levels = new Set(SEEDED_MEDIA_ITEMS.map((item) => item.cefrLevel));
    expect(levels.has("A2")).toBe(true);
    expect(levels.has("B1")).toBe(true);

    for (const item of SEEDED_MEDIA_ITEMS) {
      for (const check of item.comprehensionCheck ?? []) {
        expect(check.correctIndex).toBeGreaterThanOrEqual(0);
        expect(check.correctIndex).toBeLessThan(check.options.length);
      }
      if (item.id.startsWith("media-bridge-")) {
        expect(item.youtubeVideoId).toBeNull();
        const lastEndSec = item.segments[item.segments.length - 1]?.endSec;
        expect(item.durationSec).toBe(lastEndSec);
      }
    }

    const weakSounds = await getWeakSoundsForUser("demo-user");
    for (const sound of weakSounds) expect(sound.drillSentences.length).toBeGreaterThan(0);
    const weakText = JSON.stringify(weakSounds);
    expect(weakText).not.toContain("أطبيعي");
    expect(
      weakSounds.some((sound) => sound.phonemeOrPattern.includes("/v/")),
    ).toBe(true);
    expect(
      weakSounds.some((sound) => sound.phonemeOrPattern.includes("/æ/")),
    ).toBe(true);
  });
});
