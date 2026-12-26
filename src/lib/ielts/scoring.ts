import type {
  CefrOrPreA1,
  EfSetMappingResult,
  IeltsWritingGradingResult,
  WeaknessInsightDto,
} from "@/lib/ielts/types";
import type { CefrLevel, IeltsTrack } from "@/lib/types/domain";

export interface IeltsWritingCriteriaScores {
  taskResponse: number;
  coherenceCohesion: number;
  lexicalResource: number;
  grammaticalRangeAccuracy: number;
}

export interface IeltsSpeakingCriteriaScores {
  fluencyCoherence: number;
  lexicalResource: number;
  grammaticalRangeAccuracy: number;
  pronunciation: number;
}

export interface WeaknessRankingInput {
  /** How many different words the learner looked up again. */
  struggleVocabCount: number;
  /** How many times they looked those words up in total. */
  vocabLookupCount: number;
  forgottenWordCount: number;
  topWeakSoundErrors: Array<{
    phonemeOrPattern: string;
    label: string;
    errorCount: number;
    exampleWord: string;
  }>;
  lowestIeltsCriterion: string;
  lowestIeltsBand: number;
  targetIeltsBand?: number;
  grammarErrorCount?: number;
  recentMistakeExamples?: string[];
  struggleVocabTerms?: string[];
}

export interface BenchmarkDueStatus {
  isDue: boolean;
  daysSinceLast: number | null;
  lastTestDate: string | null;
}

/**
 * Normalizes `CefrOrPreA1` down to the strict 6-tier `CefrLevel` stored in `user_profile` and `benchmark_tests`.
 */
export function toStandardCefr(cefr: CefrOrPreA1): CefrLevel {
  return cefr === "Pre-A1" ? "A1" : cefr;
}

/**
 * Maps an EF SET 0–100 score onto official EF SET CEFR bands and estimated IELTS equivalents.
 */
export function mapEfSetScore(score: number): EfSetMappingResult {
  const safeScore = Number.isFinite(score) ? score : 0;
  const clamped = Math.round(Math.min(100, Math.max(0, safeScore)));

  if (clamped <= 20) {
    return {
      score100: clamped,
      cefrLevel: "Pre-A1",
      ieltsBandEquiv: clamped === 0 ? 0.0 : 0.5,
      description:
        "Pre-A1 Starter — Building core high-frequency phrases and everyday listening recognition.",
    };
  }

  if (clamped <= 30) {
    const ieltsBandEquiv = clamped <= 25 ? 1.0 : 1.5;
    return {
      score100: clamped,
      cefrLevel: "A1",
      ieltsBandEquiv,
      description:
        "A1 Beginner — Handles familiar everyday expressions and simple introductions.",
    };
  }

  if (clamped <= 40) {
    const ieltsBandEquiv = clamped <= 35 ? 2.0 : 2.5;
    return {
      score100: clamped,
      cefrLevel: "A2",
      ieltsBandEquiv,
      description:
        "A2 Elementary — Navigates routine exchanges and straightforward workplace or travel topics.",
    };
  }

  if (clamped <= 50) {
    const ieltsBandEquiv =
      clamped <= 43 ? 4.0 : clamped <= 47 ? 4.5 : 5.0;
    return {
      score100: clamped,
      cefrLevel: "B1",
      ieltsBandEquiv,
      description:
        "B1 Intermediate — Expresses connected thoughts on work and daily life with moderate accuracy.",
    };
  }

  if (clamped <= 60) {
    const ieltsBandEquiv =
      clamped <= 53 ? 5.5 : clamped <= 57 ? 6.0 : 6.5;
    return {
      score100: clamped,
      cefrLevel: "B2",
      ieltsBandEquiv,
      description:
        "B2 Upper-Intermediate — Interacts comfortably with native speakers on technical and everyday topics.",
    };
  }

  if (clamped <= 70) {
    const ieltsBandEquiv =
      clamped <= 63 ? 7.0 : clamped <= 67 ? 7.5 : 8.0;
    return {
      score100: clamped,
      cefrLevel: "C1",
      ieltsBandEquiv,
      description:
        "C1 Advanced — Fluent, flexible communication with strong lexical control and idiomatic range.",
    };
  }

  const ieltsBandEquiv =
    clamped <= 80 ? 8.0 : clamped <= 90 ? 8.5 : 9.0;
  return {
    score100: clamped,
    cefrLevel: "C2",
    ieltsBandEquiv,
    description:
      "C2 Proficient — Near-native precision, nuance, and effortless comprehension across complex discourse.",
  };
}

/**
 * Applies official IELTS rounding to an average of 4 criteria or 4 skill bands:
 * `.25` rounds up to `.5`, `.75` rounds up to the next whole band.
 */
export function roundIeltsBand(rawBand: number): number {
  const safe = Number.isFinite(rawBand) ? rawBand : 0;
  const clamped = Math.min(9, Math.max(0, safe));
  return Math.min(9, Math.max(0, Math.round((clamped + 1e-9) * 2) / 2));
}

/**
 * Calculates the official IELTS overall band from 4 criteria scores (or skill bands)
 * using nearest-0.5 rounding rules.
 */
export function calculateIeltsOverallBand(
  criteria:
    | IeltsWritingCriteriaScores
    | IeltsSpeakingCriteriaScores
    | Record<string, number>
    | number[],
): number {
  const values = Array.isArray(criteria)
    ? criteria
    : Object.values(criteria).filter(
        (val): val is number => typeof val === "number" && Number.isFinite(val),
      );

  if (values.length === 0) return 0;

  const avg = values.reduce((sum, score) => sum + score, 0) / values.length;
  return roundIeltsBand(avg);
}

const CRITERION_LABELS: Record<string, { title: string; adviceAr: string }> = {
  taskResponse: {
    title: "IELTS Task Achievement & Response",
    adviceAr:
      "في الـ IELTS Writing لازم كل فقرة تجاوب على كل أجزاء السؤال بأمثلة واضحة، وتحافظ على نبرة مناسبة للرسالة أو المقال.",
  },
  coherenceCohesion: {
    title: "IELTS Coherence & Linking Flow",
    adviceAr:
      "تنظيم الفقرات وربط الأفكار بـ linking phrases طبيعية (زي On top of that / That said) بدل التكرار بيرفع السكور بسرعة.",
  },
  lexicalResource: {
    title: "IELTS Lexical Range & Collocations",
    adviceAr:
      "استبدل الكلمات العامة (good, bad, big) بتعبيرات دقيقة و collocations طبيعية ترفع Lexical Resource فوق Band 7.5.",
  },
  grammaticalRangeAccuracy: {
    title: "IELTS Grammatical Range & Accuracy",
    adviceAr:
      "أكبر مكسب سريع في الـ Band هو تنويع الجمل (complex clauses + conditionals) مع تظبيط الأزمنة وحروف الجر.",
  },
  fluencyCoherence: {
    title: "IELTS Speaking Fluency & Elaboration",
    adviceAr:
      "ما تكتفيش بجملة قصيرة — ادّي السبب + مثال سريع + رأيك الشخصي عشان تبان طليق من غير تردد.",
  },
  pronunciation: {
    title: "IELTS Speaking Pronunciation & Stress",
    adviceAr:
      "تظبيط مخارج الحروف والـ word stress في الكلمات الطويلة بيدي وضوح فوري في امتحان الـ Speaking.",
  },
};

/**
 * Evaluates all learner weakness signals (struggle vocab, lapsed cards, weak sounds,
 * lowest IELTS rubric criterion, grammar errors) and ranks them descending by `priorityScore`.
 */
export function rankWeaknessInsights(
  input: WeaknessRankingInput,
): WeaknessInsightDto[] {
  const targetBand = input.targetIeltsBand ?? 8.0;
  const insights: WeaknessInsightDto[] = [];

  // 1. Pronunciation weak sounds signal
  const sortedSounds = [...input.topWeakSoundErrors].sort(
    (a, b) => b.errorCount - a.errorCount,
  );
  const topSound = sortedSounds[0];
  const totalSoundErrors = sortedSounds.reduce(
    (sum, s) => sum + Math.max(0, s.errorCount),
    0,
  );
  // Real accounts start with untried sounds: a sound without errors is not a mistake to report.
  const missedSounds = sortedSounds.filter((s) => s.errorCount > 0);
  const missedSound = missedSounds[0];
  const pronunciationScore = topSound
    ? Math.round((topSound.errorCount * 4 + totalSoundErrors * 1.5) * 10) / 10
    : 8;

  insights.push({
    id: "weakness-pronunciation",
    category: "pronunciation",
    title: missedSound
      ? `Pronunciation Drill: ${missedSound.label}`
      : "Pronunciation & Connected Speech Polish",
    summaryAr: missedSound
      ? `لاحظنا ${totalSoundErrors} أخطاء نطق متكررة خصوصاً في ${missedSound.label} (${missedSound.phonemeOrPattern}) زي كلمة "${missedSound.exampleWord}". دقيقتين shadowing يومياً هيفرقوا جداً في وضوح كلامك.`
      : "كمّل تدريبات مخارج الحروف والـ connected speech عشان نطقك يفضل طبيعي وواضح في الكلام السريع.",
    priorityScore: pronunciationScore,
    exampleMistakes:
      missedSounds.length > 0
        ? missedSounds
            .slice(0, 3)
            .map((s) => `${s.phonemeOrPattern} in "${s.exampleWord}" (${s.errorCount}x)`)
        : ["/θ/ in think", "/p/ in deploy"],
    recommendedAction: "Practice 3-sentence weak sound micro-drills in Voice Lab",
    route: "/speak?tab=sounds",
  });

  // 2. Vocabulary struggle + lapsed FSRS signal
  const vocabScore =
    Math.round(
      (Math.max(0, input.vocabLookupCount) * 3.2 +
        Math.max(0, input.forgottenWordCount) * 4.0) *
        10,
    ) / 10;

  const vocabSignals = [
    input.struggleVocabCount > 0 &&
      `كلمات دوّرت عليها تاني: ${input.struggleVocabCount}`,
    input.forgottenWordCount > 0 &&
      `كلمات نسيتها في المراجعة: ${input.forgottenWordCount}`,
  ].filter(Boolean);

  insights.push({
    id: "weakness-vocab",
    category: "vocab",
    title: "High-Struggle & Lapsed FSRS Cards",
    summaryAr:
      vocabSignals.length > 0
        ? `${vocabSignals.join("، ")}. راجعهم في السياق دلوقتي قبل ما يضيعوا من الذاكرة.`
        : "كروت الفوكاب عندك ماشية كويس! زوّد تعبيرات C1 جديدة في الخزنة عشان ترفع حصيلتك.",
    priorityScore: Math.max(4, vocabScore),
    exampleMistakes:
      input.struggleVocabTerms && input.struggleVocabTerms.length > 0
        ? input.struggleVocabTerms.slice(0, 3)
        : ["figure out (context lookup)", "swamped (work register)", "barring (C1 formal)"],
    recommendedAction: "Clear priority boosted cards in FSRS Memory Vault",
    route: "/vault",
  });

  // 3. IELTS rubric criterion gap signal
  const bandGap = Math.max(0.5, targetBand - input.lowestIeltsBand);
  const ieltsScore = Math.round(bandGap * 28 * 10) / 10;
  const criterionMeta = CRITERION_LABELS[input.lowestIeltsCriterion] ?? {
    title: `IELTS Criterion: ${input.lowestIeltsCriterion}`,
    adviceAr:
      "تركيز موجه على أضعف معيار في الـ IELTS هيرفع المعدل العام أسرع بكتير من المذاكرة العشوائية.",
  };

  insights.push({
    id: "weakness-ielts",
    category: "ielts",
    title: `${criterionMeta.title} (Band ${input.lowestIeltsBand.toFixed(1)} → ${targetBand.toFixed(1)})`,
    summaryAr: `أقل معيار عندك حالياً في الـ IELTS هو ${input.lowestIeltsCriterion} بسكور ${input.lowestIeltsBand.toFixed(1)} وهدفك ${targetBand.toFixed(1)}. ${criterionMeta.adviceAr}`,
    priorityScore: ieltsScore,
    exampleMistakes: [
      `Current ${input.lowestIeltsCriterion}: Band ${input.lowestIeltsBand.toFixed(1)}`,
      `Target gap: -${Math.max(0, targetBand - input.lowestIeltsBand).toFixed(1)} bands`,
    ],
    recommendedAction: "Complete 1 timed Writing or Speaking drill in IELTS Studio",
    route: "/ielts",
  });

  // 4. Grammar accuracy & L1 interference signal
  const inferredGrammarErrors =
    input.grammarErrorCount ??
    (input.lowestIeltsCriterion === "grammaticalRangeAccuracy"
      ? Math.max(4, Math.round((8.5 - input.lowestIeltsBand) * 3.5))
      : 2);
  const grammarScore =
    Math.round(
      (inferredGrammarErrors * 4.5 +
        (input.lowestIeltsCriterion === "grammaticalRangeAccuracy" ? 20 : 8)) *
        10,
    ) / 10;

  insights.push({
    id: "weakness-grammar",
    category: "grammar",
    title: "Tense Accuracy & L1 Transfer Patterns",
    summaryAr:
      "في ترجمة سريعة من العربي بتظهر أخطاء في Present Perfect مع المدة (for/since) أو حروف الجر زي discuss about و I am agree. تدريب قصير في Grammar Notes هيقفل الغلطات دي نهائياً.",
    priorityScore: grammarScore,
    exampleMistakes:
      input.recentMistakeExamples && input.recentMistakeExamples.length > 0
        ? input.recentMistakeExamples.slice(0, 3)
        : [
            "Yesterday we discuss about -> Yesterday we discussed",
            "I am agree -> I completely agree",
            "since 3 years -> for 3 years",
          ],
    recommendedAction: "Review Tense & Preposition traps in Grammar Studio",
    route: "/learn",
  });

  return insights.sort((a, b) => b.priorityScore - a.priorityScore);
}

/**
 * Checks whether 30 or more days have elapsed since the user's most recent benchmark test.
 */
export function isBenchmarkDue(
  lastTestDateIso: string | null,
  now: Date = new Date(),
): BenchmarkDueStatus {
  if (!lastTestDateIso) {
    return { isDue: true, daysSinceLast: null, lastTestDate: null };
  }
  const lastMs = new Date(lastTestDateIso).getTime();
  if (Number.isNaN(lastMs)) {
    return { isDue: true, daysSinceLast: null, lastTestDate: null };
  }
  const daysSinceLast = Math.max(
    0,
    Math.floor((now.getTime() - lastMs) / 86_400_000),
  );
  return {
    isDue: daysSinceLast >= 30,
    daysSinceLast,
    lastTestDate: lastTestDateIso,
  };
}

export interface ObjectiveBenchmarkQuestion {
  id: string;
  skill: "reading" | "listening" | "grammar" | "vocab";
  weight: number;
  correctIndex: number;
  topicLabel: string;
}

/**
 * Converts objective answers + optional writing sample into a 0–100 EF SET scale score,
 * CEFR tier, per-skill scores, and identified weak areas.
 */
export function scoreObjectiveBenchmark(params: {
  questions: ObjectiveBenchmarkQuestion[];
  answers: Record<string, number | string>;
  writingSample?: string;
}): {
  overallScore100: number;
  mapping: EfSetMappingResult;
  skillScores: Record<string, number>;
  weakAreas: string[];
  correctCount: number;
  totalQuestions: number;
} {
  let totalWeight = 0;
  let earnedWeight = 0;
  let correctCount = 0;

  const skillTotals: Record<string, { earned: number; total: number }> = {
    reading: { earned: 0, total: 0 },
    listening: { earned: 0, total: 0 },
    grammar: { earned: 0, total: 0 },
    vocab: { earned: 0, total: 0 },
  };
  const missedTopics = new Set<string>();

  for (const q of params.questions) {
    const rawAns = params.answers[q.id];
    const numericAns =
      typeof rawAns === "number"
        ? rawAns
        : typeof rawAns === "string" && rawAns.trim() !== ""
          ? Number(rawAns)
          : -1;

    totalWeight += q.weight;
    skillTotals[q.skill].total += q.weight;

    if (numericAns === q.correctIndex) {
      earnedWeight += q.weight;
      correctCount += 1;
      skillTotals[q.skill].earned += q.weight;
    } else {
      missedTopics.add(q.topicLabel);
    }
  }

  const baseRatio = totalWeight > 0 ? earnedWeight / totalWeight : 0;
  // Scale objective score smoothly onto EF SET 18..94 range
  let score100 = Math.round(18 + baseRatio * 74);

  const writingWords = (params.writingSample ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  let writingScore = Math.max(25, Math.min(92, score100 - 4));
  if (writingWords >= 25) {
    const hasConnectors =
      /\b(however|moreover|consequently|nevertheless|although|despite|whereas|barring)\b/i.test(
        params.writingSample ?? "",
      );
    writingScore = Math.min(95, score100 + (hasConnectors ? 6 : 2));
    score100 = Math.round(score100 * 0.85 + writingScore * 0.15);
  }

  const skillScores: Record<string, number> = {};
  for (const [skill, tally] of Object.entries(skillTotals)) {
    if (tally.total > 0) {
      skillScores[skill] = Math.round(20 + (tally.earned / tally.total) * 74);
    }
  }
  skillScores.writing = writingScore;

  const mapping = mapEfSetScore(score100);
  return {
    overallScore100: mapping.score100,
    mapping,
    skillScores,
    weakAreas: Array.from(missedTopics).slice(0, 4),
    correctCount,
    totalQuestions: params.questions.length,
  };
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function clampCriterionBand(score: number): number {
  const clamped = Math.min(9, Math.max(4, score));
  return Math.round(clamped * 2) / 2;
}

/**
 * Deterministic Egyptian-Arabic IELTS Writing grader used in Local Demo Mode
 * or as a resilient fallback when Gemini is unavailable.
 */
export function gradeIeltsWritingDeterministic(params: {
  track: IeltsTrack;
  section: "writing_t1" | "writing_t2";
  prompt: string;
  response: string;
}): IeltsWritingGradingResult {
  const trimmed = params.response.trim();
  const words = countWords(trimmed);
  const minTarget = params.section === "writing_t1" ? 150 : 250;
  const paragraphs = trimmed.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  const sentences = trimmed.split(/[.!?]+/).filter((s) => s.trim().length > 0);

  const hasCohesiveDevices =
    /\b(however|moreover|furthermore|nevertheless|consequently|in addition|on the other hand|firstly|finally|that said|whereas)\b/gi;
  const cohesionMatches = trimmed.match(hasCohesiveDevices)?.length ?? 0;

  const advancedVocabMatches =
    trimmed.match(
      /\b(mitigate|sustainable|bottleneck|exacerbate|significant|subsequently|collaborate|prioritize|unprecedented|allocate|compelling|comprehensive|streamline|barring|drastically|crucial)\b/gi,
    )?.length ?? 0;

  const complexGrammarMatches =
    trimmed.match(
      /\b(although|despite|even though|which|whose|provided that|had\s+\w+\s+not|would have|not only|rather than)\b/gi,
    )?.length ?? 0;

  const lineFixes: IeltsWritingGradingResult["lineByLineFixes"] = [];

  if (/\bi am agree\b/i.test(trimmed)) {
    lineFixes.push({
      original: "I am agree",
      improved: "I strongly agree / I completely concur",
      reasonAr:
        "كلمة agree فعل مش صفة، فماينفعش نحط قبلها am — و strongly agree بتدي ثقل مناسب للـ IELTS.",
    });
  }
  if (/\bdiscuss about\b/i.test(trimmed)) {
    lineFixes.push({
      original: "discuss about",
      improved: "address / examine",
      reasonAr:
        "الفعل discuss ما بياخدش about بعده، وفي الكتابة الرسمية address أو examine بيدوك Lexical Resource أعلى.",
    });
  }
  if (/\bvery\s+(important|big|good|bad)\b/i.test(trimmed)) {
    lineFixes.push({
      original: "very important / very big / very good",
      improved: "crucial / substantial / highly effective",
      reasonAr:
        "تكرار كلمة very بينزل تقييم المفردات؛ استبدلها بصفات دقيقة زي crucial أو substantial.",
    });
  }
  if (/\bin my opinion,?\s*i think\b/i.test(trimmed)) {
    lineFixes.push({
      original: "In my opinion, I think",
      improved: "From my perspective, / I am convinced that",
      reasonAr:
        "الجمع بين in my opinion و I think فيه حشو (redundancy) — استخدم واحدة بس بصياغة أقوى.",
    });
  }
  if (/\binformations\b/i.test(trimmed)) {
    lineFixes.push({
      original: "informations",
      improved: "information / relevant details",
      reasonAr:
        "كلمة information اسم لا يُعد (uncountable) وما بيتحطلوش s أبداً.",
    });
  }

  if (lineFixes.length === 0 && sentences.length > 0) {
    const firstSentence = sentences[0].trim();
    lineFixes.push({
      original: firstSentence,
      improved:
        params.section === "writing_t1"
          ? params.track === "general"
            ? `I am writing regarding ${firstSentence.charAt(0).toLowerCase()}${firstSentence.slice(1).replace(/\.$/, "")}, and I would appreciate your prompt attention to this matter.`
            : `The visual data illustrates clear trends across the observed period, with ${firstSentence.charAt(0).toLowerCase()}${firstSentence.slice(1).replace(/\.$/, "")}.`
          : `While perspectives vary on this issue, a closer examination shows that ${firstSentence.charAt(0).toLowerCase()}${firstSentence.slice(1).replace(/\.$/, "")}.`,
      reasonAr:
        "تطوير الجملة الافتتاحية بتركيب أهدى وأوضح بيدي انطباع أول قوي للممتحن من أول سطر.",
    });
  }

  const lengthRatio = Math.min(1.15, words / minTarget);
  const lengthBoost = lengthRatio >= 1 ? 1.0 : lengthRatio >= 0.7 ? 0.5 : -0.5;
  const structureBoost = paragraphs.length >= 3 ? 0.5 : 0;

  const taskResponse = clampCriterionBand(
    5.5 + lengthBoost + structureBoost + (words >= minTarget + 25 ? 0.5 : 0),
  );
  const coherenceCohesion = clampCriterionBand(
    5.5 +
      (paragraphs.length >= 3 ? 0.5 : 0) +
      Math.min(1.5, cohesionMatches * 0.5),
  );
  const lexicalResource = clampCriterionBand(
    5.5 +
      Math.min(1.5, advancedVocabMatches * 0.5) +
      (lineFixes.some((f) => f.original.includes("very")) ? 0 : 0.5),
  );
  const grammaticalRangeAccuracy = clampCriterionBand(
    5.5 +
      Math.min(1.5, complexGrammarMatches * 0.5) -
      Math.min(1.0, Math.max(0, lineFixes.length - 1) * 0.5) +
      (sentences.length >= 4 ? 0.5 : 0),
  );

  const overallBand = calculateIeltsOverallBand({
    taskResponse,
    coherenceCohesion,
    lexicalResource,
    grammaticalRangeAccuracy,
  });

  const feedbackAr = [
    words < minTarget
      ? `عدد كلماتك دلوقتي ${words} كلمة (المطلوب في المهمة دي ${minTarget}+ كلمة عشان تتجنب خصم Task Achievement).`
      : `ممتاز! عدد كلماتك ${words} كلمة وده مغطي الحد الأدنى (${minTarget}+) بمساحة كويسة.`,
    paragraphs.length < 3
      ? "قسّم النص لـ 3–4 فقرات واضحة (مقدمة، فقرتين تفاصيل، وخاتمة) عشان الـ Coherence يطلع فوق 7.5."
      : "تقسيم الفقرات مرتب وبيساعد القارئ يتابع الفكرة بسلاسة.",
    `أعلى نقطة قوة عندك حالياً في Cohesion (${coherenceCohesion.toFixed(1)})، وأسرع حاجة هترفعك هي تنويع التراكيب النحوية والـ collocations في الـ Band 8.5 Rewrite اللي تحت.`,
  ].join(" ");

  const band85Rewrite =
    params.section === "writing_t1"
      ? params.track === "general"
        ? [
            "Dear Sir or Madam,",
            "",
            "I am writing to formally bring to your attention an urgent matter concerning the arrangement outlined in your recent notice. Having reviewed the timeline carefully, I noticed several practical constraints that merit immediate clarification.",
            "",
            "Specifically, while I fully appreciate the team's commitment to meeting upcoming milestones, the current schedule overlooks the bottleneck created by overlapping deliverables. To resolve this constructively, I would propose reallocating two additional business days for quality assurance so that standards are never compromised.",
            "",
            "I would be grateful if you could confirm whether this adjustment is feasible by the end of the week. Thank you in advance for your time and consideration.",
            "",
            "Yours faithfully,",
            "Ahmed",
          ].join("\n")
        : [
            "The chart compares key performance figures across the measured categories over the specified period, highlighting a pronounced divergence between early adoption and sustained growth.",
            "",
            "Overall, the most striking trend is the steady upward trajectory in the primary segment, which outpaced the remaining groups throughout the timeframe. By contrast, secondary figures experienced moderate fluctuations before stabilizing near the end of the period.",
            "",
            "Looking closely at the underlying numbers, initial disparities widened significantly in the middle phase, barring a brief plateau in the third quarter. Collectively, the data underscores a clear structural shift toward higher efficiency over time.",
          ].join("\n")
      : [
          "In contemporary societies, few debates carry greater practical weight than how rapid technological and workplace shifts reshape everyday quality of life. While some observers contend that traditional approaches remain more dependable, I am convinced that thoughtful modernization yields far stronger long-term benefits when balanced with clear safeguards.",
          "",
          "First and foremost, embracing flexible systems eliminates unnecessary bottlenecks and empowers individuals to focus on high-value problem solving. For instance, organizations that streamline routine workflows consistently report higher productivity alongside lower burnout rates. Moreover, wider access to structured digital resources enables professionals from diverse regions to compete on equal footing.",
          "",
          "Admittedly, rapid change can introduce short-term friction if teams cut corners on training or human oversight. Nevertheless, such risks can be effectively mitigated through transparent standards and continuous skill development.",
          "",
          "In conclusion, barring unforeseen regulatory setbacks, adopting balanced innovation represents the most sustainable path forward for both individuals and communities.",
        ].join("\n");

  return {
    overallBand,
    criteria: {
      taskResponse,
      coherenceCohesion,
      lexicalResource,
      grammaticalRangeAccuracy,
    },
    feedbackAr,
    lineByLineFixes: lineFixes,
    band85Rewrite,
  };
}

/**
 * Deterministic IELTS Speaking Part 1–3 grader for Demo Mode or Gemini fallback.
 */
export function gradeIeltsSpeakingDeterministic(params: {
  prompt: string;
  response: string;
}): {
  overallBand: number;
  criteria: IeltsSpeakingCriteriaScores;
  feedbackAr: string;
  lineByLineFixes: IeltsWritingGradingResult["lineByLineFixes"];
  band85ModelAnswer: string;
} {
  const trimmed = params.response.trim();
  const words = countWords(trimmed);
  const hasNaturalSignposting =
    /\b(honestly|to be honest|for instance|for example|on top of that|what really stands out|in the long run|when it comes to|tend to|actually)\b/gi;
  const signpostHits = trimmed.match(hasNaturalSignposting)?.length ?? 0;

  const lineFixes: IeltsWritingGradingResult["lineByLineFixes"] = [];
  if (/\bi very like\b/i.test(trimmed)) {
    lineFixes.push({
      original: "I very like",
      improved: "I'm really into / I genuinely enjoy",
      reasonAr:
        "في الكلام الطبيعي قبل الأفعال بنقول really أو genuinely بدل very، و I'm really into بتدي نكهة نيتيف ممتازة.",
    });
  }
  if (/\byesterday\s+i\s+go\b/i.test(trimmed)) {
    lineFixes.push({
      original: "Yesterday I go",
      improved: "Yesterday I went / Yesterday I headed over to",
      reasonAr:
        "طالما حددت yesterday يبقى لازم الفعل في الماضي — خلي بالك من تحويل الأفعال غير المنتظمة تلقائياً وقت الكلام.",
    });
  }
  if (/\bin my opinion,?\s*i think\b/i.test(trimmed)) {
    lineFixes.push({
      original: "In my opinion, I think",
      improved: "From my perspective, / Honestly, I'd say",
      reasonAr:
        "تجنب تكرار المعنى — في الـ IELTS Speaking جملة Honestly, I'd say بتفتح كلامك بشكل طبيعي جداً.",
    });
  }
  if (lineFixes.length === 0) {
    lineFixes.push({
      original: trimmed.split(/[.!?]/)[0]?.trim() || trimmed,
      improved:
        "To be honest, what really stands out to me is how much smoother things get when you focus on consistency rather than perfection.",
      reasonAr:
        "توسيع الجملة الأولى بـ opener طبيعي (To be honest / What really stands out) بيزود طاقتك في Fluency & Coherence.",
    });
  }

  const fluencyCoherence = clampCriterionBand(
    5.5 + (words >= 45 ? 1.0 : words >= 25 ? 0.5 : 0) + Math.min(1.0, signpostHits * 0.5),
  );
  const lexicalResource = clampCriterionBand(
    5.5 + Math.min(1.5, signpostHits * 0.5) + (words >= 55 ? 0.5 : 0),
  );
  const grammaticalRangeAccuracy = clampCriterionBand(
    6.0 + (/\b(which|although|because|if|since|while)\b/i.test(trimmed) ? 0.5 : 0) - Math.min(1.0, Math.max(0, lineFixes.length - 1) * 0.5),
  );
  const pronunciation = clampCriterionBand(6.5 + (words >= 40 ? 0.5 : 0));

  const overallBand = calculateIeltsOverallBand({
    fluencyCoherence,
    lexicalResource,
    grammaticalRangeAccuracy,
    pronunciation,
  });

  return {
    overallBand,
    criteria: {
      fluencyCoherence,
      lexicalResource,
      grammaticalRangeAccuracy,
      pronunciation,
    },
    feedbackAr: [
      `إجابتك طولها ${words} كلمة وواضح فيها فكرة متماسكة.`,
      words < 45
        ? "في Part 2 و Part 3 حاول تطول إجابتك لـ 60–110 كلمة باستخدام قاعدة (الرأي + السبب + مثال من حياتك أو شغلك)."
        : "طول الإجابة وتدفق الأفكار ممتازين — تقدر ترفع السكور لباند 8 باستخدام تعبيرات ربط طبيعية زي What really stands out is... و In the long run.",
    ].join(" "),
    lineByLineFixes: lineFixes,
    band85ModelAnswer:
      "To be honest, what I appreciate most about it is the balance between practicality and energy. For instance, whenever my schedule gets swamped during the week, having a predictable routine helps me stay calm and figure out what actually deserves priority. In the long run, I'd say small daily habits make far more difference than occasional intense sprints.",
  };
}
