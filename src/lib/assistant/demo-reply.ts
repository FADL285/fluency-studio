import "server-only";
import type { LearnerRagContext } from "@/lib/assistant/learner-context";
import type { TutorReply } from "@/lib/assistant/reply-shape";

/** Local Demo Mode never calls Gemini: this answers from the demo learner's data instead. */
export function buildDemoReply(
  query: string,
  ctx: LearnerRagContext,
): TutorReply {
  const lower = query.toLowerCase();
  const { snapshot } = ctx;
  const topCorrections = ctx.recentCorrections.slice(0, 2);
  const topStruggleVocab = ctx.strugglingWords.slice(0, 3);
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
      topStruggleVocab.length > 0
        ? topStruggleVocab
        : ctx.topVocabMatches.filter((v) => v.type !== "correction").slice(0, 3);
    const quizLines = vocabList
      .map(
        (v, idx) =>
          `${idx + 1}) كلمة "${v.term}" (اتبحثت ${v.lookupStruggleCount}x${"lapses" in v && v.lapses > 0 ? `، واتنست ${v.lapses}x` : ""})${v.primaryMeaningAr ? `: معناها "${v.primaryMeaningAr}"` : ""} — جرّب تستخدمها في جملة عن شغلك أو يومك!`,
      )
      .join("\n");

    return {
      content: [
        `يلا نعمل اختبار سريع على أكتر كلمات محتاجة تثبيت في خزنتك (عندك ${snapshot.dueCardsCount} كارت مستحق و ${snapshot.struggleVocabCount} كلمة بتنساها أو بترجع تدوّر عليها):`,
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
      `من ملخص مستواك الحالي: ${snapshot.overallCefr ? `مستواك العام ${snapshot.overallCefr}، و` : ""}سكور الـ IELTS التقديري ${snapshot.estimatedIeltsBand.toFixed(1)} (هدفك ${snapshot.targetIeltsBand.toFixed(1)}).${snapshot.benchmarkDue ? " وخد بالك إن عدّى أكتر من 30 يوم على آخر EF SET benchmark فممتاز لو عملت Quick Check 15 دقيقة النهاردة." : ""}`,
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
        : [`Profile: ${snapshot.overallCefr ? `${snapshot.overallCefr} · ` : ""}Band ${snapshot.estimatedIeltsBand.toFixed(1)}`],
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
