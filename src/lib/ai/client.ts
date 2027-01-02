import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { askAi, type NoAnswerReason } from "@/lib/ai/ask";
import { buildAiCacheKey, createRuntimeAiCacheStore } from "@/lib/ai/cache";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import {
  buildHighlightActionPrompt,
  buildSessionExtractionPrompt,
  buildWordLookupPrompt,
} from "@/lib/ai/prompts";
import { AiQuotaExceededError } from "@/lib/ai/quota";
import { lookupFromVault } from "@/lib/capture/vault-lookup";
import { normalizeSessionPreview } from "@/lib/courses/extract";
import type { SessionImportPreview } from "@/lib/courses/types";
import { normalizeLemma, type IncomingVocabPayload } from "@/lib/fsrs/dedup";
import type {
  CefrLevel,
  HighlightActionResponse,
  VocabExample,
  VocabItemDto,
  VocabMeaning,
  WordLookupResponse,
} from "@/lib/types/domain";
import { inferVocabType } from "@/lib/utils";

interface BuiltInLookupEntry {
  term: string;
  ipa: string;
  cefrLevel: CefrLevel;
  contextMeaningAr: string;
  contextExplanationAr: string;
  allMeanings: VocabMeaning[];
  collocations: string[];
  mnemonicAr: string;
  tags: string[];
}

const DEMO_DICTIONARY: Record<string, BuiltInLookupEntry> = {
  "figure out": {
    term: "figure out",
    ipa: "/ˈfɪɡjər aʊt/",
    cefrLevel: "B2",
    contextMeaningAr: "يفهم أو يلاقي حل لمشكلة",
    contextExplanationAr:
      "هنا معناها إنك بتفكّر وتدوّر لحد ما توصل لسبب المشكلة أو تلاقي لها حل، ودي من أكتر الكلمات اللي بتتقال في الشغل والـ tech.",
    allMeanings: [
      {
        partOfSpeech: "phrasal verb",
        meaningAr: "يلاقي حل لمشكلة أو يفهم حاجة غامضة",
        nuanceAr: "أشهر استخدام في الشغل والكلام اليومي (شيك بس طبيعي جداً).",
        exampleEn: "We need to figure out why the API keeps timing out.",
        exampleAr: "محتاجين نعرف ليه الـ API بيفصل ونلاقي حل.",
      },
      {
        partOfSpeech: "phrasal verb",
        meaningAr: "يفهم شخصية حد أو نيته",
        nuanceAr: "بتتقال لما حد يكون غامض ومش عارف تقرأ دماغه.",
        exampleEn: "I still can't figure him out — one day he agrees, the next he doesn't.",
        exampleAr: "لسه مش عارف أفهمه — يوم يوافق ويوم يغيّر رأيه.",
      },
      {
        partOfSpeech: "phrasal verb",
        meaningAr: "يحسب رقم أو تكلفة",
        nuanceAr: "شائعة في الحسابات والميزانية.",
        exampleEn: "Let's figure out how much the cloud bill will be.",
        exampleAr: "يلا نحسب فاتورة السيرفر هتبقى كام.",
      },
    ],
    collocations: ["figure out how to", "figure out why", "hard to figure out"],
    mnemonicAr: "تخيل حد بيحسب figures (أرقام) على السبورة لحد ما يطلّع (out) الحل!",
    tags: ["phrasal-verb", "tech", "everyday"],
  },
  swamped: {
    term: "swamped",
    ipa: "/swɑːmpt/",
    cefrLevel: "B2",
    contextMeaningAr: "مضغوط شغل ومش فاضي خالص",
    contextExplanationAr:
      "لما تقول I'm swamped معناها الشغل مغرقك لفوق دماغك ومش ملاحق — أذكى بكتير في الإنجليزي من كلمة very busy.",
    allMeanings: [
      {
        partOfSpeech: "adjective",
        meaningAr: "غرقان في الشغل أو المهام",
        nuanceAr: "ممتازة في السلاك والميتينجز بدل I am very busy.",
        exampleEn: "I'm completely swamped with pull requests today.",
        exampleAr: "أنا النهاردة غرقان في مراجعة الـ pull requests.",
      },
      {
        partOfSpeech: "verb (passive)",
        meaningAr: "يتملى أو يغرق مية أو طلبات",
        nuanceAr: "بتتقال برضه على السيرفرات أو السيستم لما يجي عليه ضغط ترافيك.",
        exampleEn: "Our support inbox got swamped after the launch.",
        exampleAr: "صندوق رسايل الدعم اتغرق طلبات بعد الإطلاق.",
      },
    ],
    collocations: ["completely swamped", "swamped with work", "swamped by requests"],
    mnemonicAr: "جاية من swamp (مستنقع) — كأنك غرقان في مستنقع شغل!",
    tags: ["work", "idiomatic", "ielts"],
  },
  "play it by ear": {
    term: "play it by ear",
    ipa: "/pleɪ ɪt baɪ ɪər/",
    cefrLevel: "C1",
    contextMeaningAr: "نمشيها حسب الظروف / بدون خطة جامدة",
    contextExplanationAr:
      "أصلها موسيقي (تعزف بالودن من غير نوتة)، وبنستخدمها في الكلام والشغل لما نقول 'خلينا نشوف الدنيا ماشية إزاي ونقرر وقتها'.",
    allMeanings: [
      {
        partOfSpeech: "idiom",
        meaningAr: "يتصرف حسب الموقف من غير ما يلتزم بخطة مسبقة",
        nuanceAr: "بتدي مرونة ولطف في الكلام بدل ما تقول I don't know.",
        exampleEn: "Let's see how the morning goes and play it by ear.",
        exampleAr: "خلينا نشوف الصبح هيمشي إزاي ونتصرف وقتها.",
      },
    ],
    collocations: ["just play it by ear", "play the weekend by ear"],
    mnemonicAr: "زي عازف الجيتار اللي بيعزف بالسّمع (by ear) من غير ورقة نوتة!",
    tags: ["idiom", "everyday", "speaking"],
  },
  bottleneck: {
    term: "bottleneck",
    ipa: "/ˈbɑːtəlnek/",
    cefrLevel: "B2",
    contextMeaningAr: "عنق الزجاجة / الحتة اللي معطلة الشغل كله",
    contextExplanationAr:
      "بتوصف المرحلة أو الجزء اللي سرعته أبطأ من الباقي فمخلي كل حاجة واقفة وراه — كلمة أساسية في الـ tech والـ IELTS.",
    allMeanings: [
      {
        partOfSpeech: "noun",
        meaningAr: "نقطة الاختناق اللي بتعطّل السيستم أو الفريق",
        nuanceAr: "رسمية وعملية جداً في تقارير الأداء والـ architecture.",
        exampleEn: "The database query was the main bottleneck in checkout.",
        exampleAr: "استعلام الداتابيز كان هو عنق الزجاجة اللي مبطئ الدفع.",
      },
      {
        partOfSpeech: "verb",
        meaningAr: "يعطّل أو يضيّق المسار",
        nuanceAr: "استخدام أقل شيوعاً كفعل.",
        exampleEn: "Manual QA reviews bottlenecked the release.",
        exampleAr: "المراجعة اليدوية عطلت نزول التحديث.",
      },
    ],
    collocations: ["performance bottleneck", "eliminate a bottleneck", "traffic bottleneck"],
    mnemonicAr: "رقبة الإزازة (bottle neck) ضيقة فالمية بتنزل نقطة نقطة!",
    tags: ["tech", "ielts", "business"],
  },
  "cut to the chase": {
    term: "cut to the chase",
    ipa: "/kʌt tə ðə tʃeɪs/",
    cefrLevel: "C1",
    contextMeaningAr: "ندخل في المفيد / نوصل للموضوع على طول",
    contextExplanationAr:
      "تعبير شيك لما تحب توفّر وقت في ميتينج أو محادثة وتدخل في صلب الموضوع من غير مقدمات طويلة.",
    allMeanings: [
      {
        partOfSpeech: "idiom",
        meaningAr: "يدخل في المهم على طول بدون مقدمات",
        nuanceAr: "مناسب في الشغل مع الفريق، بس بلاش تقوله بلهجة حادة لمدير جديد.",
        exampleEn: "Let's cut to the chase — what is blocking the deployment?",
        exampleAr: "خلينا ندخل في المفيد — إيه اللي موقف الـ deployment؟",
      },
    ],
    collocations: ["let's cut to the chase", "to cut to the chase"],
    mnemonicAr: "في أفلام زمان كانوا بيقصوا المشاهد المملة ويدخلوا علطول على مشهد المطاردة (the chase)!",
    tags: ["idiom", "work", "speaking"],
  },
  barring: {
    term: "barring",
    ipa: "/ˈbɑːrɪŋ/",
    cefrLevel: "C1",
    contextMeaningAr: "ما لم يحصل / لو ما حصلش كذا (استثناء)",
    contextExplanationAr:
      "كلمة مستواها C1 بتدي معنى 'unless something happens' بس بشكل أرقى وأقصر في الإيميلات الرسمية والكتابة الأكاديمية.",
    allMeanings: [
      {
        partOfSpeech: "preposition",
        meaningAr: "باستثناء / لو ما طلعش فيه...",
        nuanceAr: "قوية جداً في IELTS Writing والـ status updates.",
        exampleEn: "Barring any last-minute bugs, we ship on Thursday.",
        exampleAr: "لو ما طلعش باجز في آخر لحظة، هنطلق يوم الخميس.",
      },
    ],
    collocations: ["barring any unforeseen issues", "barring an emergency", "barring accidents"],
    mnemonicAr: "تخيل حاجز (bar) بيمنع الحاجة تحصل — يعني 'باستثناء لو حصل مانع'!",
    tags: ["ielts", "work", "formal"],
  },
  "cut corners": {
    term: "cut corners",
    ipa: "/kʌt ˈkɔːrnərz/",
    cefrLevel: "B2",
    contextMeaningAr: "يستسهل ويختصر على حساب الجودة",
    contextExplanationAr:
      "معناها إن حد بيكروت الشغل عشان يخلّص أسرع أو يوفّر فلوس، وده بيعمل مشاكل بعدين.",
    allMeanings: [
      {
        partOfSpeech: "idiom",
        meaningAr: "يكروت الشغل أو يضحّي بالجودة عشان السرعة",
        nuanceAr: "دايماً معناها سلبي شوية، مش مقصود بيها كفاءة حقيقية.",
        exampleEn: "Don't cut corners on security checks before launch.",
        exampleAr: "بلاش تكروت فحوصات الأمان قبل الإطلاق.",
      },
    ],
    collocations: ["never cut corners", "cut corners on quality"],
    mnemonicAr: "زي اللي بيلف العربية ويقطع الزوايا (corners) بسرعة فممكن يخبط!",
    tags: ["idiom", "work", "ielts"],
  },
};

/** "figures out", "figured out" and "figuring out" for "figure out". */
function inflectedForms(term: string): string[] {
  const [verb, ...rest] = term.split(" ");
  const stem = verb.replace(/e$/, "");
  return [`${verb}s`, `${stem}ed`, `${stem}ing`].map((form) => [form, ...rest].join(" "));
}

/** Only the entry itself or a form of it: a near match would save the wrong meaning. */
function findDictionaryEntry(word: string): BuiltInLookupEntry | null {
  const lemma = normalizeLemma(word);
  const key = Object.keys(DEMO_DICTIONARY).find(
    (term) => term === lemma || inflectedForms(term).includes(lemma),
  );
  return key ? DEMO_DICTIONARY[key] : null;
}

const UNAVAILABLE_AR: Record<NoAnswerReason, string> = {
  off: "شرح الـ AI مش متاح في النسخة دي، والكلمة دي مش من الكلمات اللي شرحها جاهز.",
  daily_limit:
    "خلصت طلبات الـ AI بتاعة النهارده، وهترجع بعد نص الليل بتوقيت القاهرة. تقدر تحفظ الكلمة دلوقتي وشرحها هيوصل لوحده.",
  error: "الـ AI مش بيرد دلوقتي. جرّب تاني، أو احفظ الكلمة وشرحها هيوصل لوحده.",
};

const UNAVAILABLE_WITH_SAVED_MEANING_AR: Record<NoAnswerReason, string> = {
  off: "شرح الـ AI مش متاح في النسخة دي، فده المعنى المحفوظ عندك.",
  daily_limit:
    "خلصت طلبات الـ AI بتاعة النهارده، وهترجع بعد نص الليل بتوقيت القاهرة. ده المعنى المحفوظ عندك.",
  error: "الـ AI مش بيرد دلوقتي، فده المعنى المحفوظ عندك.",
};

function buildFallbackWordLookup(
  params: {
    word: string;
    sentence: string;
    existingItem?: VocabItemDto | null;
  },
  reason: NoAnswerReason,
): WordLookupResponse {
  const cleanedWord = params.word.trim();
  const normalized = normalizeLemma(cleanedWord);
  const dict = findDictionaryEntry(cleanedWord);

  if (dict) {
    return {
      term: dict.term,
      normalizedLemma: normalized,
      ipa: dict.ipa,
      contextMeaningAr: dict.contextMeaningAr,
      contextExplanationAr: dict.contextExplanationAr,
      allMeanings: dict.allMeanings,
      collocations: dict.collocations,
      cefrLevel: dict.cefrLevel,
      alreadySaved: Boolean(params.existingItem),
      existingItemId: params.existingItem?.id,
      lookupStruggleCount: params.existingItem?.lookupStruggleCount,
      cached: false,
    };
  }

  const saved = params.existingItem ? lookupFromVault(params.existingItem) : null;
  if (saved) return { ...saved, unavailableAr: UNAVAILABLE_WITH_SAVED_MEANING_AR[reason] };

  // No invented explanation: whatever is returned here can be saved as the word's meaning.
  return {
    term: cleanedWord,
    normalizedLemma: normalized,
    ipa: "",
    contextMeaningAr: "",
    contextExplanationAr: "",
    allMeanings: [],
    collocations: [],
    alreadySaved: Boolean(params.existingItem),
    existingItemId: params.existingItem?.id,
    lookupStruggleCount: params.existingItem?.lookupStruggleCount,
    cached: false,
    unavailableAr: UNAVAILABLE_AR[reason],
  };
}

function buildFallbackHighlightAction(params: {
  selection: string;
  sentence: string;
  action: "ask_ai" | "more_examples" | "practice_now";
  question?: string;
}): HighlightActionResponse {
  const dict = findDictionaryEntry(params.selection);
  const label = dict?.term ?? params.selection.trim();

  if (params.action === "more_examples") {
    const examples: VocabExample[] = dict
      ? [
          {
            sentenceEn:
              dict.allMeanings[0]?.exampleEn ??
              `In our daily standup, we had to ${label} fast.`,
            meaningAr:
              dict.allMeanings[0]?.exampleAr ??
              `في اجتماع الصبح اليومي، كان لازم نستخدم ${label} بسرعة.`,
            contextTag: "tech",
          },
          {
            sentenceEn: `Honestly, let's ${label} before making a final promise.`,
            meaningAr: `بصراحة، خلينا نمشي بـ "${label}" قبل ما ندي وعد نهائي.`,
            contextTag: "everyday",
          },
          {
            sentenceEn: `In the long run, teams that ${label} effectively adapt faster to change.`,
            meaningAr: `على المدى الطويل، الفِرق اللي بتتقن الفكرة دي بتتأقلم أسرع مع التغيير.`,
            contextTag: "ielts",
          },
        ]
      : [
          {
            sentenceEn: `In a work meeting: "Let's focus on ${label} before the deadline."`,
            meaningAr: `في اجتماع شغل: خلينا نركّز على "${label}" قبل الموعد النهائي.`,
            contextTag: "tech",
          },
          {
            sentenceEn: `With friends: "I heard someone say '${label}' in a podcast yesterday."`,
            meaningAr: `في الكلام اليومي: سمعت التعبير "${label}" في بودكاست امبارح.`,
            contextTag: "everyday",
          },
          {
            sentenceEn: `For IELTS Speaking: "When it comes to ${label}, context makes all the difference."`,
            meaningAr: `لـ IELTS Speaking: لما بنتكلم عن "${label}"، السياق هو اللي بيفرق.`,
            contextTag: "ielts",
          },
        ];

    return {
      action: "more_examples",
      selection: params.selection,
      answerAr: `دي ٣ أمثلة طبيعية على "${label}" في الشغل والحياة اليومية والـ IELTS:`,
      examples,
      cached: false,
      fallback: !dict,
    };
  }

  if (params.action === "practice_now") {
    const escaped = params.selection.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const blanked = params.sentence.replace(new RegExp(escaped, "i"), "_____");
    const promptEn =
      blanked !== params.sentence
        ? blanked
        : `Complete the sentence naturally using "${label}": We need to _____ before tomorrow.`;

    return {
      action: "practice_now",
      selection: params.selection,
      answerAr: `جرّب تحل الجملة دي بنفسك عشان تثبّت "${label}" في دماغك:`,
      microDrill: {
        type: "fill_blank",
        promptEn,
        hintAr: dict
          ? `المعنى المطلوب هنا: ${dict.contextMeaningAr}`
          : `فكّر في التركيبة الصح لـ "${label}" حسب السياق.`,
        answerEn: params.selection.trim(),
        explanationAr: dict
          ? `الإجابة الصح هي "${params.selection.trim()}" لأن معناها في الجملة دي: ${dict.contextMeaningAr}.`
          : `ممتاز! استخدام "${params.selection.trim()}" هنا بيخلي الجملة طبيعية زي كلام أهل اللغة.`,
      },
      cached: false,
    };
  }

  // ask_ai
  const questionNote = params.question?.trim()
    ? `بخصوص سؤالك ("${params.question.trim()}"): `
    : "";
  const answerAr = dict
    ? `${questionNote}التعبير "${dict.term}" في الجملة "${params.sentence}" معناه ببساطة "${dict.contextMeaningAr}". ${dict.contextExplanationAr} وحيلة حلوة تفتكره بيها: ${dict.mnemonicAr}`
    : `${questionNote}الجزء "${params.selection}" في الجملة "${params.sentence}" ده تعبير عملي جداً في الإنجليزي الطبيعي. ركّز على موقعه في الجملة: لو غيرت الفاعل أو الزمن، الفعل الرئيسي فيه هو اللي بيتصرف، وبقية التعبير بيفضل ثابت.`;

  return {
    action: "ask_ai",
    selection: params.selection,
    answerAr,
    cached: false,
    fallback: !dict,
  };
}

/** Fields the lookup can do without stay optional: a word without an IPA is still explained. */
const wordAnalysisShape = z.object({
  term: z.string(),
  normalizedLemma: z.string().default(""),
  ipa: z.string().default(""),
  contextMeaningAr: z.string(),
  contextExplanationAr: z.string().default(""),
  allMeanings: z
    .array(
      z.object({
        partOfSpeech: z.string().default(""),
        meaningAr: z.string(),
        nuanceAr: z.string().optional(),
        exampleEn: z.string().default(""),
        exampleAr: z.string().optional(),
      }),
    )
    .default([]),
  collocations: z.array(z.string()).default([]),
  cefrLevel: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).optional(),
});

const highlightShape = z.object({
  answerAr: z.string().trim().min(1),
  examples: z
    .array(
      z.object({
        sentenceEn: z.string(),
        meaningAr: z.string(),
        contextTag: z.enum(["everyday", "tech", "ielts", "slang"]).optional(),
      }),
    )
    .optional(),
});

const drillShape = highlightShape.extend({
  microDrill: z.object({
    type: z.enum(["fill_blank", "rewrite"]),
    promptEn: z.string(),
    hintAr: z.string(),
    answerEn: z.string(),
    explanationAr: z.string(),
  }),
});

/**
 * Reads one session's material (slide or page text, or a PDF / image the model
 * reads itself) and returns its topic, vocabulary and grammar rules with
 * Egyptian Arabic meanings, validated and capped. Cached by exact content.
 */
export async function extractSessionContent(
  source: { slideText: string } | { file: { mimeType: string; base64: string } },
  userId: string,
): Promise<SessionImportPreview> {
  const isFile = "file" in source;
  const answer = await askAi({
    task: "session_extract",
    userId,
    context: "grammar",
    prompt: buildSessionExtractionPrompt(isFile ? { attached: true } : { slideText: source.slideText }),
    attachment: isFile ? source.file : undefined,
    // `normalizeSessionPreview` keeps the usable words of a partly wrong answer.
    shape: z.unknown(),
  });
  if (!answer.ok) throw answer.error;
  return normalizeSessionPreview(answer.data);
}

/** One word is a short answer; past this the model is stuck (seen: 36s and more in production). */
const WORD_LOOKUP_TIMEOUT_MS = 20_000;

type WordAnalysis = Omit<
  WordLookupResponse,
  "alreadySaved" | "existingItemId" | "lookupStruggleCount" | "cached"
>;

/**
 * Asks Gemini (or its cache) about a word in a sentence. Throws when the AI is
 * unavailable or fails; `lookupWordInContext` adds the built-in fallback.
 */
export async function analyzeWordWithAi(params: {
  userId: string;
  word: string;
  sentence: string;
  targetCefr?: string;
}): Promise<{ data: WordAnalysis; cached: boolean }> {
  const answer = await askAi({
    task: "word_lookup",
    userId: params.userId,
    context: "vocab",
    prompt: buildWordLookupPrompt(params),
    shape: wordAnalysisShape,
    timeoutMs: WORD_LOOKUP_TIMEOUT_MS,
    rejectForeignLetters: true,
  });
  if (!answer.ok) throw answer.error;
  return answer;
}

/**
 * Looks up a clicked word/phrase in sentence context using Gemini (with caching + 429 fallback)
 * or rich Egyptian Arabic demo dictionary when GEMINI_API_KEY is absent. When neither can
 * explain the word, the answer has no meaning and `unavailableAr` says why.
 */
export async function lookupWordInContext(params: {
  userId: string;
  word: string;
  sentence: string;
  targetCefr?: string;
  existingItem?: VocabItemDto | null;
}): Promise<WordLookupResponse> {
  if (!isGeminiConfigured()) {
    const cacheKey = buildAiCacheKey("word_lookup_demo", params.word, {
      // Raise when the answer changes, so older cached ones are not reused.
      version: 2,
      sentence: params.sentence,
    });
    const cacheStore = createRuntimeAiCacheStore("word_lookup_demo");
    const existingCache = (await cacheStore.get(cacheKey)) as
      | WordLookupResponse
      | null;
    if (existingCache) {
      return {
        ...existingCache,
        alreadySaved: Boolean(params.existingItem),
        existingItemId: params.existingItem?.id,
        lookupStruggleCount: params.existingItem?.lookupStruggleCount,
        cached: true,
      };
    }
    const generated = buildFallbackWordLookup(params, "off");
    await cacheStore.set(cacheKey, generated, {
      task: "word_lookup_demo",
      model: "demo-egyptian-dict",
    });
    return generated;
  }

  try {
    const { data, cached } = await analyzeWordWithAi(params);

    return {
      ...data,
      normalizedLemma: normalizeLemma(data.normalizedLemma || params.word),
      alreadySaved: Boolean(params.existingItem),
      existingItemId: params.existingItem?.id,
      lookupStruggleCount: params.existingItem?.lookupStruggleCount,
      cached,
    };
  } catch (error) {
    return buildFallbackWordLookup(params, error instanceof AiQuotaExceededError ? "daily_limit" : "error");
  }
}

/**
 * Executes an inline highlight action (`ask_ai`, `more_examples`, or `practice_now`)
 * in conversational Egyptian Arabic, cached & 429-resilient.
 */
export async function runHighlightAction(params: {
  userId: string;
  selection: string;
  sentence: string;
  action: "ask_ai" | "more_examples" | "practice_now";
  question?: string;
}): Promise<HighlightActionResponse> {
  if (!isGeminiConfigured()) {
    const cacheKey = buildAiCacheKey("highlight_demo", params.selection, {
      // Raise when the answer changes, so older cached ones are not reused.
      version: 2,
      sentence: params.sentence,
      action: params.action,
      question: params.question ?? "",
    });
    const cacheStore = createRuntimeAiCacheStore("highlight_demo");
    const existing = (await cacheStore.get(cacheKey)) as
      | HighlightActionResponse
      | null;
    if (existing) {
      return { ...existing, cached: true };
    }
    const generated = buildFallbackHighlightAction(params);
    await cacheStore.set(cacheKey, generated, {
      task: "highlight_demo",
      model: "demo-egyptian-coach",
    });
    return generated;
  }

  const question = {
    task: "highlight_action",
    userId: params.userId,
    context: "highlight",
    prompt: buildHighlightActionPrompt(params),
  } as const;
  const answer =
    params.action === "practice_now"
      ? await askAi({ ...question, shape: drillShape })
      : await askAi({ ...question, shape: highlightShape });
  if (!answer.ok) return buildFallbackHighlightAction(params);

  return { action: params.action, selection: params.selection, ...answer.data, cached: answer.cached };
}

/**
 * A capture nobody could explain. Its empty meaning marks it as waiting, and
 * `fillPendingExplanations` asks the AI again later. A bare link has no word to explain.
 */
function unexplainedCapture(
  term: string,
  params: { text?: string; url?: string; contextSentence?: string; sourceType?: string },
): IncomingVocabPayload {
  const sourceType = params.sourceType ?? "manual";
  return {
    term,
    type: inferVocabType(term),
    register: "work_safe",
    region: "Both",
    ipa: null,
    primaryMeaningAr: params.text?.trim() ? "" : `تعبير محفوظ للمراجعة: "${term}"`,
    nuanceAr: null,
    examples: [],
    cefrLevel: null,
    tags: [sourceType],
    sourceType,
    sourceUrl: params.url ?? null,
    contextSentence: params.contextSentence,
  };
}

/**
 * The name of a saved link: its site, and a short code that tells two of its links apart. The
 * name is sent to the AI and is a database key, so the address, which can be long or hold a
 * private token, stays out of it.
 */
function linkTerm(url: string): string {
  const { host, pathname, searchParams, hash } = new URL(url);
  // Tracking that share buttons add says nothing about the page.
  const shareKeys = /(^|\.)(youtube\.com|youtu\.be|spotify\.com)$/.test(host) ? ["si"] : [];
  for (const key of [...searchParams.keys()]) {
    if (/^(utm_.*|fbclid|gclid|igshid)$/i.test(key) || shareKeys.includes(key)) searchParams.delete(key);
  }
  searchParams.sort();
  const address = `${host}${pathname.replace(/\/$/, "")}?${searchParams}${hash}`;
  return `Note from ${host} #${createHash("sha256").update(address).digest("hex").slice(0, 12)}`;
}

/**
 * Enriches raw quick-captured text or URL into a structured `IncomingVocabPayload`
 * ready for deduplication and FSRS scheduling.
 */
export async function classifyCapturedContent(params: {
  userId: string;
  text?: string;
  url?: string;
  contextSentence?: string;
  sourceType?: string;
}): Promise<IncomingVocabPayload> {
  const rawTerm =
    params.text?.trim() ||
    (params.url ? linkTerm(params.url) : "Captured expression");
  const dict = findDictionaryEntry(rawTerm);

  if (isGeminiConfigured() && params.text?.trim()) {
    try {
      const lookup = await lookupWordInContext({
        userId: params.userId,
        word: rawTerm,
        sentence: params.contextSentence?.trim() || rawTerm,
      });
      if (lookup.unavailableAr) return unexplainedCapture(rawTerm, params);
      return {
        term: lookup.term,
        type: inferVocabType(lookup.term, lookup.allMeanings),
        register: "work_safe",
        region: "Both",
        ipa: lookup.ipa,
        primaryMeaningAr: lookup.contextMeaningAr,
        allMeanings: lookup.allMeanings,
        nuanceAr: lookup.contextExplanationAr,
        examples: lookup.allMeanings.slice(0, 2).map((m) => ({
          sentenceEn: m.exampleEn,
          meaningAr: m.exampleAr ?? m.meaningAr,
          contextTag: "everyday",
        })),
        cefrLevel: lookup.cefrLevel,
        tags: [params.sourceType ?? "manual", inferVocabType(lookup.term, lookup.allMeanings)],
        sourceType: params.sourceType ?? "manual",
        sourceUrl: params.url ?? null,
        contextSentence: params.contextSentence,
      };
    } catch {
      // Fall through to deterministic Egyptian Arabic classification below.
    }
  }

  if (dict) {
    return {
      term: dict.term,
      type: inferVocabType(dict.term, dict.allMeanings),
      register: "work_safe",
      region: "Both",
      ipa: dict.ipa,
      primaryMeaningAr: dict.contextMeaningAr,
      allMeanings: dict.allMeanings,
      nuanceAr: dict.contextExplanationAr,
      mnemonicAr: dict.mnemonicAr,
      examples: dict.allMeanings.map((m) => ({
        sentenceEn: m.exampleEn,
        meaningAr: m.exampleAr ?? m.meaningAr,
        contextTag: "everyday",
      })),
      cefrLevel: dict.cefrLevel,
      tags: dict.tags,
      sourceType: params.sourceType ?? "manual",
      sourceUrl: params.url ?? null,
      contextSentence: params.contextSentence,
    };
  }

  return unexplainedCapture(rawTerm, params);
}
