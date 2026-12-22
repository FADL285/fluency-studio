import { NextResponse } from "next/server";
import { z } from "zod";
import { isRateLimitError } from "@/lib/ai/cache";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  isGeminiConfigured,
  PRIMARY_GEMINI_MODEL,
} from "@/lib/ai/client";
import { generateForTask } from "@/lib/ai/generate";
import { buildEgyptianArabicSystemPrompt } from "@/lib/ai/prompts";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  appendAssistantTurnForUser,
  buildRagContextAndRetrieve,
  clearAssistantThreadForUser,
  getAssistantStateForUser,
  type LearnerRagContext,
} from "@/lib/ielts/assistant";
import type { AssistantMessageDto } from "@/lib/ielts/types";

export const runtime = "nodejs";

const assistantPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("clear"),
  }),
  z.object({
    action: z.literal("send").optional().default("send"),
    message: z.string().trim().min(1).max(3000),
    threadId: z.string().trim().optional(),
  }),
]);

const assistantAiResponseSchema = z.object({
  content: z.string().trim().min(1),
  citations: z.array(z.string().trim().min(1)).default([]),
  suggestedVocab: z
    .array(
      z.object({
        term: z.string().trim().min(1),
        meaningAr: z.string().trim().min(1),
        exampleEn: z.string().trim().min(1),
      }),
    )
    .default([]),
});

function buildDeterministicRagReply(
  query: string,
  ctx: LearnerRagContext,
): z.infer<typeof assistantAiResponseSchema> {
  const lower = query.toLowerCase();
  const { snapshot } = ctx;
  const topCorrections = ctx.recentCorrections.slice(0, 2);
  const topStruggleVocab = ctx.lapsedOrStruggleVocab.slice(0, 3);
  const topWeakSound = ctx.weakSounds[0];

  const baseCitations = ctx.retrievedChunks.slice(0, 4).map((c) => c.label);

  // 1. Tense / Grammar mixing query
  if (/(tense|grammar|mixing|present perfect|past|mistake|أزمنة|جرامر)/.test(lower)) {
    const corrExamples = topCorrections
      .map((c) => `❌ "${c.userSentence}" → ✅ "${c.correctedSentence}"`)
      .join("\n");
    const grammarTitle = ctx.topGrammarMatches[0]?.title ?? "Present Perfect vs. Past Simple";

    return {
      content: [
        `سؤال ذكي جداً! السبب الرئيسي في لخبطة الأزمنة عندنا كمصريين إننا بنترجم جملة العربي في دماغنا حرفياً قبل ما ننطق.`,
        `من سجل أخطاءك الأخير في Voice Lab (قاعدة ${grammarTitle}):`,
        corrExamples || `❌ "Yesterday we discuss about..." → ✅ "Yesterday we discussed..."`,
        `القاعدة الذهبية السريعة: أي وقت محدد خلص (yesterday, last week, in 2023) ياخد Past Simple علطول، أما الحدث اللي بدأ ولسه مستمر أو أثره موجود دلوقتي ياخد have/has + P.P. مع for للمدة و since لبداية الوقت.`,
      ].join("\n\n"),
      citations:
        baseCitations.length > 0
          ? baseCitations
          : [`Grammar: ${grammarTitle}`, "Speaking Error Log"],
      suggestedVocab: [
        {
          term: "for the past three years",
          meaningAr: "بقالي تلات سنين (بتيجي مع Present Perfect)",
          exampleEn: "I've worked remotely for the past three years.",
        },
        {
          term: "at the same time",
          meaningAr: "في نفس الوقت (بـ at مش in)",
          exampleEn: "At the same time, we needed to keep latency low.",
        },
      ],
    };
  }

  // 2. Quiz me on words I struggled with / flashcards
  if (/(quiz|struggle|words|vocab|flashcard|lapsed|اختبر|كلمات)/.test(lower)) {
    const vocabList =
      topStruggleVocab.length > 0 ? topStruggleVocab : ctx.topVocabMatches.slice(0, 3);
    const quizLines = vocabList
      .map(
        (v, idx) =>
          `${idx + 1}) كلمة "${v.term}" (اتبحثت ${v.lookupStruggleCount}x)${v.primaryMeaningAr ? `: معناها "${v.primaryMeaningAr}"` : ""} — جرّب تستخدمها في جملة عن شغلك أو يومك!`,
      )
      .join("\n");

    return {
      content: [
        `يلا نعمل اختبار سريع على أكتر كلمات محتاجة تثبيت في خزنتك (عندك ${snapshot.dueCardsCount} كارت مستحق و ${snapshot.struggleVocabCount} تعبير متكرر البحث عنه):`,
        quizLines,
        `سؤال التحدي السريع ليك دلوقتي: إزاي تكتب جملة طبيعية بتجمع فيها "${vocabList[0]?.term ?? "figure out"}" و "${vocabList[1]?.term ?? "bottleneck"}" في سياق اجتماع فريق؟ ابعتلي جملتك وأنا أصلحهالك فوراً!`,
      ].join("\n\n"),
      citations: vocabList.map(
        (v) => `Vocab: ${v.term} (${v.lookupStruggleCount}x struggle)`,
      ),
      suggestedVocab: [
        {
          term: "pinpoint",
          meaningAr: "يحدد بدقة سبب المشكلة",
          exampleEn: "Profiling helped us pinpoint the bottleneck immediately.",
        },
        {
          term: "iron out",
          meaningAr: "يحل تفاصيل أو عقبات صغيرة",
          exampleEn: "Let's iron out those edge cases before Friday's launch.",
        },
      ],
    };
  }

  // 3. IELTS Writing / Speaking / Band 8.0 boost
  if (/(ielts|writing|band|8\.0|speaking|score|ايلتس|باند)/.test(lower)) {
    const est = snapshot.estimatedIeltsBand.toFixed(1);
    const target = snapshot.targetIeltsBand.toFixed(1);
    const topInsight = ctx.weaknessInsights[0];

    return {
      content: [
        `خلينا نبص على أرقامك الحقيقية: معدلك التقديري دلوقتي Band ${est} وهدفك Band ${target} (${snapshot.ieltsTrack.toUpperCase()} Track).`,
        `أقصر طريق يرفعك لـ Band 8.0 في Writing و Speaking هو تقليل الغلطات المتكررة في Grammatical Range & Accuracy + استخدام collocations طبيعية بدل الكلمات البسيطة (زي mitigate a bottleneck بدل solve a big problem).`,
        topInsight
          ? `أعلى أولوية عندك حالياً: ${topInsight.summaryAr}`
          : `ابدأ بـ Writing Task 2 في تبويب IELTS وخلي هدفك 260+ كلمة في 4 فقرات منظمة.`,
      ].join("\n\n"),
      citations: [
        `IELTS Estimator: ${est} → ${target}`,
        ...(ctx.recentIeltsAttempts[0]
          ? [`Latest Attempt: ${ctx.recentIeltsAttempts[0].section} (Band ${ctx.recentIeltsAttempts[0].bandScore.toFixed(1)})`]
          : []),
        ...(topWeakSound ? [`Weak Sound: ${topWeakSound.phonemeOrPattern}`] : []),
      ],
      suggestedVocab: [
        {
          term: "mitigate",
          meaningAr: "يخفف حدة مشكلة أو خطر (ممتازة للـ IELTS Band 8)",
          exampleEn: "Clear written memos can mitigate remote coordination bottlenecks.",
        },
        {
          term: "barring unforeseen setbacks",
          meaningAr: "ما لم تحدث عقبات غير متوقعة",
          exampleEn: "Barring unforeseen setbacks, the transit line opens next month.",
        },
        {
          term: "outweigh",
          meaningAr: "يفوق / يرجح كفته على (مهمة في Task 2)",
          exampleEn: "The long-term productivity gains clearly outweigh the initial setup cost.",
        },
      ],
    };
  }

  // 4. General / Pronunciation / Benchmark status
  return {
    content: [
      `من ملخص مستواك الحالي: مستواك العام ${snapshot.overallCefr}، وسكور الـ IELTS التقديري ${snapshot.estimatedIeltsBand.toFixed(1)} (هدفك ${snapshot.targetIeltsBand.toFixed(1)}).${snapshot.benchmarkDue ? " وخد بالك إن عدّى أكتر من 30 يوم على آخر EF SET benchmark فممتاز لو عملت Quick Check 15 دقيقة النهاردة." : ""}`,
      topWeakSound
        ? `في النطق، أكتر صوت محتاج تمرين هو ${topWeakSound.label} (${topWeakSound.phonemeOrPattern}) زي كلمة "${topWeakSound.exampleWord}".`
        : "نطقك مستقر — استمر في جلسات الـ Shadowing القصيرة.",
      ctx.topVocabMatches[0]
        ? `كمان لقيت عندك في الخزنة كلمة "${ctx.topVocabMatches[0].term}"${ctx.topVocabMatches[0].primaryMeaningAr ? ` (${ctx.topVocabMatches[0].primaryMeaningAr})` : ""} مرتبطة بسؤالك — جرّب تستخدمها النهاردة.`
        : "قولي حابب تركز على إيه بالظبط (جرامر، فوكاب، نطق، ولا IELTS) وأنا أعملك تمرين مخصوص دلوقتي!",
    ].join("\n\n"),
    citations:
      baseCitations.length > 0
        ? baseCitations
        : [`Profile: ${snapshot.overallCefr} · Band ${snapshot.estimatedIeltsBand.toFixed(1)}`],
    suggestedVocab: [
      {
        term: "play it by ear",
        meaningAr: "نمشيها حسب الظروف بدون خطة جامدة",
        exampleEn: "Let's see how the release goes and play the afternoon by ear.",
      },
      {
        term: "cut to the chase",
        meaningAr: "ندخل في المفيد على طول",
        exampleEn: "Let's cut to the chase and check why the query is slow.",
      },
    ],
  };
}

async function generateRagReplyWithGemini(
  userId: string,
  query: string,
  history: AssistantMessageDto[],
  ctx: LearnerRagContext,
): Promise<z.infer<typeof assistantAiResponseSchema>> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const systemInstruction = buildEgyptianArabicSystemPrompt("general");
  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "Learner" : "Coach"}: ${m.content}`)
    .join("\n");

  const contextBlock = JSON.stringify(
    {
      snapshot: ctx.snapshot,
      cefrBySkill: ctx.profileCefrBySkill,
      latestBenchmark: ctx.latestBenchmark
        ? {
            title: ctx.latestBenchmark.title,
            score100: ctx.latestBenchmark.overallScore100,
            cefr: ctx.latestBenchmark.cefrLevel,
            ieltsEquiv: ctx.latestBenchmark.ieltsEquiv,
          }
        : null,
      retrievedVocab: ctx.topVocabMatches.slice(0, 5).map((v) => ({
        term: v.term,
        meaningAr: v.primaryMeaningAr,
        struggleCount: v.lookupStruggleCount,
      })),
      retrievedGrammar: ctx.topGrammarMatches.slice(0, 3).map((g) => ({
        title: g.title,
        commonMistakesAr: g.commonMistakesAr,
      })),
      recentSpeakingCorrections: ctx.recentCorrections,
      weakSounds: ctx.weakSounds,
      recentIeltsAttempts: ctx.recentIeltsAttempts.map((a) => ({
        section: a.section,
        bandScore: a.bandScore,
      })),
      topWeaknesses: ctx.weaknessInsights.slice(0, 3).map((w) => ({
        title: w.title,
        summaryAr: w.summaryAr,
      })),
    },
    null,
    2,
  );

  const prompt = [
    recentHistory ? `Recent Conversation:\n${recentHistory}` : "",
    `Live Learner Context (from Neon Postgres / pgvector RAG):\n${contextBlock}`,
    `Learner Question: "${query}"`,
    "",
    "Instructions:",
    "- Answer in natural, warm conversational Egyptian Arabic (العامية المصرية) grounded specifically in the learner's real scores, retrieved vocab, speaking mistakes, and weak sounds above.",
    "- Include 2-4 short citation strings naming which data records informed your answer.",
    "- Suggest 2-3 high-value English words/phrases in suggestedVocab (with meaningAr in Egyptian Arabic and natural exampleEn) so the learner can save them to FSRS flashcards in 1 tap.",
  ]
    .filter(Boolean)
    .join("\n\n");

  const callModel = async (model: string) => {
    const response = await generateForTask(ai, userId, "assistant_chat", {
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "object",
          properties: {
            content: { type: "string" },
            citations: { type: "array", items: { type: "string" } },
            suggestedVocab: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  term: { type: "string" },
                  meaningAr: { type: "string" },
                  exampleEn: { type: "string" },
                },
                required: ["term", "meaningAr", "exampleEn"],
              },
            },
          },
          required: ["content", "citations", "suggestedVocab"],
        },
        temperature: 0.35,
      },
    });

    const cleaned = (response.text ?? "")
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    return assistantAiResponseSchema.parse(JSON.parse(cleaned));
  };

  try {
    return await callModel(PRIMARY_GEMINI_MODEL);
  } catch (error) {
    if (isRateLimitError(error)) {
      return await callModel(FALLBACK_GEMINI_MODEL);
    }
    throw error;
  }
}

/**
 * GET /api/assistant
 * Returns the persistent RAG AI Tutor chat thread and live learner snapshot.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const state = await getAssistantStateForUser(user.id);
  return NextResponse.json(state, { status: 200 });
}

/**
 * POST /api/assistant
 * Retrieves relevant learner history via pgvector HNSW cosine similarity (or hybrid Demo RAG)
 * and responds in grounded conversational Egyptian Arabic with 1-tap suggestedVocab items.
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

  const parsed = assistantPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid assistant request.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  if (parsed.data.action === "clear") {
    const cleared = await clearAssistantThreadForUser(user.id);
    const ragCtx = await buildRagContextAndRetrieve(user.id, "progress summary");
    return NextResponse.json(
      {
        ...cleared,
        snapshotSummary: ragCtx.snapshot,
      },
      { status: 200 },
    );
  }

  const message = parsed.data.message;
  const [state, ragCtx] = await Promise.all([
    getAssistantStateForUser(user.id),
    buildRagContextAndRetrieve(user.id, message),
  ]);

  let reply: z.infer<typeof assistantAiResponseSchema>;
  if (isGeminiConfigured()) {
    try {
      reply = await generateRagReplyWithGemini(user.id, message, state.messages, ragCtx);
    } catch {
      reply = buildDeterministicRagReply(message, ragCtx);
    }
  } else {
    reply = buildDeterministicRagReply(message, ragCtx);
  }

  try {
    const saved = await appendAssistantTurnForUser(user.id, {
      threadId: parsed.data.threadId || state.threadId,
      userContent: message,
      assistantContent: reply.content,
      citations:
        reply.citations.length > 0
          ? reply.citations
          : ragCtx.retrievedChunks.slice(0, 3).map((c) => c.label),
      suggestedVocab: reply.suggestedVocab,
    });

    return NextResponse.json(
      {
        threadId: saved.threadId,
        userMessage: saved.userMessage,
        assistantMessage: saved.assistantMessage,
        retrievedContext: ragCtx.retrievedChunks,
        snapshotSummary: ragCtx.snapshot,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "ASSISTANT_THREAD_NOT_FOUND") {
      return NextResponse.json(
        { error: "Assistant thread not found." },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { error: "Unable to append assistant message." },
      { status: 500 },
    );
  }
}
