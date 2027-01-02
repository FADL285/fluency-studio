import "server-only";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { fail, ok } from "@/lib/mcp/answer";
import { getKnownLevel } from "@/lib/profile/known-level";
import { getShadowingPlan, MAX_LINE_LENGTH, MAX_TITLE_LENGTH, saveShadowingPractice } from "@/lib/speaking/shadowing-practice";

const HOW_TO_SHADOW = [
  "If the learner is typing, show the lines as a short numbered list with their Arabic meaning, translating into Egyptian Arabic where meaningAr is null. Then tell them in one Egyptian Arabic sentence to open voice mode in this same chat and say \"start\". Add nothing else.",
  "In voice, say line 1 with natural rhythm and linking, then stop and wait. Don't read the list out, number the lines or explain first.",
  "After they repeat it: if it was right, say one word such as \"Good\" and go straight to the next line.",
  "If a word was wrong or missing, give one short tip in Egyptian Arabic, say only that part slowly, then the whole line again. Three tries at most, then move on.",
  "Split a line of more than about 12 words into two parts, then ask for all of it.",
  "Follow them when they ask for slower, faster, again or skip. Keep your own talk much shorter than theirs.",
  "Remember for each line whether it came out right in the end (clear) or not (again). Judge only what you heard. If you only get a transcript of their voice, you can tell wrong or missing words but not their accent, so don't praise or score the accent.",
  "At the end, tell them in one or two Egyptian Arabic sentences what went well and what to repeat, then call save_shadowing_practice. If you can't call tools in voice mode, ask them to type \"save\" in this chat after they leave it.",
  "After saving, offer another set: call get_shadowing_plan again, with the same mediaId when these lines came from a Media item.",
];

/** Lets an assistant hold shadowing (listen and repeat) with the learner and save how it went. */
export function registerShadowingTools(server: McpServer, userId: string): void {
  server.registerTool(
    "get_shadowing_plan",
    {
      title: "Get Lines to Shadow",
      description:
        "Get a short set of English lines for shadowing: you say a line and the learner repeats it. Call it when they say shadowing, listen and repeat, or want to practice pronunciation with full sentences. Without arguments the lines come from what they are studying: lines to repeat from last time, their corrected mistakes, and their lesson's words. To shadow a video, podcast or article from their Media page, pass its mediaId from mediaChoices. For a free conversation use get_speaking_plan instead.",
      inputSchema: z.object({
        mediaId: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe("Only to shadow one Media item: its mediaId from mediaChoices, in an answer of this tool without arguments."),
        fromLine: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("With mediaId: the line to start at, only when the learner asks for one (1 is the beginning). Leave it out to carry on with the lines that are not clear yet."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ mediaId, fromLine }) => {
      const [plan, learnerLevel] = await Promise.all([
        getShadowingPlan(userId, { mediaId, fromLine }),
        getKnownLevel(userId),
      ]);
      if (!plan) return fail("No lines found for this mediaId. Call get_shadowing_plan without arguments for the list.");
      return ok({ learnerLevel, ...plan, howToShadow: HOW_TO_SHADOW });
    },
  );

  server.registerTool(
    "save_shadowing_practice",
    {
      title: "Save a Shadowing Practice",
      description:
        "Save a shadowing practice you just had with the learner. Its minutes count toward their daily goal, sounds they missed go to Speak > Sounds, and lines marked again come first next time. Call it once, at the end, only for lines they really said aloud. If they go on with the same set after you saved it, send only the new lines, minutes and sounds. Don't also call save_speaking_session for it.",
      inputSchema: z.object({
        practiceId: z.string().trim().min(1).max(100).describe("The practiceId from get_shadowing_plan, the same one when you retry."),
        title: z.string().trim().min(1).max(MAX_TITLE_LENGTH).describe("The title from get_shadowing_plan."),
        lines: z
          .array(
            z.object({
              text: z.string().trim().min(1).max(MAX_LINE_LENGTH).describe("The line, exactly as get_shadowing_plan gave it."),
              result: z.enum(["clear", "again"]).describe("clear if it came out right in the end, again if not."),
            }),
          )
          .min(1)
          .max(40)
          .describe("Only the lines the learner repeated aloud. Leave out the ones you skipped."),
        durationMinutes: z.number().gt(0).max(120).describe("About how long the practice took."),
        summaryAr: z.string().trim().min(1).max(2000).describe("What went well and what to repeat, in Egyptian Arabic."),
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
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ durationMinutes, weakSounds, ...practice }) => {
      const { alreadySaved, clear, again, weakSounds: sounds } = await saveShadowingPractice(userId, {
        ...practice,
        durationSec: durationMinutes * 60,
        weakSounds: weakSounds.map(({ sound, ...rest }) => ({ ...rest, phonemeOrPattern: sound, label: sound })),
      });
      if (alreadySaved) {
        return ok({ status: "already_saved", note: "This practice was saved before. Nothing was added now. For more practice, call get_shadowing_plan for a new set." });
      }
      return ok({ status: "saved", clearLines: clear, linesForNextTime: again, weakSounds: sounds });
    },
  );
}
