import {
  ThinkingLevel,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type GoogleGenAI,
} from "@google/genai";
import { claimAiRequest } from "@/lib/ai/quota";

/**
 * How much each task may think. Thinking tokens bill at the output rate and
 * `gemini-helium` thinks at `high` unless told otherwise, so every task must
 * pick a level here: `low` for lookups, extraction and chat, `medium` where
 * the model has to judge the learner's English against a scale.
 */
const AI_TASK_THINKING = {
  word_lookup: ThinkingLevel.LOW,
  highlight_action: ThinkingLevel.LOW,
  session_extract: ThinkingLevel.LOW,
  assistant_chat: ThinkingLevel.LOW,
  speaking_turn: ThinkingLevel.LOW,
  speaking_journal: ThinkingLevel.LOW,
  journal_transcribe: ThinkingLevel.LOW,
  business_rewrite: ThinkingLevel.LOW,
  certificate_extract: ThinkingLevel.LOW,
  exam_read: ThinkingLevel.LOW,
  media_translate_segments: ThinkingLevel.LOW,
  media_auto_quiz: ThinkingLevel.LOW,
  media_dictation_coach: ThinkingLevel.LOW,
  shadowing_evaluate: ThinkingLevel.MEDIUM,
  sound_check: ThinkingLevel.MEDIUM,
  exam_answer: ThinkingLevel.MEDIUM,
  speaking_session_report: ThinkingLevel.MEDIUM,
  ielts_writing_grade: ThinkingLevel.MEDIUM,
  ielts_speaking_grade: ThinkingLevel.MEDIUM,
} as const satisfies Record<string, ThinkingLevel>;

export type AiTask = keyof typeof AI_TASK_THINKING;

/**
 * The level to send, or `undefined` to keep the model's own default: Flash-Lite
 * already defaults to `minimal`, and Gemini 1.x and 2.x reject thinking levels.
 */
export function thinkingLevelFor(task: AiTask, model: string): ThinkingLevel | undefined {
  if (/flash-lite|gemini-[12]\./.test(model)) return undefined;
  return AI_TASK_THINKING[task];
}

/** One line per call, so the logs show which feature spends the tokens. Never logs content. */
function logUsage(
  task: AiTask,
  model: string,
  usage: GenerateContentResponse["usageMetadata"],
): void {
  console.info(
    "[ai-usage]",
    JSON.stringify({
      task,
      model,
      input: usage?.promptTokenCount ?? 0,
      output: usage?.candidatesTokenCount ?? 0,
      thinking: usage?.thoughtsTokenCount ?? 0,
    }),
  );
}

/**
 * The one way to call a Gemini text model: counts the call against the learner's daily
 * limit (throws `AiQuotaExceededError` past it), applies the task's thinking level and
 * logs its tokens.
 */
export async function generateForTask(
  ai: GoogleGenAI,
  /** The learner the call is for; it counts against their daily limit. */
  userId: string,
  task: AiTask,
  request: GenerateContentParameters,
): Promise<GenerateContentResponse> {
  await claimAiRequest(userId);
  const thinkingLevel = thinkingLevelFor(task, request.model);
  const response = await ai.models.generateContent({
    ...request,
    config: {
      ...request.config,
      ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    },
  });
  logUsage(task, request.model, response.usageMetadata);
  return response;
}

export interface StreamHandlers {
  onText: (text: string) => void;
  /** A piece of the model's summary of its thinking. Models that don't think never call it. */
  onThought: (text: string) => void;
}

/**
 * `generateForTask` for an answer that is shown while it is written. Returns the whole text.
 * `idleMs` limits the silence, not the whole answer: a long one may keep going.
 */
export async function streamForTask(
  ai: GoogleGenAI,
  userId: string,
  task: AiTask,
  request: GenerateContentParameters,
  handlers: StreamHandlers,
  idleMs: number,
): Promise<string> {
  await claimAiRequest(userId);
  const thinkingLevel = thinkingLevelFor(task, request.model);
  const silence = new AbortController();
  let timer = setTimeout(() => silence.abort(), idleMs);
  let answer = "";
  let usage: GenerateContentResponse["usageMetadata"];
  try {
    const stream = await ai.models.generateContentStream({
      ...request,
      config: {
        ...request.config,
        ...(thinkingLevel ? { thinkingConfig: { thinkingLevel, includeThoughts: true } } : {}),
        abortSignal: silence.signal,
      },
    });
    for await (const chunk of stream) {
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), idleMs);
      usage = chunk.usageMetadata ?? usage;
      for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
        if (!part.text) continue;
        if (part.thought) {
          handlers.onThought(part.text);
        } else {
          answer += part.text;
          handlers.onText(part.text);
        }
      }
    }
  } catch (error) {
    // The SDK's own abort error differs by stage; the fallback looks for this one.
    if (silence.signal.aborted) throw new DOMException(`${request.model} went silent.`, "TimeoutError");
    throw error;
  } finally {
    clearTimeout(timer);
  }
  logUsage(task, request.model, usage);
  return answer;
}
