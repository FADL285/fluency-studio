import { z } from "zod";
import type {
  SpeakingCorrectionDto,
  SpeakingPersonaId,
  WeakSoundRecordDto,
} from "@/lib/speaking/types";
import type { AccentPreference, CefrLevel } from "@/lib/types/domain";

export const speakingCorrectionInputSchema = z.object({
  userSentence: z.string().trim().min(1),
  correctedSentence: z.string().trim().min(1),
  errorType: z.enum(["grammar", "vocab", "phrasing", "pronunciation"]),
  explanationAr: z.string().trim().min(1),
  severity: z.enum(["low", "medium", "high"]),
});

export const detectedWeakSoundSchema = z.object({
  phonemeOrPattern: z.string().trim().min(1),
  label: z.string().trim().min(1),
  exampleWord: z.string().trim().min(1),
  tipAr: z.string().trim().min(1),
});

export const speakingSessionReportSchema = z.object({
  summaryAr: z.string().trim().min(1),
  estimatedBand: z.number().min(0).max(9),
  cefrEstimate: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]),
  corrections: z.array(speakingCorrectionInputSchema).default([]),
  detectedWeakSounds: z.array(detectedWeakSoundSchema).default([]),
});

export type SpeakingSessionReport = z.infer<typeof speakingSessionReportSchema>;
export type RuleBasedSpeakingUpgrade = z.infer<typeof speakingCorrectionInputSchema>;
export type DetectedWeakSound = z.infer<typeof detectedWeakSoundSchema>;

export const journalSubmitSchema = z.object({
  entryText: z
    .string()
    .trim()
    .min(5, "Write at least 5 characters in English for your 1-minute journal.")
    .max(4000, "Journal entry must be under 4,000 characters."),
  promptEn: z.string().trim().max(500).optional(),
  mood: z.string().trim().max(80).optional(),
});

export type JournalSubmitInput = z.infer<typeof journalSubmitSchema>;

export interface WeakSoundHitInput {
  phonemeOrPattern: string;
  label?: string;
  exampleWord: string;
  tipAr: string;
  drillSentences?: string[];
}

function buildDrillSentencesForPattern(
  phonemeOrPattern: string,
  exampleWord: string,
): string[] {
  const lower = phonemeOrPattern.toLowerCase();
  const cleanWord = exampleWord.trim() || "this";

  if (lower.includes("θ") || lower.includes("th")) {
    return [
      `I think we should rethink all three options before Thursday.`,
      `Thanks for walking through everything so thoroughly.`,
    ];
  }
  if (lower.includes("/p/") || lower.includes("p/ vs") || lower.includes("aspirated p")) {
    return [
      `Please prepare the deployment plan and put the paper on my desk.`,
      `Our pipeline processes public payloads properly.`,
    ];
  }
  if (lower.includes("schwa") || lower.includes("ə")) {
    return [
      `Let's talk about another important developer problem tomorrow.`,
      `The support system can confirm the common reason in a second.`,
    ];
  }
  if (lower.includes("stress") || lower.includes("linking")) {
    return [
      `We need to figure it out before the rest of the team logs on.`,
      `It's actually a comfortable setup once you get used to it.`,
    ];
  }

  return [
    `Try saying "${cleanWord}" clearly in a natural full sentence.`,
    `Practice linking "${cleanWord}" smoothly with the words around it.`,
  ];
}

/**
 * Aggregates a detected pronunciation weakness hit into an existing list of weak-sound records.
 * Matches `phonemeOrPattern` case-insensitively and preserves immutability.
 */
export function aggregateWeakSoundHit(
  records: WeakSoundRecordDto[],
  hit: WeakSoundHitInput,
): WeakSoundRecordDto[] {
  const normalizedTarget = hit.phonemeOrPattern.trim().toLowerCase();
  const existingIndex = records.findIndex(
    (record) => record.phonemeOrPattern.trim().toLowerCase() === normalizedTarget,
  );

  if (existingIndex >= 0) {
    return records.map((record, index) => {
      if (index !== existingIndex) return record;
      return {
        ...record,
        label: hit.label?.trim() || record.label,
        exampleWord: hit.exampleWord.trim() || record.exampleWord,
        tipAr: hit.tipAr.trim() || record.tipAr,
        errorCount: record.errorCount + 1,
        masteryScore: Math.max(10, record.masteryScore - 6),
      };
    });
  }

  const newRecord: WeakSoundRecordDto = {
    id: crypto.randomUUID(),
    phonemeOrPattern: hit.phonemeOrPattern.trim(),
    label: hit.label?.trim() || hit.phonemeOrPattern.trim(),
    exampleWord: hit.exampleWord.trim(),
    tipAr: hit.tipAr.trim(),
    errorCount: 1,
    masteryScore: 45,
    drillSentences:
      hit.drillSentences && hit.drillSentences.length > 0
        ? [...hit.drillSentences]
        : buildDrillSentencesForPattern(hit.phonemeOrPattern, hit.exampleWord),
    lastPracticedAt: null,
  };

  return [...records, newRecord];
}

/**
 * Updates `lastPracticedAt` and increases `masteryScore` (bounded <= 100) after a drill attempt.
 */
export function recordWeakSoundPractice(
  records: WeakSoundRecordDto[],
  id: string,
  score: number,
): WeakSoundRecordDto[] {
  const clampedScore = Math.min(100, Math.max(0, Math.round(score)));
  const nowIso = new Date().toISOString();

  return records.map((record) => {
    if (record.id !== id) return record;

    let nextMastery: number;
    if (clampedScore >= record.masteryScore) {
      const gain = Math.max(
        2,
        Math.round((clampedScore - record.masteryScore) * 0.45),
      );
      nextMastery = Math.min(100, record.masteryScore + gain);
    } else if (clampedScore >= 65) {
      nextMastery = Math.min(100, record.masteryScore + 2);
    } else {
      nextMastery = Math.max(
        10,
        Math.round(record.masteryScore * 0.85 + clampedScore * 0.15),
      );
    }

    return {
      ...record,
      masteryScore: nextMastery,
      lastPracticedAt: nowIso,
    };
  });
}

interface L1UpgradeRule {
  id: string;
  pattern: RegExp;
  replace: (clause: string) => string;
  errorType: RuleBasedSpeakingUpgrade["errorType"];
  severity: RuleBasedSpeakingUpgrade["severity"];
  explanationAr: string;
}

const IRREGULAR_PAST_BASE_MAP: Record<string, string> = {
  go: "went",
  see: "saw",
  come: "came",
  buy: "bought",
  meet: "met",
  eat: "ate",
  make: "made",
  take: "took",
  give: "gave",
  write: "wrote",
  speak: "spoke",
  do: "did",
  have: "had",
  get: "got",
  tell: "told",
  say: "said",
  send: "sent",
  find: "found",
  leave: "left",
  feel: "felt",
  think: "thought",
};

const UNCOUNTABLE_PLURALS: Record<string, string> = {
  informations: "information",
  advices: "advice",
  equipments: "equipment",
  feedbacks: "feedback",
  knowledges: "knowledge",
  homeworks: "homework",
  softwares: "software",
  researches: "research",
  staffs: "staff",
};

const L1_SPEAKING_RULES: L1UpgradeRule[] = [
  {
    id: "be-agree",
    pattern: /\b(am|is|are|was|were|'m|'re|'s)\s+(agree|disagree)\b/i,
    replace: (clause) =>
      clause.replace(
        /\b(?:I\s+am|I'm|we\s+are|we're|you\s+are|you're|they\s+are|they're)\s+(agree|disagree)\b/gi,
        (full, verb: string) => {
          const subject = full.split(/\s+|'/)[0];
          return `${subject} ${verb.toLowerCase()}`;
        },
      ).replace(
        /\b(he|she|it)\s+(?:is|'s)\s+(agree|disagree)\b/gi,
        (_, subject: string, verb: string) => `${subject} ${verb.toLowerCase()}s`,
      ).replace(
        /\b(was|were)\s+(agree|disagree)\b/gi,
        (_, _be: string, verb: string) => `${verb.toLowerCase()}d`,
      ).replace(
        /\b(am|is|are)\s+(agree|disagree)\b/gi,
        (_, _be: string, verb: string) => verb.toLowerCase(),
      ),
    errorType: "grammar",
    severity: "medium",
    explanationAr:
      "في الإنجليزي بنقول I agree على طول من غير am/is/are لأن agree فعل مش صفة.",
  },
  {
    id: "past-time-base-verb",
    pattern:
      /\b(?:yesterday|last\s+(?:night|week|month|year)|ago)\b[^.!?]*\b(?:I|we|you|they|he|she)\s+(go|see|come|buy|meet|eat|make|take|give|write|speak|do|have|get|tell|say|send|find|leave|feel|think)\b/i,
    replace: (clause) =>
      clause.replace(
        /\b(I|we|you|they|he|she)\s+(go|see|come|buy|meet|eat|make|take|give|write|speak|do|have|get|tell|say|send|find|leave|feel|think)\b/gi,
        (full, subject: string, verb: string) => {
          const past = IRREGULAR_PAST_BASE_MAP[verb.toLowerCase()];
          return past ? `${subject} ${past}` : full;
        },
      ),
    errorType: "grammar",
    severity: "high",
    explanationAr:
      "طالما حددت وقت خلص في الماضي زي yesterday أو last week، لازم الفعل يتقلب ماضي بسيط (مثلاً went بدل go).",
  },
  {
    id: "base-verb-then-yesterday",
    pattern:
      /\b(?:I|we|you|they|he|she)\s+(go|see|come|buy|meet|eat|make|take|give|write|speak|do|have|get|tell|say|send|find|leave|feel|think)\b[^.!?]*\b(?:yesterday|last\s+(?:night|week|month|year)|ago)\b/i,
    replace: (clause) =>
      clause.replace(
        /\b(I|we|you|they|he|she)\s+(go|see|come|buy|meet|eat|make|take|give|write|speak|do|have|get|tell|say|send|find|leave|feel|think)\b/gi,
        (full, subject: string, verb: string) => {
          const past = IRREGULAR_PAST_BASE_MAP[verb.toLowerCase()];
          return past ? `${subject} ${past}` : full;
        },
      ),
    errorType: "grammar",
    severity: "high",
    explanationAr:
      "وجود كلمة بتدل على الماضي زي yesterday معناه إن الفعل لازم يكون في الماضي البسيط (زي went أو saw).",
  },
  {
    id: "very-verb",
    pattern: /\bvery\s+(like|love|enjoy|appreciate|hate|want)\b/i,
    replace: (clause) =>
      clause.replace(
        /\bvery\s+(like|love|enjoy|appreciate|hate|want)\b/gi,
        (_, verb: string) => `really ${verb.toLowerCase()}`,
      ),
    errorType: "phrasing",
    severity: "medium",
    explanationAr:
      "كلمة very بتيجي قبل الصفات مش الأفعال؛ قبل like أو enjoy بنقول really like أو really enjoy عشان تطلع طبيعية زي النيتيف.",
  },
  {
    id: "uncountable-plural",
    pattern:
      /\b(informations|advices|equipments|feedbacks|knowledges|homeworks|softwares|researches|staffs)\b/i,
    replace: (clause) =>
      clause.replace(
        /\b(informations|advices|equipments|feedbacks|knowledges|homeworks|softwares|researches|staffs)\b/gi,
        (word) => UNCOUNTABLE_PLURALS[word.toLowerCase()] ?? word,
      ),
    errorType: "grammar",
    severity: "medium",
    explanationAr:
      "كلمات زي information و advice و feedback ما بتتجمعش في الإنجليزي بـ s؛ بنقول more information أو a piece of advice.",
  },
  {
    id: "discuss-about",
    pattern: /\bdiscuss\s+about\b/i,
    replace: (clause) => clause.replace(/\bdiscuss\s+about\b/gi, "discuss"),
    errorType: "grammar",
    severity: "medium",
    explanationAr:
      "الفعل discuss بيجي بعده الموضوع على طول من غير about (بنقول discuss the timeline، أو talk about the timeline).",
  },
  {
    id: "explain-me",
    pattern: /\b(explain|suggest|recommend)\s+(me|us|him|her|them)\b/i,
    replace: (clause) =>
      clause.replace(
        /\b(explain|suggest|recommend)\s+(me|us|him|her|them)\b/gi,
        (_, verb: string, obj: string) => `${verb} to ${obj.toLowerCase()}`,
      ),
    errorType: "grammar",
    severity: "medium",
    explanationAr:
      "مع أفعال زي explain و suggest لازم نحط to قبل الشخص: مثلاً explain it to me مش explain me.",
  },
  {
    id: "depend-of",
    pattern: /\b(depends?|depending)\s+of\b/i,
    replace: (clause) =>
      clause.replace(/\b(depends?|depending)\s+of\b/gi, "$1 on"),
    errorType: "grammar",
    severity: "medium",
    explanationAr:
      "بنترجمها من العربي 'يعتمد على' فالأصح في الإنجليزي depends on مش depends of.",
  },
  {
    id: "in-the-same-time",
    pattern: /\bin\s+the\s+same\s+time\b/i,
    replace: (clause) =>
      clause.replace(/\bin\s+the\s+same\s+time\b/gi, "at the same time"),
    errorType: "phrasing",
    severity: "low",
    explanationAr:
      "التركيبة الطبيعية اللي النيتيف بيقولها دايماً هي at the same time مش in the same time.",
  },
  {
    id: "more-comparative",
    pattern: /\bmore\s+(better|easier|faster|harder|cheaper|stronger|bigger)\b/i,
    replace: (clause) =>
      clause.replace(
        /\bmore\s+(better|easier|faster|harder|cheaper|stronger|bigger)\b/gi,
        (_, comp: string) => `much ${comp.toLowerCase()}`,
      ),
    errorType: "grammar",
    severity: "medium",
    explanationAr:
      "كلمة better أو easier هي أصلاً صيغة مقارنة، فما ينفعش نحط قبلها more؛ لو عايز تأكد عليها قول much better.",
  },
  {
    id: "open-close-light",
    pattern: /\b(open|close)\s+the\s+(light|lights|ac|tv|fan)\b/i,
    replace: (clause) =>
      clause.replace(
        /\b(open|close)\s+the\s+(light|lights|ac|tv|fan)\b/gi,
        (_, action: string, device: string) =>
          `${action.toLowerCase() === "open" ? "turn on" : "turn off"} the ${device.toLowerCase()}`,
      ),
    errorType: "vocab",
    severity: "medium",
    explanationAr:
      "للنور والأجهزة بنستخدم turn on / turn off مش open / close اللي بتستخدم للباب أو الشباك.",
  },
  {
    id: "do-mistake-decision",
    pattern: /\b(do|did|doing)\s+a\s+(mistake|decision|choice)\b/i,
    replace: (clause) =>
      clause.replace(
        /\b(do|did|doing)\s+a\s+(mistake|decision|choice)\b/gi,
        (_, verb: string, noun: string) => {
          const mapped =
            verb.toLowerCase() === "did"
              ? "made"
              : verb.toLowerCase() === "doing"
                ? "making"
                : "make";
          return `${mapped} a ${noun.toLowerCase()}`;
        },
      ),
    errorType: "vocab",
    severity: "medium",
    explanationAr:
      "في الإنجليزي بنقول make a mistake و make a decision مش do.",
  },
  {
    id: "have-years-old",
    pattern: /\b(have|has)\s+(\d+)\s+years(?:\s+old)?\b/i,
    replace: (clause) =>
      clause
        .replace(
          /\bI\s+have\s+(\d+)\s+years(?:\s+old)?\b/gi,
          "I am $1 years old",
        )
        .replace(
          /\b(he|she)\s+has\s+(\d+)\s+years(?:\s+old)?\b/gi,
          "$1 is $2 years old",
        ),
    errorType: "phrasing",
    severity: "medium",
    explanationAr:
      "في الإنجليزي بنعبر عن العمر بـ verb to be (I am ... years old) مش I have.",
  },
];

function applyAllRuleFixes(clause: string): string {
  let updated = clause;
  for (const rule of L1_SPEAKING_RULES) {
    if (rule.pattern.test(updated)) {
      updated = rule.replace(updated);
    }
  }
  return updated.replace(/\s+/g, " ").trim();
}

/**
 * Deterministically detects common Arabic-speaker L1 mistakes in an English transcript
 * and returns natural native upgrades with Egyptian Arabic explanations.
 */
export function extractRuleBasedSpeakingUpgrades(
  transcript: string,
): RuleBasedSpeakingUpgrade[] {
  const cleanTranscript = transcript.trim();
  if (!cleanTranscript) return [];

  const rawSentences = cleanTranscript
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const clauses: string[] = [];
  for (const sentence of rawSentences) {
    // Split multi-clause sentences joined by ", and " or " and <pronoun>" only when both sides are substantial clauses
    const parts = sentence
      .split(/,\s+(?:and|but)\s+|\s+(?:and|but)\s+(?=(?:I|we|you|they|he|she|it|let's|can)\b)/i)
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      clauses.push(...parts);
    } else {
      clauses.push(sentence);
    }
  }

  const results: RuleBasedSpeakingUpgrade[] = [];
  const seenKeys = new Set<string>();

  for (const clause of clauses) {
    const matchedRules = L1_SPEAKING_RULES.filter((rule) =>
      rule.pattern.test(clause),
    );
    if (matchedRules.length === 0) continue;

    const cleanCorrected = applyAllRuleFixes(clause);
    if (!cleanCorrected || cleanCorrected.toLowerCase() === clause.toLowerCase()) {
      continue;
    }

    for (const rule of matchedRules) {
      const dedupKey = `${rule.id}::${clause.toLowerCase()}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      results.push({
        userSentence: clause,
        correctedSentence: cleanCorrected,
        errorType: rule.errorType,
        explanationAr: rule.explanationAr,
        severity: rule.severity,
      });
    }
  }

  return results;
}

const VOICED_TH_SET = new Set([
  "the",
  "this",
  "that",
  "these",
  "those",
  "they",
  "them",
  "their",
  "there",
  "then",
  "though",
  "with",
  "other",
  "together",
]);

/**
 * Detects recurring English sound patterns in a learner's transcript
 * relevant to Egyptian Arabic speakers (/θ/ vs /s/, /p/ vs /b/, Schwa /ə/, Word Stress & Linking).
 */
export function detectWeakSoundsFromText(
  text: string,
  accent: AccentPreference = "US",
): DetectedWeakSound[] {
  const words = text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) ?? [];
  if (words.length === 0) return [];

  const detected: DetectedWeakSound[] = [];
  const seen = new Set<string>();

  const add = (item: DetectedWeakSound) => {
    const key = item.phonemeOrPattern.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    detected.push(item);
  };

  for (const rawWord of words) {
    const lower = rawWord.toLowerCase();

    if (lower.includes("th") && !VOICED_TH_SET.has(lower) && lower !== "thomas") {
      add({
        phonemeOrPattern: "/θ/ vs /s/",
        label: "Voiceless TH (/θ/)",
        exampleWord: rawWord,
        tipAr: `في "${rawWord}" طلّع طرف لسانك خفيف بين سنانك وانفخ هوا بس (/θ/) بدل ما تنطقها S.`,
      });
    }

    if (
      lower.includes("p") &&
      !lower.includes("ph") &&
      !lower.startsWith("ps") &&
      !lower.startsWith("pn")
    ) {
      add({
        phonemeOrPattern: "/p/ vs /b/",
        label: "Aspirated P (/pʰ/)",
        exampleWord: rawWord,
        tipAr: `اضغط شفايفك وطلّع دفعة هوا واضحة مع الـ P في "${rawWord}" عشان ما تتسمعش B.`,
      });
    }

    if (
      /^(about|around|today|tomorrow|another|important|problem|system|support|confirm|developer|comfortable|definitely|actually|probably|communication|architecture)$/.test(
        lower,
      )
    ) {
      add({
        phonemeOrPattern: "Schwa /ə/",
        label: "Unstressed Schwa (/ə/)",
        exampleWord: rawWord,
        tipAr: `خفّف المقطع غير المشدد في "${rawWord}" لصوت شوا /ə/ سريع ومريح بدل ما تشد كل الحروف المتحركة.`,
      });
    }
  }

  // Word Stress & Linking check (consonant-to-vowel linking across adjacent words)
  for (let i = 0; i < words.length - 1; i += 1) {
    const first = words[i];
    const second = words[i + 1];
    if (
      first &&
      second &&
      /[bcdfgjklmnpqrstvwxz]$/i.test(first) &&
      /^[aeiou]/i.test(second)
    ) {
      add({
        phonemeOrPattern: "Word Stress & Linking",
        label: "Word Stress & Connected Linking",
        exampleWord: `${first} ${second}`,
        tipAr:
          accent === "UK"
            ? `اربط "${first} ${second}" في نَفَس واحد من غير وقفة، وركز على نبرة الكلمة الأساسية في الجملة.`
            : `الزق آخر حرف ساكن في "${first}" ببداية "${second}" (${first}‿${second}) عشان كلامك يجري بنعومة زي النيتيف.`,
      });
      break;
    }
  }

  return detected.slice(0, 3);
}

/**
 * Generates an inline Egyptian Arabic micro-tip for a single conversational speaking turn.
 */
export function buildTurnMicroTipAr(
  userText: string,
  accent: AccentPreference = "US",
): string {
  const upgrades = extractRuleBasedSpeakingUpgrades(userText);
  if (upgrades.length > 0) {
    const top = upgrades[0];
    return `تكة سريعة: الأصح تقول "${top.correctedSentence}" — ${top.explanationAr}`;
  }

  const weakSounds = detectWeakSoundsFromText(userText, accent);
  if (weakSounds.length > 0) {
    return weakSounds[0].tipAr;
  }

  const wordCount = userText.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount < 6) {
    return "جملة واضحة وجميلة! جرّب تطوّل ردك بجملة زيادة أو مثال عملي عشان تعوّد نفسك على التفكير المتواصل بالإنجليزي.";
  }

  return "ممتاز! تركيب الجملة طبيعي وواضح جداً — ركّز على ربط الكلمات ببعضها في نفس النَفَس وأنت بتكمل.";
}

function estimateCefrAndBand(
  userText: string,
  correctionsCount: number,
): { cefrEstimate: CefrLevel; estimatedBand: number } {
  const words = userText.match(/[A-Za-z]+(?:'[A-Za-z]+)*/g) ?? [];
  const uniqueRatio =
    words.length > 0
      ? new Set(words.map((w) => w.toLowerCase())).size / words.length
      : 0.5;
  const avgWordLen =
    words.length > 0
      ? words.reduce((sum, w) => sum + w.length, 0) / words.length
      : 4;

  let band = 6.5;
  if (words.length >= 45 && uniqueRatio >= 0.6) band += 0.5;
  if (avgWordLen >= 5.1) band += 0.5;
  band -= Math.min(1.5, correctionsCount * 0.25);
  const clampedBand = Math.round(Math.min(8.5, Math.max(5.0, band)) * 2) / 2;

  let cefrEstimate: CefrLevel = "B2";
  if (clampedBand >= 8.0) cefrEstimate = "C1";
  else if (clampedBand >= 6.5) cefrEstimate = "B2";
  else if (clampedBand >= 5.5) cefrEstimate = "B1";
  else cefrEstimate = "A2";

  return { cefrEstimate, estimatedBand: clampedBand };
}

/**
 * Deterministic Egyptian Arabic session report fallback when GEMINI_API_KEY is absent or fails.
 */
export function buildFallbackSessionReport(params: {
  userOnlyText: string;
  personaId: SpeakingPersonaId;
  accent: AccentPreference;
}): SpeakingSessionReport {
  const corrections = extractRuleBasedSpeakingUpgrades(params.userOnlyText);
  const detectedWeakSounds = detectWeakSoundsFromText(
    params.userOnlyText,
    params.accent,
  );
  const { cefrEstimate, estimatedBand } = estimateCefrAndBand(
    params.userOnlyText,
    corrections.length,
  );

  const summaryAr =
    corrections.length > 0
      ? `عاش جداً إنك اتكلمت بثقة! لقطتلك ${corrections.length} تحسينات عملية هيخلّوا كلامك طبيعي أكتر بكتير زي أهل اللغة — تقدر تحفظ أي جملة منهم في الـ FSRS بكبسة واحدة.`
      : `أداء ممتاز وتدفق طبيعي جداً! جملك واضحة ومظبوطة، وركّزنا لك على أهم مخارج الحروف اللي تحافظ على نغمة ${params.accent === "UK" ? "بريطانية" : "أمريكية"} سلسة.`;

  return speakingSessionReportSchema.parse({
    summaryAr,
    estimatedBand,
    cefrEstimate,
    corrections,
    detectedWeakSounds,
  });
}

export function extractUserSpeechFromTranscript(transcript: string): string {
  const lines = transcript
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const userLines = lines
    .filter((line) => /^(user|you|learner)\s*:/i.test(line))
    .map((line) => line.replace(/^(user|you|learner)\s*:\s*/i, "").trim())
    .filter(Boolean);

  if (userLines.length > 0) {
    return userLines.join(" ");
  }

  const nonCoachLines = lines
    .filter((line) => !/^(coach|ai|assistant|examiner|interviewer)\s*:/i.test(line))
    .join(" ")
    .trim();

  return nonCoachLines || transcript.trim();
}

export function normalizeCorrectionsForDisplay(
  items: SpeakingCorrectionDto[],
): SpeakingCorrectionDto[] {
  return [...items].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}
