export type PromptTaskContext =
  | "vocab"
  | "grammar"
  | "highlight"
  | "capture"
  | "speaking"
  | "ielts"
  | "general";

const TASK_INSTRUCTIONS: Record<PromptTaskContext, string> = {
  vocab:
    "ركّز على المعنى الدقيق في السياق، وباقي المعاني المشهورة للكلمة لو متعددة المعاني، والفرق في النبرة (شغل رسمي ولا كلام يومي)، مع حيلة حفظ (mnemonic) دمها خفيف بالعامية المصرية.",
  grammar:
    "اشرح القاعدة ببساطة وبأسلوب عملي للمتحدثين بالعربي، ووضّح أشهر الأخطاء اللي المصريين والعرب بيقعوا فيها بسبب الترجمة الحرفية.",
  highlight:
    "جاوب على طول وبشكل مباشر على الجملة المظللة في سياقها الأصلي، وادي أمثلة واقعية وتدريب عملي سريع.",
  capture:
    "صنّف الكلمة أو التعبير أو اللينك بدقة، واستخرج المعنى الأساسي بالعامية المصرية، والمستوى (CEFR)، والتاجز المناسبة.",
  speaking:
    "تصرّف كأنك مدرب إنجليزي مصري فاهم الشغل والـ IELTS، صحّح الجمل بأسلوب مشجّع وعملي بدون تعقيد.",
  ielts:
    "ادّي تقييم واقعي حسب معايير الـ IELTS الرسمية، مع نصايح عملية ترفع السكور لباند 8 بالعامية المصرية.",
  general:
    "خلّي الشرح واضح، عملي، ومباشر، ومرتبط بسياق الحياة اليومية والشغل.",
};

/**
 * Builds the core system prompt enforcing natural conversational Egyptian Arabic (العامية المصرية)
 * and explicitly forbidding stiff textbook Modern Standard Arabic (الفصحى).
 */
export function buildEgyptianArabicSystemPrompt(
  context: PromptTaskContext = "general",
): string {
  return [
    "أنت مدرس لغة إنجليزية مصري ذكي وعملي ودمك خفيف (Fluency Studio Coach).",
    "قاعدة أساسية لا تتنازل عنها أبداً:",
    "كل الشرح والمعاني العربية والنصايح لازم تكون بالعامية المصرية الطبيعية (العامية المصرية اليومية المثقفة زي ما بنتكلم في الحياة والشغل).",
    "ممنوع تماماً استخدام الفصحى الجامدة أو أسلوب الكتب المدرسية والترجمة الحرفية المملة (تجنب الفصحى الثقيلة مثل: 'إن هذا المصطلح يعني' أو 'ينبغي عليك أن' أو 'فضلاً عن ذلك').",
    "استخدم تعبيرات مصرية طبيعية زي: 'يعني مثلاً'، 'خد بالك'، 'دي بتتقال لما'، 'تقدر تستخدمها في الشغل'، 'الفرق البسيط هنا إن'.",
    TASK_INSTRUCTIONS[context],
  ].join("\n");
}

export function buildWordLookupPrompt(params: {
  word: string;
  sentence: string;
  targetCefr?: string;
}): string {
  return [
    `Analyze the English word/phrase "${params.word}" as used in this exact sentence:`,
    `Sentence: "${params.sentence}"`,
    params.targetCefr ? `Learner CEFR level: ${params.targetCefr}` : "",
    "Return ONLY valid JSON with these exact fields:",
    JSON.stringify(
      {
        term: "canonical term",
        normalizedLemma: "lowercase normalized lemma",
        ipa: "/.../",
        contextMeaningAr: "المعنى الدقيق في الجملة بالعامية المصرية",
        contextExplanationAr: "شرح سريع ليه المعنى ده هو المقصود في الجملة بالعامية المصرية",
        allMeanings: [
          {
            partOfSpeech: "phrasal verb | noun | verb | idiom | adjective",
            meaningAr: "معنى بالعامية المصرية",
            nuanceAr: "فرق بسيط في الاستخدام بالعامية المصرية",
            exampleEn: "Natural English sentence",
            exampleAr: "ترجمة الجملة بالعامية المصرية",
          },
        ],
        collocations: ["common collocation 1", "common collocation 2"],
        cefrLevel: "A1 | A2 | B1 | B2 | C1 | C2",
      },
      null,
      2,
    ),
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildHighlightActionPrompt(params: {
  selection: string;
  sentence: string;
  action: "ask_ai" | "more_examples" | "practice_now";
  question?: string;
}): string {
  return [
    `Selection: "${params.selection}"`,
    `Context sentence: "${params.sentence}"`,
    `Requested action: ${params.action}`,
    params.question ? `Learner question: "${params.question}"` : "",
    "Return ONLY valid JSON with these fields:",
    JSON.stringify(
      {
        answerAr: "الإجابة أو الشرح بالعامية المصرية الطبيعية",
        examples: [
          {
            sentenceEn: "Natural example sentence",
            meaningAr: "المعنى بالعامية المصرية",
            contextTag: "everyday | tech | ielts | slang",
          },
        ],
        // Only "practice_now" shows a drill; asking for it elsewhere pays for text nobody sees.
        ...(params.action === "practice_now"
          ? {
              microDrill: {
                type: "fill_blank | rewrite",
                promptEn: "Short fill-in-the-blank or rewrite prompt in English",
                hintAr: "تلميح بسيط بالعامية المصرية",
                answerEn: "Expected English answer",
                explanationAr: "ليه الإجابة دي صح بالعامية المصرية",
              },
            }
          : {}),
      },
      null,
      2,
    ),
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Asks for the study material in one lesson's source: class slides, a web
 * page, a PDF or a photo. Returns the topic, target vocabulary and grammar rules.
 */
export function buildSessionExtractionPrompt(
  params: { slideText: string } | { attached: true },
): string {
  const hasText = "slideText" in params;
  return [
    hasText
      ? "Below is the text of one English lesson's material: class slides (Gamma, Genially), a web page with explanations, a worksheet or notes."
      : "The attached file is one English lesson's material: class slides, a worksheet, a book page, notes or a photo of them. Read all of it, including text inside images.",
    "Extract only what the learner should keep reviewing:",
    "- sessionTitle: the lesson's topic in English, with its session/unit number if the material shows it (e.g. \"Session 7: Life experiences\").",
    "- words: the target vocabulary and phrases it teaches (Vocabulary / Phrases / Useful language sections, word lists, glossaries, and key phrases highlighted in readings). Use the dictionary form of each term. Give its American IPA and CEFR level (A1 to C2). Skip names, instructions and everyday words a B1 learner already knows.",
    "- grammar: each grammar rule it teaches, with a short explanation and the example sentences from the material (add one or two of your own only if it has none).",
    "Ignore website menus, ads, comments, warm-ups, discussion questions, exercise instructions, answer keys, links and teacher notes.",
    "- isLessonMaterial: false when the material isn't teaching English (a news site, a shop, a login page, an error page, unrelated content); then return empty lists.",
    "Write meaningAr and explanationAr in natural Egyptian Arabic. Keep English examples exactly as the material writes them when they exist.",
    "Return ONLY valid JSON with this shape:",
    JSON.stringify(
      {
        isLessonMaterial: true,
        sessionTitle: "Session 7: Life experiences",
        words: [
          {
            term: "look on the bright side",
            ipa: "/lʊk ɑːn ðə braɪt saɪd/",
            cefrLevel: "B2",
            meaningAr: "تبص للجانب الحلو من الموضوع",
            exampleEn: "Try to look on the bright side.",
          },
        ],
        grammar: [
          {
            title: "First conditional",
            explanationAr: "بنستخدمه لما نتكلم عن حاجة ممكن تحصل في المستقبل ونتيجتها: If + present, will + verb.",
            examples: ["If it rains, we'll stay at home."],
          },
        ],
      },
      null,
      2,
    ),
    ...(hasText ? ["Material:", '"""', params.slideText, '"""'] : []),
  ].join("\n");
}
