import { describe, expect, it } from "vitest";
import { parseRssXmlFeed, parseYouTubeUrl } from "@/lib/media/parsers";
import { detectConnectedSpeech, diffDictationAttempt } from "@/lib/media/dictation";

describe("Media parsers (@/lib/media/parsers)", () => {
  describe("parseYouTubeUrl", () => {
    it("parses standard youtube.com watch URLs", () => {
      expect(parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({
        videoId: "dQw4w9WgXcQ",
        playlistId: null,
      });
    });

    it("parses youtu.be short URLs with query params like ?t=42", () => {
      expect(parseYouTubeUrl("https://youtu.be/abc123XYZ_-?t=42")).toEqual({
        videoId: "abc123XYZ_-",
        playlistId: null,
      });
    });

    it("parses youtube.com/shorts URLs", () => {
      expect(parseYouTubeUrl("https://www.youtube.com/shorts/shortId123")).toEqual({
        videoId: "shortId123",
        playlistId: null,
      });
    });

    it("parses watch URLs that include both videoId and playlistId", () => {
      expect(parseYouTubeUrl("https://www.youtube.com/watch?v=vid123&list=PLxyz")).toEqual({
        videoId: "vid123",
        playlistId: "PLxyz",
      });
    });

    it("returns null for non-YouTube URLs or invalid inputs", () => {
      expect(parseYouTubeUrl("https://example.com/foo")).toBeNull();
      expect(parseYouTubeUrl("not-a-valid-url")).toBeNull();
    });
  });

  describe("parseRssXmlFeed", () => {
    it("extracts channel title and episodes with hh:mm:ss, mm:ss, and numeric itunes:duration", () => {
      const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>All Ears English Podcast</title>
    <item>
      <title>How to Sound Natural in Meetings</title>
      <enclosure url="https://cdn.example.com/ep1.mp3" length="123456" type="audio/mpeg" />
      <pubDate>Mon, 01 May 2026 08:00:00 GMT</pubDate>
      <itunes:duration>12:34</itunes:duration>
      <description><![CDATA[Learn <b>natural</b> idioms for work.]]></description>
    </item>
    <item>
      <title>Deep Dive Connected Speech</title>
      <enclosure url="https://cdn.example.com/ep2.mp3" type="audio/mpeg" />
      <pubDate>Tue, 02 May 2026 08:00:00 GMT</pubDate>
      <itunes:duration>01:05:10</itunes:duration>
      <description>Full breakdown of linking and reductions.</description>
    </item>
    <item>
      <title>Quick Shadowing Drill</title>
      <enclosure url="https://cdn.example.com/ep3.mp3" type="audio/mpeg" />
      <pubDate>Wed, 03 May 2026 08:00:00 GMT</pubDate>
      <itunes:duration>420</itunes:duration>
      <description>Seven-minute shadowing drill.</description>
    </item>
  </channel>
</rss>`;

      const feed = parseRssXmlFeed(sampleXml);

      expect(feed.title).toBe("All Ears English Podcast");
      expect(feed.items).toHaveLength(3);

      expect(feed.items[0]).toMatchObject({
        title: "How to Sound Natural in Meetings",
        audioUrl: "https://cdn.example.com/ep1.mp3",
        pubDate: "Mon, 01 May 2026 08:00:00 GMT",
        durationSec: 12 * 60 + 34,
      });
      expect(feed.items[0].description).toContain("natural");

      expect(feed.items[1]).toMatchObject({
        title: "Deep Dive Connected Speech",
        audioUrl: "https://cdn.example.com/ep2.mp3",
        pubDate: "Tue, 02 May 2026 08:00:00 GMT",
        durationSec: 3600 + 5 * 60 + 10,
        description: "Full breakdown of linking and reductions.",
      });

      expect(feed.items[2]).toMatchObject({
        title: "Quick Shadowing Drill",
        audioUrl: "https://cdn.example.com/ep3.mp3",
        durationSec: 420,
      });
    });
  });
});

describe("Dictation & connected speech (@/lib/media/dictation)", () => {
  describe("diffDictationAttempt", () => {
    it("scores 100% on matching normalized words regardless of casing and punctuation", () => {
      const result = diffDictationAttempt(
        "We're gonna figure it out, right?",
        "were gonna figure it out right"
      );

      expect(result.accuracyPercent).toBe(100);
      expect(result.missedWeakForms).toEqual([]);
      expect(result.tokens.every((t) => t.status === "correct")).toBe(true);
      expect(result.feedbackAr.length).toBeGreaterThan(0);
    });

    it("flags missed weak forms with Egyptian Arabic connected-speech hints", () => {
      const result = diffDictationAttempt(
        "I should have been on time for the meeting.",
        "I should on time meeting"
      );

      expect(result.accuracyPercent).toBeLessThan(100);
      expect(result.missedWeakForms).toEqual(
        expect.arrayContaining(["have", "been", "for", "the"])
      );

      const haveToken = result.tokens.find((t) => t.target.toLowerCase() === "have");
      expect(haveToken?.status).toBe("missed");
      expect(haveToken?.weakFormHintAr).toMatch(/[\u0600-\u06FF]/);

      const theToken = result.tokens.find((t) => t.target.toLowerCase() === "the");
      expect(theToken?.status).toBe("missed");
      expect(theToken?.weakFormHintAr).toMatch(/[\u0600-\u06FF]/);

      expect(result.feedbackAr).toMatch(/[\u0600-\u06FF]/);
    });

    it("tracks mismatched substitutions as well as missed reductions like would've / gonna / of / to", () => {
      const result = diffDictationAttempt(
        "You would've had a cup of coffee to go.",
        "You would had a cup coffee go"
      );

      const hasMismatchOrMissed = result.tokens.some(
        (t) => t.status === "mismatch" || t.status === "missed"
      );
      expect(hasMismatchOrMissed).toBe(true);
      expect(result.missedWeakForms).toEqual(expect.arrayContaining(["of", "to"]));
    });
  });

  describe("detectConnectedSpeech", () => {
    it("detects native reductions and linking patterns with Egyptian Arabic explanations", () => {
      const patterns = detectConnectedSpeech(
        "Did you think I was gonna let me kind of explain what I would've done?"
      );

      expect(patterns.length).toBeGreaterThanOrEqual(4);
      const matched = patterns.map((p) => p.pattern.toLowerCase());
      expect(matched.some((p) => p.includes("did you") || p.includes("didja"))).toBe(true);
      expect(matched.some((p) => p.includes("gonna"))).toBe(true);
      expect(matched.some((p) => p.includes("let me"))).toBe(true);
      expect(matched.some((p) => p.includes("kind of"))).toBe(true);
      expect(matched.some((p) => p.includes("would've"))).toBe(true);

      for (const item of patterns) {
        expect(item.spokenForm.length).toBeGreaterThan(0);
        expect(item.explanationAr).toMatch(/[\u0600-\u06FF]/);
      }
    });

    it("detects wanna, should've, and sort of", () => {
      const patterns = detectConnectedSpeech(
        "I wanna know why you should've sort of paused there."
      );

      const matched = patterns.map((p) => p.pattern.toLowerCase());
      expect(matched.some((p) => p.includes("wanna"))).toBe(true);
      expect(matched.some((p) => p.includes("should've"))).toBe(true);
      expect(matched.some((p) => p.includes("sort of"))).toBe(true);
    });

    it("returns an empty array when no connected-speech reductions are present", () => {
      expect(detectConnectedSpeech("Cats sleep silently.")).toEqual([]);
    });
  });
});
