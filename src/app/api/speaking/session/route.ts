import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { askAi } from "@/lib/ai/ask";
import { resolveRequestUser } from "@/lib/auth/session";
import { studyDayKey } from "@/lib/daily-plan/activity";
import { isDemoMode } from "@/lib/db";
import {
  buildFallbackSessionReport,
  extractRuleBasedSpeakingUpgrades,
  extractUserSpeechFromTranscript,
  speakingSessionReportSchema,
  type SpeakingSessionReport,
} from "@/lib/speaking/analysis";
import {
  findLastSession,
  getPersonaById,
  getSpeakingOverviewForUser,
  saveSpeakingSessionForUser,
} from "@/lib/speaking/store";
import type { SpeakingPersonaId } from "@/lib/speaking/types";
import type { AccentPreference } from "@/lib/types/domain";

export const runtime = "nodejs";

const sessionFinalizeSchema = z
  .object({
    personaId: z
      .enum(["casual_friend", "swe_interviewer", "everyday_life", "ielts_examiner"])
      .default("casual_friend"),
    mode: z
      .enum(["live", "push_to_talk", "ielts_mock", "text"])
      .default("push_to_talk"),
    accent: z.enum(["US", "UK"]).optional(),
    topic: z.string().trim().max(200).optional(),
    /** The conversation, so finishing it again updates its session. */
    conversationId: z.string().uuid().optional(),
    durationSec: z.number().min(0).max(7200).optional().default(60),
    turns: z
      .array(
        z.object({
          role: z.enum(["user", "coach"]),
          textEn: z.string().trim().min(1),
          createdAt: z.string().optional(),
          /** The learner typed this turn, so nobody heard it. */
          typed: z.boolean().optional(),
        }),
      )
      .max(100)
      .optional(),
    transcript: z.string().trim().max(25_000).optional(),
  })
  .refine(
    (data) =>
      Boolean(
        (data.turns && data.turns.length > 0) || data.transcript?.trim(),
      ),
    {
      message: "Provide session 'turns' or 'transcript' to finalize.",
    },
  );

/** Starts the id of every session of a conversation. The learner is part of it, so nobody can reach another's. */
function conversationKey(userId: string, conversationId: string): string {
  return `talk-${createHash("sha256").update(JSON.stringify([userId, conversationId])).digest("hex")}-`;
}

/** How long a conversation went on after its last save, so an earlier day's minutes don't count again. */
function secondsSpokenSince(savedAt: Date, turns: { createdAt?: string }[]): number {
  const times = turns
    .map((turn) => Date.parse(turn.createdAt ?? ""))
    .filter((time) => time > savedAt.getTime());
  return times.length > 1 ? Math.round((Math.max(...times) - Math.min(...times)) / 1000) : 0;
}

/** The fallback report never replaces what was found before; it only adds to it. */
function keepSavedFeedback(
  report: SpeakingSessionReport,
  saved: NonNullable<Awaited<ReturnType<typeof findLastSession>>>,
): void {
  const known = new Set(saved.corrections.map((item) => item.userSentence.toLowerCase()));
  report.corrections = [
    ...speakingSessionReportSchema.shape.corrections.parse(saved.corrections),
    ...report.corrections.filter((item) => !known.has(item.userSentence.toLowerCase())),
  ];
  report.summaryAr = saved.feedbackAr;
  report.estimatedBand = saved.estimatedBand ?? report.estimatedBand;
  report.cefrEstimate = saved.cefrEstimate ?? report.cefrEstimate;
}

/** Whether the text has this word or phrase, whatever its case and punctuation. */
function mentions(text: string, phrase: string): boolean {
  const plain = (value: string) => ` ${(value.toLowerCase().match(/[a-z']+/g) ?? []).join(" ")} `;
  return plain(phrase).trim() !== "" && plain(text).includes(plain(phrase));
}

async function analyzeSessionWithAi(params: {
  userId: string;
  userOnlyText: string;
  spokenText: string;
  typedText: string;
  fullTranscript: string;
  personaId: SpeakingPersonaId;
  accent: AccentPreference;
}): Promise<SpeakingSessionReport | null> {
  const persona = getPersonaById(params.personaId);

  const prompt = [
    `Analyze the learner's English speaking session below.`,
    `Scenario / Persona: ${persona.name} (${persona.cefrFocus})`,
    `Target Accent: ${params.accent === "UK" ? "British English (UK)" : "American English (US)"}`,
    "",
    `Full Transcript:\n${params.fullTranscript}`,
    "",
    `Learner Utterances Only:\n${params.userOnlyText}`,
    ...(params.typedText
      ? ["", `Typed, not spoken, so never take a pronunciation weak sound from these lines:\n${params.typedText}`]
      : []),
    "",
    "Instructions:",
    "- Extract every grammar, vocabulary, phrasing, or pronunciation error the learner made.",
    "- For each mistake, provide 'userSentence' (what they actually said), 'correctedSentence' (how a confident native speaker would say it), 'errorType', 'severity', and 'explanationAr' in natural conversational Egyptian Arabic (العامية المصرية).",
    "- Identify up to 3 recurring pronunciation weak sounds, only where the transcript shows one, such as a word written down as a similar-sounding wrong word (e.g., '/θ/ vs /s/', '/p/ vs /b/', 'Schwa /ə/', 'Word Stress & Linking').",
    "- Estimate IELTS Band (0-9 in 0.5 increments) and CEFR level (A1-C2), plus an encouraging Egyptian Arabic summaryAr.",
  ].join("\n");

  const answer = await askAi({
    task: "speaking_session_report",
    userId: params.userId,
    context: "speaking",
    prompt,
    shape: speakingSessionReportSchema,
    temperature: 0.25,
  });
  if (!answer.ok) return null;
  const report = answer.data;

  // Merge any deterministic L1 rule hits that aren't already represented
  const ruleHits = extractRuleBasedSpeakingUpgrades(params.userOnlyText);
  const existingKeys = new Set(
    report.corrections.map((c) => c.userSentence.toLowerCase()),
  );
  const mergedCorrections = [
    ...report.corrections,
    ...ruleHits.filter((hit) => !existingKeys.has(hit.userSentence.toLowerCase())),
  ];

  return {
    ...report,
    corrections: mergedCorrections,
    // The prompt rules out typed lines, but the AI can still take a word from one.
    detectedWeakSounds: report.detectedWeakSounds.filter(
      ({ exampleWord }) => !mentions(params.typedText, exampleWord) || mentions(params.spokenText, exampleWord),
    ),
  };
}

/**
 * GET /api/speaking/session
 * Lists recent speaking sessions, Native Upgrade error log corrections, and weak sounds.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const overview = await getSpeakingOverviewForUser(user.id);
  return NextResponse.json(overview, { status: 200 });
}

/**
 * POST /api/speaking/session
 * Finalizes a speaking session, extracts corrections + weak sounds, persists them, and returns the report.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = sessionFinalizeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid speaking session payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const persona = getPersonaById(data.personaId);
  const accent: AccentPreference = data.accent ?? persona.defaultAccent;

  const fullTranscript =
    data.transcript?.trim() ||
    (data.turns ?? [])
      .map((t) => `${t.role === "user" ? "User" : "Coach"}: ${t.textEn}`)
      .join("\n");

  const userOnlyText =
    data.turns && data.turns.some((t) => t.role === "user")
      ? data.turns
          .filter((t) => t.role === "user")
          .map((t) => t.textEn)
          .join("\n")
      : extractUserSpeechFromTranscript(fullTranscript);

  const learnerTurns = (data.turns ?? []).filter((turn) => turn.role === "user");
  const textOf = (turns: typeof learnerTurns) => turns.map((turn) => turn.textEn).join("\n");
  const typedText = textOf(learnerTurns.filter((turn) => turn.typed));
  const spokenText = typedText ? textOf(learnerTurns.filter((turn) => !turn.typed)) : userOnlyText;

  const aiReport =
    userOnlyText.trim()
      ? await analyzeSessionWithAi({
          userId: user.id,
          userOnlyText,
          spokenText,
          typedText,
          fullTranscript,
          personaId: data.personaId,
          accent,
        })
      : null;
  const key = data.conversationId && conversationKey(user.id, data.conversationId);
  const saved = key ? await findLastSession(user.id, key) : null;
  // Finished again with nothing new said: the same practice, on the day it took place.
  const repeated = saved?.transcript === fullTranscript ? saved : null;
  // Otherwise one session per study day: a conversation carried on tomorrow is practice then too.
  const sessionId = key && (repeated?.id ?? `${key}${studyDayKey(new Date())}`);

  const carriedOn = saved !== null && saved.id !== sessionId;
  const durationSec =
    repeated?.durationSec ??
    (carriedOn ? secondsSpokenSince(saved.createdAt, data.turns ?? []) : data.durationSec);

  const report = aiReport ?? buildFallbackSessionReport({
    userOnlyText,
    spokenText,
    personaId: data.personaId,
    accent,
  });
  if (!aiReport && saved && saved.id === sessionId) keepSavedFeedback(report, saved);
  // Without the AI the sounds are guessed from spelling, and nobody hears a typed conversation.
  // Neither is an error. In Demo Mode the guess is the sample that stands in for the AI.
  const heard = data.mode !== "text" && (aiReport !== null || isDemoMode());

  const persisted = await saveSpeakingSessionForUser({
    ...(sessionId && { id: sessionId, replace: true }),
    createdAt: repeated?.createdAt,
    // A conversation that was only typed until now had no sounds to count yet.
    countWeakSounds: !saved || saved.mode === "text",
    userId: user.id,
    personaId: data.personaId,
    mode: data.mode,
    accent,
    topic: data.topic,
    transcript: fullTranscript,
    durationSec,
    summaryAr: report.summaryAr,
    estimatedBand: report.estimatedBand,
    cefrEstimate: report.cefrEstimate,
    corrections: report.corrections,
    detectedWeakSounds: heard ? report.detectedWeakSounds : [],
  });

  return NextResponse.json(persisted, { status: 201 });
}
