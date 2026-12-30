import { NextResponse } from "next/server";
import { z } from "zod";
import { askAi, refusalFor, type AiAnswer } from "@/lib/ai/ask";
import { readBase64Upload, type AiAttachment } from "@/lib/ai/attachment";
import { resolveRequestUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/db";
import { buildTurnMicroTipAr } from "@/lib/speaking/analysis";
import { coachPlanInstructions } from "@/lib/speaking/practice-plan";
import { getPersonaById } from "@/lib/speaking/store";
import { MAX_HISTORY_TURNS, type SpeakingPersonaId, type SpeakingTurnMessage } from "@/lib/speaking/types";
import type { AccentPreference } from "@/lib/types/domain";

export const runtime = "nodejs";

const turnRequestSchema = z
  .object({
    personaId: z
      .enum(["casual_friend", "swe_interviewer", "everyday_life", "ielts_examiner"])
      .default("casual_friend"),
    history: z
      .array(
        z.object({
          role: z.enum(["user", "coach"]),
          textEn: z.string().trim().min(1),
          createdAt: z.string().optional(),
        }),
      )
      .max(MAX_HISTORY_TURNS)
      .default([]),
    /** How many answers the learner gave so far, also those before `history`. */
    answersBefore: z.number().int().nonnegative().optional(),
    /** The conversation this turn carries on. The first turn has none yet. */
    conversationId: z.string().uuid().optional(),
    userText: z.string().trim().max(3000).optional(),
    audioBase64: z.string().max(15_000_000).optional(),
    mimeType: z.string().trim().max(120).optional(),
    accent: z.enum(["US", "UK"]).optional(),
  })
  .refine(
    (data) => Boolean(data.userText?.trim() || data.audioBase64?.trim()),
    {
      message: "Provide either 'userText' or 'audioBase64' for a speaking turn.",
    },
  );

const geminiTurnOutputSchema = z.object({
  userTranscript: z.string().trim().min(1),
  coachReplyEn: z.string().trim().min(1),
  coachTipAr: z.string().trim().min(1),
});

function buildDemoTranscriptForAudioTurn(
  personaId: SpeakingPersonaId,
  userTurnCount: number,
): string {
  const samples: Record<SpeakingPersonaId, string[]> = {
    casual_friend: [
      "Honestly my week has been pretty busy, yesterday I go to the office early to wrap up a release.",
      "I very like working with my team, though sometimes we get swamped before Fridays.",
      "This weekend I plan to catch up with friends and play it by ear.",
    ],
    swe_interviewer: [
      "Recently we noticed a database bottleneck on checkout, so I am agree with adding a caching layer.",
      "Yesterday I discuss about the latency metrics with our backend lead and we rolled out an index.",
      "I think the biggest tradeoff was keeping the cache fresh without adding extra complexity.",
    ],
    everyday_life: [
      "I just moved to this area last week and I very like the coffee shops around here.",
      "Can you recommend me a quiet spot where I can take a couple of video calls?",
      "Thanks! I will check it out later today after I finish grabbing lunch.",
    ],
    ielts_examiner: [
      "I live in a lively neighborhood with plenty of cafes, and I very like how walkable it is.",
      "One challenge is the morning traffic, which can be a bottleneck when people commute.",
      "In the long run, I think investing in public transit makes cities much more comfortable.",
    ],
  };

  const pool = samples[personaId];
  return pool[userTurnCount % pool.length];
}

function buildPersonaFallbackReply(params: {
  personaId: SpeakingPersonaId;
  accent: AccentPreference;
  userTranscript: string;
  userTurnCount: number;
}): string {
  const lower = params.userTranscript.toLowerCase();
  const userTurnIndex = params.userTurnCount;
  const isUk = params.accent === "UK";

  if (params.personaId === "swe_interviewer") {
    if (/(cache|redis|database|query|latency|bottleneck|slow|api)/.test(lower)) {
      return "That's a really practical example. How did you measure the improvement after shipping that change, and did you have to watch out for stale data or cache invalidation edge cases?";
    }
    if (/(team|stakeholder|pm|deadline|disagree|review|pr|conflict)/.test(lower)) {
      return "I appreciate how clearly you framed the collaboration side. When someone pushes back on your approach during a design or PR review, how do you usually reach alignment?";
    }
    const sweFollowUps = [
      "Good point — walking through the constraints first really helps. What was the hardest technical tradeoff you had to justify to the rest of the team?",
      "Makes total sense. Looking back at that project, is there anything you would architect differently if traffic grew tenfold?",
      "Thanks for breaking that down. Switching gears slightly: how do you balance moving fast on features with keeping test coverage solid?",
    ];
    return sweFollowUps[userTurnIndex % sweFollowUps.length];
  }

  if (params.personaId === "ielts_examiner") {
    if (userTurnIndex === 0) {
      return "Thank you. Staying with that topic for a moment, how has your neighborhood or daily routine changed over the past few years?";
    }
    if (userTurnIndex === 1) {
      return "Now let's move to Part 2. Imagine you need to describe a skill or project you learned recently — what was it, why did you choose it, and how has it helped you?";
    }
    return "That's an interesting perspective for Part 3. To what extent do you think technology makes everyday communication easier or more stressful in modern cities?";
  }

  if (params.personaId === "everyday_life") {
    if (/(coffee|cafe|food|lunch|eat|tea|spot|place)/.test(lower)) {
      return isUk
        ? "Oh, lovely! There's a brilliant little spot just around the corner with proper flat whites and quiet tables. Do you usually prefer working from cafes or staying at home?"
        : "Oh nice! There's actually a great little coffee spot two blocks down with fast Wi-Fi and plenty of outlets. Do you usually work better in cafes or at home?";
    }
    if (/(train|bus|traffic|airport|travel|walk|city)/.test(lower)) {
      return "Yeah, getting around during rush hour can definitely test your patience! How long does your commute usually take on a normal weekday?";
    }
    return isUk
      ? "Fair enough, that sounds quite sensible! By the way, have you had a chance to explore much of the area this week, or has work kept you flat out?"
      : "Totally fair! By the way, have you had a chance to explore much of the neighborhood yet, or have you been pretty swamped with work?";
  }

  // casual_friend
  if (/(work|office|release|bug|code|project|meeting|swamped)/.test(lower)) {
    return "Oof, sounds like work has been nonstop! Whenever things get that busy, do you manage to unplug in the evenings or does your brain stay stuck on the tasks?";
  }
  if (/(weekend|friends|coffee|movie|gym|dinner|travel)/.test(lower)) {
    return "That sounds awesome honestly — you definitely earned a proper break. What kind of thing helps you recharge fastest after a hectic week?";
  }
  const friendFollowUps = [
    "Haha, I totally get where you're coming from! What ended up being the highlight of your week so far?",
    "For sure, that makes complete sense. If you had a free afternoon with zero deadlines tomorrow, what would you do first?",
    "Wait, really? Tell me a bit more about how that played out!",
  ];
  return friendFollowUps[userTurnIndex % friendFollowUps.length];
}

async function askCoach(params: {
  userId: string;
  personaId: SpeakingPersonaId;
  accent: AccentPreference;
  history: SpeakingTurnMessage[];
  conversationId?: string;
  userText?: string;
  audio?: AiAttachment | null;
}): Promise<AiAnswer<z.infer<typeof geminiTurnOutputSchema>>> {
  const persona = getPersonaById(params.personaId);
  const extraInstructions = [
    `Current roleplay persona: ${persona.name} (${persona.systemPromptHint})`,
    `Target accent: ${params.accent === "UK" ? "British English (UK)" : "American English (US)"}`,
    await coachPlanInstructions(params.userId, params.conversationId),
  ]
    .filter(Boolean)
    .join("\n");

  const recentHistory = params.history
    .slice(-8)
    .map((m) => `${m.role === "user" ? "Learner" : "Coach"}: ${m.textEn}`)
    .join("\n");

  const prompt = [
    recentHistory ? `Recent conversation:\n${recentHistory}` : "",
    params.userText
      ? `Learner's latest spoken/typed message: "${params.userText}"`
      : "The learner sent an audio recording attached above. Transcribe what they actually said (preserving any grammar mistakes verbatim so we can review them later) into userTranscript.",
    "",
    "Return ONLY valid JSON with:",
    '- "userTranscript": exact English transcript of what the learner said (or cleaned userText)',
    '- "coachReplyEn": natural 2-4 sentence conversational English response in character, ending with a natural follow-up question',
    '- "coachTipAr": 1 concise, friendly inline coaching micro-tip in conversational Egyptian Arabic (العامية المصرية) noting either a quick phrasing/grammar upgrade or pronunciation tip',
  ]
    .filter(Boolean)
    .join("\n");

  return askAi({
    task: "speaking_turn",
    userId: params.userId,
    context: "speaking",
    extraInstructions,
    prompt,
    attachment: params.audio,
    shape: geminiTurnOutputSchema,
    temperature: 0.45,
    uncached: true,
  });
}

/**
 * POST /api/speaking/turn
 * Processes one Push-to-Talk audio or text speaking turn and returns:
 * `{ userTranscript, coachReplyEn, coachTipAr }`.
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

  const parsed = turnRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid speaking turn payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { personaId, history, answersBefore, conversationId, userText, audioBase64, mimeType } = parsed.data;
  const persona = getPersonaById(personaId);
  const accent: AccentPreference = parsed.data.accent ?? persona.defaultAccent;
  const normalizedAudio = readBase64Upload(audioBase64, mimeType, "audio/webm");
  const normalizedHistory: SpeakingTurnMessage[] = history.map((item) => ({
    role: item.role,
    textEn: item.textEn,
    createdAt: item.createdAt ?? new Date().toISOString(),
  }));

  const typedText = userText?.trim() || undefined;
  const answer = await askCoach({
    userId: user.id,
    personaId,
    accent,
    history: normalizedHistory,
    conversationId,
    userText: typedText,
    audio: normalizedAudio,
  });
  if (answer.ok) return NextResponse.json(answer.data, { status: 200 });

  // Nobody heard the recording, so there is nothing true to reply to.
  if (!typedText && !(answer.reason === "off" && isDemoMode())) {
    const { status, error } = refusalFor(answer);
    return NextResponse.json({ error }, { status });
  }

  const userTurnCount = answersBefore ?? history.filter((m) => m.role === "user").length;
  const userTranscript =
    typedText ?? buildDemoTranscriptForAudioTurn(personaId, userTurnCount);

  const coachReplyEn = buildPersonaFallbackReply({
    personaId,
    accent,
    userTranscript,
    userTurnCount,
  });

  const coachTipAr = buildTurnMicroTipAr(userTranscript, accent);

  return NextResponse.json(
    {
      userTranscript,
      coachReplyEn,
      coachTipAr,
    },
    { status: 200 },
  );
}
