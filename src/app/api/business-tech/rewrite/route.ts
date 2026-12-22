import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildAiCacheKey,
  createRuntimeAiCacheStore,
  executeWithCacheAndFallback,
} from "@/lib/ai/cache";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  isGeminiConfigured,
  PRIMARY_GEMINI_MODEL,
} from "@/lib/ai/client";
import { generateForTask } from "@/lib/ai/generate";
import { buildEgyptianArabicSystemPrompt } from "@/lib/ai/prompts";
import { resolveRequestUser } from "@/lib/auth/session";

export const runtime = "nodejs";

const rewriteRequestSchema = z.object({
  category: z.enum([
    "slack_update",
    "pr_review",
    "design_doc",
    "stakeholder_email",
  ]),
  draftText: z
    .string()
    .trim()
    .min(5, "Write at least 5 characters in your draft before rewriting.")
    .max(5000, "Draft text must be under 5,000 characters."),
  targetTone: z.string().trim().max(120).optional(),
});

const rewriteResponseSchema = z.object({
  rewrittenEn: z.string().trim().min(1),
  improvementsAr: z.string().trim().min(1),
  keyPhrases: z
    .array(
      z.object({
        phrase: z.string().trim().min(1),
        meaningAr: z.string().trim().min(1),
        exampleEn: z.string().trim().min(1),
      }),
    )
    .min(1)
    .max(6),
});

export type BusinessRewriteCategory = z.infer<
  typeof rewriteRequestSchema
>["category"];
export type BusinessRewriteResult = z.infer<typeof rewriteResponseSchema> & {
  cached: boolean;
};

const CATEGORY_LABELS: Record<BusinessRewriteCategory, string> = {
  slack_update: "Async Slack Status & Blocker Update",
  pr_review: "Diplomatic PR Code Review Comment",
  design_doc: "Architecture RFC / Design Doc Summary",
  stakeholder_email: "Stakeholder / PM Scope Alignment Email",
};

function sanitizeUserDraftSummary(draftText: string): string {
  return draftText
    .replace(/\bi am agree\b/gi, "I agree")
    .replace(/\bdiscuss about\b/gi, "discuss")
    .replace(/\bexplain me\b/gi, "walk me through")
    .replace(/\bdo the needful\b/gi, "take care of the next steps")
    .replace(/\bwhy you did\b/gi, "could you share the context behind")
    .replace(/\s+/g, " ")
    .trim();
}

function buildDemoRewriteFallback(params: {
  category: BusinessRewriteCategory;
  draftText: string;
  targetTone?: string;
}): z.infer<typeof rewriteResponseSchema> {
  const cleaned = sanitizeUserDraftSummary(params.draftText);
  const toneNote = params.targetTone?.trim()
    ? ` (نبرة: ${params.targetTone.trim()})`
    : "";

  switch (params.category) {
    case "slack_update": {
      return {
        rewrittenEn: [
          "Quick async update on this workstream:",
          `- Done: Wrapped up the core implementation (${cleaned.slice(0, 120)}${cleaned.length > 120 ? "..." : ""}).`,
          "- Next: Running final edge-case verification and staging smoke checks.",
          "- Blocked on: Waiting for design sign-off on the error state and backend confirmation on the staging payload — tagging @owner so we can unblock by EOD.",
        ].join("\n"),
        improvementsAr:
          `رتّبنا التحديث على شكل نقاط سريعة (Done / Next / Blocked on) عشان أي مهندس أو PM يفهم الوضع في 10 ثواني${toneNote}. بدل ما نقول "I have a problem" أو كلام طويل، حدّدنا البلوك بالظبط ومين اللي محتاجين منه رد وبحلول إمتى (by EOD).`,
        keyPhrases: [
          {
            phrase: "wrapped up",
            meaningAr: "خلّصت وقفلّت الشغل في الجزئية دي",
            exampleEn:
              "I've wrapped up the checkout refactor and pushed it for review.",
          },
          {
            phrase: "blocked on",
            meaningAr: "متعطل ومستني خطوة من حد تاني",
            exampleEn:
              "I'm currently blocked on backend sign-off for the webhook schema.",
          },
          {
            phrase: "by EOD",
            meaningAr: "قبل نهاية يوم الشغل",
            exampleEn:
              "Could we align on the error copy by EOD so we stay on track?",
          },
        ],
      };
    }

    case "pr_review": {
      return {
        rewrittenEn: [
          "Nice work breaking this down cleanly — the component structure is much easier to follow now.",
          "",
          `[Suggestion] Looking at the data-fetching flow (${cleaned.slice(0, 110)}${cleaned.length > 110 ? "..." : ""}), it might be worth adding an AbortController cleanup inside the effect to avoid race conditions on fast navigation.`,
          "[Nit] Could we rename `res2` to something more descriptive like `checkoutSummary` so future readers can scan it faster? Happy to approve once those are addressed!",
        ].join("\n"),
        improvementsAr:
          `في مراجعة الكود (PR Review)، المهندس السينيور بيبدأ بتقدير المجهود، وبعدين بيصنّف الملاحظات بوضوح ([Suggestion] مقابل [Nit]) عشان صاحب الـ PR ميتحسسش إنه هجوم شخصي${toneNote}. كمان استبدلنا الأمر المباشر ("Change this") بصيغة تعاونية زي "it might be worth..." و "Could we rename...".`,
        keyPhrases: [
          {
            phrase: "it might be worth",
            meaningAr: "يمكن يستاهل / فكرة كويسة لو",
            exampleEn:
              "It might be worth memoizing this selector to avoid extra re-renders.",
          },
          {
            phrase: "nit (nitpick)",
            meaningAr: "ملاحظة شكلية بسيطة متوقفش الموافقة",
            exampleEn:
              "Nit: could we extract this magic number into a named constant?",
          },
          {
            phrase: "avoid race conditions",
            meaningAr: "نتجنب تداخل الطلبات غير المتزامنة",
            exampleEn:
              "Adding cleanup here helps us avoid race conditions when switching tabs.",
          },
        ],
      };
    }

    case "design_doc": {
      return {
        rewrittenEn: [
          "Context & Problem: Client-side filtering introduces unnecessary hydration overhead and prevents sharable deep links.",
          `Proposal: We propose moving filter state into URL search params backed by Server Components (${cleaned.slice(0, 110)}${cleaned.length > 110 ? "..." : ""}).`,
          "Trade-offs & Mitigation: This increases server read frequency slightly on filter changes, which we mitigate via short-lived cache headers and indexed queries. Overall, the UX latency win outweighs the marginal DB load.",
        ].join("\n\n"),
        improvementsAr:
          `في الـ RFC أو الـ Design Doc، المديرين والمعماريين بيدوّروا على الوضوح والموضوعية${toneNote}. قسمنا الفكرة لـ Context و Proposal و Trade-offs & Mitigation بدل ما ندافع عن الحل بعاطفة، ووضحنا إزاي هنقلل المخاطر (mitigate) بمقايضة واضحة.`,
        keyPhrases: [
          {
            phrase: "trade-offs",
            meaningAr: "المقايضات (بنكسب إيه وبنضحّي بإيه)",
            exampleEn:
              "Every caching strategy comes with freshness vs. latency trade-offs.",
          },
          {
            phrase: "mitigate",
            meaningAr: "نقلّل أثر الخطر أو المشكلة",
            exampleEn:
              "We can mitigate cold-start spikes with edge caching.",
          },
          {
            phrase: "outweighs",
            meaningAr: "بيفوق / أهم من",
            exampleEn:
              "The reliability gain far outweighs the minor setup complexity.",
          },
        ],
      };
    }

    case "stakeholder_email": {
      return {
        rewrittenEn: [
          "Thanks for flagging this idea — custom PDF export will definitely add value for enterprise accounts.",
          "",
          `To protect Friday's release quality (${cleaned.slice(0, 110)}${cleaned.length > 110 ? "..." : ""}), adding PDF generation now puts our QA window at risk. Here are two clean options:`,
          "1. Ship the core release on Friday as planned, and fast-follow with PDF export in next week's sprint.",
          "2. Include PDF export in this release and shift launch by 4 business days to complete testing.",
          "",
          "Let me know which trade-off works best for the launch goals!",
        ].join("\n"),
        improvementsAr:
          `لما ترفض أو تأجل طلب من PM أو عميل، أذكى أسلوب هو "Yes, and here are the options" بدل كلمة "No, impossible"${toneNote}. قدّرنا الفكرة الأول، ربطنا التحفظ بجودة الإطلاق والـ QA (مش برأيك الشخصي)، وقدّمنا بديلين عمليين يخلوه يختار بسهولة.`,
        keyPhrases: [
          {
            phrase: "thanks for flagging",
            meaningAr: "شكراً إنك نبهتنا / لفتّ نظرنا لـ",
            exampleEn:
              "Thanks for flagging the timeline constraint ahead of the sprint demo.",
          },
          {
            phrase: "fast-follow",
            meaningAr: "تحديث سريع ينزل مباشرة بعد الإطلاق الأساسي",
            exampleEn:
              "We can ship core checkout Friday and fast-follow with saved cards Monday.",
          },
          {
            phrase: "puts the QA window at risk",
            meaningAr: "بيعرّض وقت الاختبار والجودة للخطر",
            exampleEn:
              "Adding scope two days before freeze puts our QA window at risk.",
          },
        ],
      };
    }
  }
}

export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsed = rewriteRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid rewrite request.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { category, draftText, targetTone } = parsed.data;
  const cacheTask = "business_tech_rewrite";
  const cacheStore = createRuntimeAiCacheStore(cacheTask);

  if (!isGeminiConfigured()) {
    const cacheKey = buildAiCacheKey(`${cacheTask}_demo`, draftText, {
      category,
      targetTone: targetTone ?? "concise_diplomatic",
    });
    const existing = (await cacheStore.get(cacheKey)) as
      | z.infer<typeof rewriteResponseSchema>
      | null;
    if (existing) {
      return NextResponse.json(
        { ...existing, cached: true } satisfies BusinessRewriteResult,
        { status: 200 },
      );
    }
    const generated = buildDemoRewriteFallback({
      category,
      draftText,
      targetTone,
    });
    await cacheStore.set(cacheKey, generated, {
      task: `${cacheTask}_demo`,
      model: "demo-egyptian-swe-coach",
    });
    return NextResponse.json(
      { ...generated, cached: false } satisfies BusinessRewriteResult,
      { status: 200 },
    );
  }

  try {
    const ai = getGeminiClient();
    if (!ai) {
      throw new Error("Gemini client unavailable");
    }

    const cacheKey = buildAiCacheKey(cacheTask, draftText, {
      category,
      targetTone: targetTone ?? "concise_diplomatic",
    });

    const prompt = [
      `Rewrite the following Senior Software Engineer draft for: ${CATEGORY_LABELS[category]}.`,
      targetTone
        ? `Target tone requested by learner: ${targetTone}`
        : "Target tone: clear, diplomatic, concise, natural Senior SWE English.",
      `Draft text:\n"""\n${draftText}\n"""`,
      "Rules:",
      "- Keep rewrittenEn natural, crisp, and practical for real engineering teams (avoid robotic corporate fluff).",
      "- Write improvementsAr in warm conversational Egyptian Arabic (العامية المصرية) explaining the specific upgrades made (e.g., softening imperatives, clarifying blockers/trade-offs, fixing common Arabic-speaker phrasing traps).",
      "- Provide 3 useful keyPhrases with natural Egyptian Arabic meaningAr and a realistic engineering exampleEn.",
      "Return ONLY valid JSON matching the schema.",
    ].join("\n\n");

    const systemInstruction = [
      buildEgyptianArabicSystemPrompt("general"),
      "أنت كمان Staff Software Engineer شغال في شركات عالمية وبتساعد المهندسين المصريين يكتبوا Slack updates و PR reviews و RFCs وإيميلات باحترافية ودبلوماسية.",
    ].join("\n");

    const result = await executeWithCacheAndFallback<
      z.infer<typeof rewriteResponseSchema>
    >({
      cacheKey,
      cacheStore,
      task: cacheTask,
      primaryModel: PRIMARY_GEMINI_MODEL,
      fallbackModel: FALLBACK_GEMINI_MODEL,
      runModel: async (model) => {
        const response = await generateForTask(ai, user.id, "business_rewrite", {
          model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseJsonSchema: {
              type: "object",
              properties: {
                rewrittenEn: { type: "string" },
                improvementsAr: { type: "string" },
                keyPhrases: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      phrase: { type: "string" },
                      meaningAr: { type: "string" },
                      exampleEn: { type: "string" },
                    },
                    required: ["phrase", "meaningAr", "exampleEn"],
                  },
                },
              },
              required: ["rewrittenEn", "improvementsAr", "keyPhrases"],
            },
            temperature: 0.35,
          },
        });

        const rawText = (response.text ?? "")
          .trim()
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/```$/i, "")
          .trim();

        return rewriteResponseSchema.parse(JSON.parse(rawText));
      },
    });

    return NextResponse.json(
      { ...result.data, cached: result.cached } satisfies BusinessRewriteResult,
      { status: 200 },
    );
  } catch {
    const fallback = buildDemoRewriteFallback({
      category,
      draftText,
      targetTone,
    });
    return NextResponse.json(
      { ...fallback, cached: false } satisfies BusinessRewriteResult,
      { status: 200 },
    );
  }
}
