import "server-only";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { after } from "next/server";
import { z } from "zod";
import { indexImportedItems } from "@/lib/capture/bulk-capture";
import { cefrLevelSchema } from "@/lib/capture/schemas";
import { fail, ok } from "@/lib/mcp/answer";
import { getKnownLevel } from "@/lib/profile/known-level";
import { MAX_CARDS_PER_SESSION, saveAssistantSession } from "@/lib/speaking/assistant-session";
import { getPracticePlan } from "@/lib/speaking/practice-plan";

const HOW_TO_PRACTICE = [
  "Tell the learner in one or two short sentences what you'll practice, then start with a question about the topic.",
  "Speak natural English at their level (learnerLevel, or judge it from their answers when it is null), 2 to 4 sentences a turn, and end with a question so they do most of the talking.",
  "Ask questions that make them use the words and grammar, one or two at a time. Don't read the list out.",
  "Give them chances to say the old mistakes correctly.",
  "When secondRound is set, tell them this is the second try: bring them back to what they said in it, and ask questions whose natural answer is one of its corrected sentences. Don't read the corrections out first.",
  "Correct only what blocks understanding or repeats, briefly, and keep the rest for the end. Remember what they said word for word.",
  "When they want to stop, tell them in Egyptian Arabic what went well and the main things to fix, then call save_speaking_session. If you can't call tools in voice mode, ask them to type \"save the session\" in this chat after they leave it.",
  "After saving, call get_speaking_plan again. When it has secondRound, offer to do the same conversation once more now, because the second try is what makes the corrections stick.",
];

const saveSessionSchema = z.object({
  topic: z.string().trim().min(1).max(200).describe("What the conversation was about, in English."),
  scenario: z
    .enum(["casual_friend", "swe_interviewer", "everyday_life", "ielts_examiner"])
    .default("casual_friend")
    .describe("The closest kind of conversation."),
  spoken: z.boolean().describe("true if the learner spoke in voice mode, false if they typed."),
  durationMinutes: z.number().min(0).max(120).describe("About how long the practice took."),
  transcript: z
    .string()
    .trim()
    .min(1)
    .max(60_000)
    .describe(
      'The conversation, one turn per line, starting with "User:" or "Coach:". Keep the learner\'s words exactly as they said them, mistakes included. Your own turns may be shortened.',
    ),
  summaryAr: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .describe("Feedback for the learner in Egyptian Arabic: what went well and what to work on."),
  estimatedBand: z.number().min(0).max(9).describe("Your honest IELTS speaking estimate, in steps of 0.5."),
  cefrEstimate: cefrLevelSchema.describe("Your CEFR estimate of this conversation."),
  corrections: z
    .array(
      z.object({
        userSentence: z.string().trim().min(1).max(500).describe("What the learner said."),
        correctedSentence: z.string().trim().min(1).max(500).describe("How a native speaker would say it."),
        explanationAr: z.string().trim().min(1).max(1000).describe("Why, in Egyptian Arabic."),
        errorType: z.enum(["grammar", "vocab", "phrasing", "pronunciation"]).default("grammar"),
        severity: z.enum(["low", "medium", "high"]).default("medium"),
      }),
    )
    .max(30)
    .default([])
    .describe("Every real mistake, the most important first. Leave it empty if there were none."),
  weakSounds: z
    .array(
      z.object({
        sound: z.string().trim().min(1).max(80).describe('The sound they missed, such as "/p/ vs /b/" or "/θ/ vs /s/".'),
        exampleWord: z.string().trim().min(1).max(80).describe("The word where it happened."),
        tipAr: z.string().trim().min(1).max(500).describe("How to say it, in Egyptian Arabic."),
      }),
    )
    .max(3)
    .default([])
    .describe(
      "Only sounds you heard them get wrong, or that the voice transcript shows as a similar-sounding wrong word. Never guess from spelling.",
    ),
});

/** Lets an assistant hold a speaking practice with the learner and save it to the Speak page. */
export function registerSpeakingTools(server: McpServer, userId: string): void {
  server.registerTool(
    "get_speaking_plan",
    {
      title: "Get Today's Speaking Plan",
      description:
        "Get what the learner should practice speaking now: the topic, words and grammar of the lesson they are studying today, words they struggle with, mistakes to stop repeating, weak sounds and the weak points of their last exam. After their first conversation of the day it also returns secondRound: what they said and the corrections, to talk about the same things again and say them better. Call it when they want to practice speaking or ask what to talk about, then hold the conversation yourself.",
      inputSchema: z.object({
        lessonId: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .optional()
          .describe("Only to practice a lesson other than today's: its id from list_courses."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ lessonId }) => {
      const [plan, learnerLevel] = await Promise.all([getPracticePlan(userId, { lessonId }), getKnownLevel(userId)]);
      if (!plan) return fail("Lesson not found. Use list_courses to find it.");
      return ok({
        topic: plan.lesson?.title ?? "Open conversation about the learner's day, work and plans",
        learnerLevel,
        ...plan,
        howToPractice: HOW_TO_PRACTICE,
      });
    },
  );

  server.registerTool(
    "save_speaking_session",
    {
      title: "Save a Speaking Session",
      description: `Save a speaking practice you just had with the learner, so it shows on their Speak page like a practice held there. Call it once, at the end, and only for a conversation that really took place. Send all corrections here and don't repeat them with log_grammar_mistake: the ${MAX_CARDS_PER_SESSION} most serious become review cards and the rest are only logged.`,
      inputSchema: saveSessionSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ scenario, durationMinutes, estimatedBand, weakSounds, ...session }) => {
      const { cardItemIds, cards, ...saved } = await saveAssistantSession(userId, {
        ...session,
        personaId: scenario,
        durationSec: durationMinutes * 60,
        estimatedBand: Math.round(estimatedBand * 2) / 2,
        weakSounds: weakSounds.map(({ sound, ...rest }) => ({ ...rest, phonemeOrPattern: sound, label: sound })),
      });
      if (saved.alreadySaved) {
        return ok({ status: "already_saved", note: "This conversation was saved before. Nothing was added now." });
      }
      if (cardItemIds.length > 0) after(() => indexImportedItems(userId, { vocabIds: cardItemIds, grammarIds: [] }));
      return ok({
        status: "saved",
        correctionsSaved: saved.correctionsSaved,
        cardsForReview: cards,
        weakSounds: saved.weakSounds,
      });
    },
  );
}
