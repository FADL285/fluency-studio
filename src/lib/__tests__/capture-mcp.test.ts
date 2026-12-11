import { describe, expect, it } from "vitest";
import { captureRequestSchema, mcpToolSchemas } from "@/features/capture/schemas";

describe("Capture & MCP Zod schemas (@/features/capture/schemas)", () => {
  describe("captureRequestSchema", () => {
    it("accepts a text capture payload with sourceType and contextSentence", () => {
      const parsed = captureRequestSchema.safeParse({
        text: "play it by ear",
        sourceType: "gemini_app",
        contextSentence: "Let us play it by ear.",
      });

      expect(parsed.success).toBe(true);
    });

    it("accepts a URL-only capture payload", () => {
      const parsed = captureRequestSchema.safeParse({
        url: "https://example.com/article",
      });

      expect(parsed.success).toBe(true);
    });

    it("rejects an empty object or whitespace-only text", () => {
      expect(captureRequestSchema.safeParse({}).success).toBe(false);
      expect(captureRequestSchema.safeParse({ text: "   " }).success).toBe(false);
    });
  });

  describe("mcpToolSchemas", () => {
    it("validates save_vocabulary_item with required term", () => {
      expect(
        mcpToolSchemas.save_vocabulary_item.safeParse({
          term: "cut corners",
          contextSentence: "They cut corners on testing.",
        }).success,
      ).toBe(true);

      expect(mcpToolSchemas.save_vocabulary_item.safeParse({}).success).toBe(false);
      expect(mcpToolSchemas.save_vocabulary_item.safeParse({ term: "   " }).success).toBe(false);
    });

    it("validates log_grammar_mistake with required userSentence and correctedSentence", () => {
      expect(
        mcpToolSchemas.log_grammar_mistake.safeParse({
          userSentence: "I am agree with you",
          correctedSentence: "I agree with you",
        }).success,
      ).toBe(true);

      expect(
        mcpToolSchemas.log_grammar_mistake.safeParse({
          userSentence: "I am agree with you",
        }).success,
      ).toBe(false);

      expect(
        mcpToolSchemas.log_grammar_mistake.safeParse({
          correctedSentence: "I agree with you",
        }).success,
      ).toBe(false);
    });

    it("validates search_study_notes with required query", () => {
      expect(
        mcpToolSchemas.search_study_notes.safeParse({ query: "phrasal verbs" }).success,
      ).toBe(true);

      expect(mcpToolSchemas.search_study_notes.safeParse({}).success).toBe(false);
      expect(mcpToolSchemas.search_study_notes.safeParse({ query: "  " }).success).toBe(false);
    });

    it("validates get_weaknesses with optional limit", () => {
      expect(mcpToolSchemas.get_weaknesses.safeParse({}).success).toBe(true);
      expect(mcpToolSchemas.get_weaknesses.safeParse({ limit: 5 }).success).toBe(true);
      expect(mcpToolSchemas.get_weaknesses.safeParse({ limit: -1 }).success).toBe(false);
      expect(mcpToolSchemas.get_weaknesses.safeParse({ limit: "five" }).success).toBe(false);
    });
  });
});
