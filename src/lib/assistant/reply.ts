import "server-only";
import { askAi, type NoAiAnswer } from "@/lib/ai/ask";
import { isRateLimitError } from "@/lib/ai/cache";
import { AiQuotaExceededError, aiQuotaMessage } from "@/lib/ai/quota";
import { saveQuestion, saveReply } from "@/lib/assistant/chats";
import { buildDemoReply } from "@/lib/assistant/demo-reply";
import { buildRagContextAndRetrieve, type LearnerRagContext } from "@/lib/assistant/learner-context";
import { readPartialContent, tutorReplyShape, type TutorReply } from "@/lib/assistant/reply-shape";
import type { TutorEvent, TutorMessage } from "@/lib/assistant/types";
import { isDemoMode } from "@/lib/db";

/** How long a model may stay silent before the fallback model takes over. */
const MODEL_SILENCE_MS = 20_000;

/**
 * What the tutor knows, in words the learner could read: the model quotes these, so a field name
 * like `benchmarkDue` ends up in the reply. A starting guess is never passed on as a result.
 */
export function describeLearner(ctx: LearnerRagContext): Record<string, unknown> {
  const { snapshot } = ctx;
  const notEmpty = <T>(list: T[]) => (list.length > 0 ? list : undefined);
  return {
    "English level": snapshot.overallCefr ?? "not measured yet",
    "Level by skill": snapshot.overallCefr ? ctx.profileCefrBySkill : undefined,
    "IELTS band": snapshot.hasBandEvidence
      ? `about ${snapshot.estimatedIeltsBand.toFixed(1)} now, goal ${snapshot.targetIeltsBand.toFixed(1)} (${snapshot.ieltsTrack})`
      : "no IELTS practice or level test yet, so there is no band to quote",
    "Last level test": ctx.latestBenchmark
      ? `${ctx.latestBenchmark.title}, level ${ctx.latestBenchmark.cefrLevel}${snapshot.benchmarkDue ? ", time to take it again" : ""}`
      : "none taken yet",
    "Cards due for review now": snapshot.dueCardsCount,
    "Saved words": snapshot.vocabCount,
    "Learn units finished": `${snapshot.curriculumCompletedCount} of ${snapshot.curriculumTotalCount}`,
    "Words the learner struggles with": notEmpty(
      ctx.strugglingWords.slice(0, 5).map((v) => ({
        word: v.term,
        meaning: v.primaryMeaningAr,
        "times looked up again": v.lookupStruggleCount,
        "times forgotten": v.lapses,
      })),
    ),
    "Saved words closest to the question": notEmpty(
      ctx.topVocabMatches.slice(0, 5).map((v) => ({ word: v.term, meaning: v.primaryMeaningAr })),
    ),
    "Grammar notes closest to the question": notEmpty(
      ctx.topGrammarMatches
        .slice(0, 3)
        .map((g) => ({ rule: g.title, "common mistakes": g.commonMistakesAr })),
    ),
    "Recent speaking corrections": notEmpty(
      ctx.recentCorrections.map((c) => ({
        said: c.userSentence,
        better: c.correctedSentence,
        why: c.explanationAr,
      })),
    ),
    "Sounds to practice": notEmpty(
      ctx.weakSounds
        .filter((w) => w.errorCount > 0)
        .map((w) => ({ sound: w.label, example: w.exampleWord, tip: w.tipAr })),
    ),
    "Recent IELTS practice": notEmpty(
      ctx.recentIeltsAttempts.map((a) => `${a.section}: band ${a.bandScore}`),
    ),
    "Biggest weak points": notEmpty(ctx.weaknessInsights.slice(0, 3).map((w) => w.summaryAr)),
  };
}

const APP_GUIDE = [
  "The app's screens, for questions about how to use it:",
  "- Today: what to do next today, and the daily goal.",
  "- Learn: lessons, idioms, and the learner's own courses.",
  "- Media: videos and podcasts to listen to, with shadowing.",
  "- Speak: a conversation with a coach, and practice for single sounds.",
  "- Review: saved words and grammar that come back just before they are forgotten.",
].join("\n");

function buildTutorPrompt(question: string, history: TutorMessage[], ctx: LearnerRagContext): string {
  const conversation = history
    .map((m) => `${m.role === "user" ? "Learner" : "Coach"}: ${m.content}`)
    .join("\n");
  return [
    conversation ? `Conversation so far:\n${conversation}` : "",
    `What the app knows about the learner:\n${JSON.stringify(describeLearner(ctx), null, 2)}`,
    APP_GUIDE,
    `Learner question: "${question}"`,
    [
      "Instructions:",
      "- content: answer the question first, in natural, warm Egyptian Arabic (العامية المصرية), as short as the question allows. Plain text with line breaks, no Markdown.",
      "- Use the learner's data only where it helps the answer. Never quote a label, a field name, true/false or JSON from it; say what it means.",
      "- Never state a level, band or result that the data calls missing or not measured.",
      "- citations: up to 3 short names of the learner's own data behind the answer, in plain English. Empty when you used none.",
      "- suggestedVocab: up to 3 useful English words or phrases for this answer, with meaningAr in Egyptian Arabic and a natural exampleEn. Empty when none fits.",
    ].join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Why there is no reply, and what the learner can do about it. */
function explainFailure({ reason, error }: NoAiAnswer): string {
  if (error instanceof AiQuotaExceededError) return aiQuotaMessage(error);
  if (reason === "off") return "The AI is not set up on this server, so the tutor can't answer.";
  if (isRateLimitError(error)) {
    return "The AI service has reached its request limit for now. Wait a minute and try again. If it still fails, the limit is for the whole day.";
  }
  if (error.name === "TimeoutError") return "The AI took too long to answer. Try again.";
  return "The AI service had a problem and did not answer. Try again in a moment.";
}

/**
 * Answers one question and reports each step to `send`. It never throws, and it finishes and saves
 * the reply even when nobody listens any more, so a learner who lost the connection finds it later.
 */
export async function answerQuestion(
  params: { userId: string; chatId?: string; messageId: string; message: string },
  send: (event: TutorEvent) => void,
): Promise<void> {
  const { userId, messageId, message } = params;
  try {
    const question = await saveQuestion({ userId, chatId: params.chatId, id: messageId, content: message });
    if (!question) {
      send({ type: "error", message: "This chat is no longer there. Start a new chat and ask again." });
      return;
    }
    const { chatId, history } = question;
    send({ type: "saved", chatId });
    if (question.reply) {
      send({ type: "done", reply: question.reply });
      return;
    }

    const ctx = await buildRagContextAndRetrieve(userId, message);
    let reply: TutorReply;
    if (isDemoMode()) {
      reply = buildDemoReply(message, ctx);
    } else {
      let json = "";
      let shown = "";
      const answer = await askAi({
        task: "assistant_chat",
        userId,
        context: "general",
        prompt: buildTutorPrompt(message, history, ctx),
        shape: tutorReplyShape,
        temperature: 0.35,
        timeoutMs: MODEL_SILENCE_MS,
        uncached: true,
        stream: {
          onStart: () => {
            json = "";
            shown = "";
            send({ type: "thinking" });
          },
          onThought: (text) => send({ type: "thought", text }),
          onText: (text) => {
            json += text;
            const content = readPartialContent(json);
            if (content.length > shown.length) {
              send({ type: "text", text: content.slice(shown.length) });
              shown = content;
            }
          },
        },
      });
      if (!answer.ok) {
        send({ type: "error", message: explainFailure(answer) });
        return;
      }
      reply = answer.data;
    }
    send({ type: "done", reply: await saveReply(chatId, messageId, reply) });
  } catch (error) {
    console.error("[tutor] the question could not be answered", error);
    send({ type: "error", message: "Something went wrong on our side. Try again in a moment." });
  }
}
