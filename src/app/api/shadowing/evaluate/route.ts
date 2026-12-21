import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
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
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import type { ShadowingEvaluationResult } from "@/lib/media/types";

export const runtime = "nodejs";

const shadowingEvaluateRequestSchema = z.object({
  targetText: z
    .string()
    .trim()
    .min(1, "Please provide a target sentence to evaluate.")
    .max(2000, "Target text must be under 2,000 characters."),
  accent: z
    .string()
    .optional()
    .transform((value) => (value ? value.trim().toUpperCase() : "US"))
    .pipe(z.enum(["US", "UK"])),
  audioBase64: z.string().max(15_000_000).optional(),
  mimeType: z.string().trim().max(120).optional(),
  spokenTranscript: z.string().trim().max(2000).optional(),
});

const geminiEvaluationResponseSchema = z.object({
  score: z.number().min(0).max(100),
  stressFeedbackAr: z.string().trim().min(1),
  connectedSpeechFeedbackAr: z.string().trim().min(1),
  intonationFeedbackAr: z.string().trim().min(1),
  mispronouncedWords: z
    .array(
      z.object({
        word: z.string().trim().min(1),
        targetIpa: z.string().trim().min(1),
        tipAr: z.string().trim().min(1),
      }),
    )
    .default([]),
  detectedWeakSound: z
    .object({
      phonemeOrPattern: z.string().trim().min(1),
      exampleWord: z.string().trim().min(1),
      tipAr: z.string().trim().min(1),
    })
    .optional()
    .nullable(),
});

interface DemoWeaknessRecord {
  id: string;
  userId: string;
  phonemeOrPattern: string;
  exampleWord: string;
  tipAr: string;
  errorCount: number;
  lastPracticedAt: string;
  createdAt: string;
  updatedAt: string;
}

type ExtendedDemoStore = ReturnType<typeof getDemoStore> & {
  pronunciationWeaknesses?: DemoWeaknessRecord[];
};

const FUNCTION_WORDS = new Set([
  "i",
  "you",
  "he",
  "she",
  "it",
  "we",
  "they",
  "me",
  "him",
  "her",
  "us",
  "them",
  "my",
  "your",
  "his",
  "its",
  "our",
  "their",
  "am",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "can",
  "could",
  "will",
  "would",
  "shall",
  "should",
  "may",
  "might",
  "must",
  "the",
  "a",
  "an",
  "to",
  "of",
  "for",
  "in",
  "on",
  "at",
  "by",
  "with",
  "from",
  "into",
  "onto",
  "as",
  "and",
  "or",
  "but",
  "so",
  "if",
  "that",
  "this",
  "these",
  "those",
  "than",
  "then",
  "not",
  "just",
  "very",
  "really",
  "there",
  "here",
]);

const KNOWN_WORD_IPA: Record<string, { US: string; UK?: string }> = {
  about: { US: "/əˈbaʊt/" },
  actually: { US: "/ˈæktʃuəli/" },
  and: { US: "/ənd/" },
  are: { US: "/ər/", UK: "/ə/" },
  around: { US: "/əˈraʊnd/" },
  at: { US: "/ət/" },
  because: { US: "/bɪˈkɔːz/", UK: "/bɪˈkɒz/" },
  been: { US: "/bɪn/" },
  before: { US: "/bɪˈfɔːr/", UK: "/bɪˈfɔː/" },
  better: { US: "/ˈbetər/", UK: "/ˈbetə/" },
  both: { US: "/boʊθ/", UK: "/bəʊθ/" },
  bottleneck: { US: "/ˈbɑːtəlnek/", UK: "/ˈbɒtəlnek/" },
  can: { US: "/kən/" },
  chase: { US: "/tʃeɪs/" },
  checked: { US: "/tʃekt/" },
  city: { US: "/ˈsɪti/" },
  comfortable: { US: "/ˈkʌmftərbəl/", UK: "/ˈkʌmftəbəl/" },
  communication: { US: "/kəˌmjuːnɪˈkeɪʃən/" },
  computer: { US: "/kəmˈpjuːtər/", UK: "/kəmˈpjuːtə/" },
  confirm: { US: "/kənˈfɜːrm/", UK: "/kənˈfɜːm/" },
  connected: { US: "/kəˈnektɪd/" },
  corners: { US: "/ˈkɔːrnərz/", UK: "/ˈkɔːnəz/" },
  could: { US: "/kəd/" },
  "could've": { US: "/ˈkʊdəv/" },
  created: { US: "/kriˈeɪtɪd/" },
  data: { US: "/ˈdeɪtə/" },
  decided: { US: "/dɪˈsaɪdɪd/" },
  definitely: { US: "/ˈdefɪnətli/" },
  deploy: { US: "/dɪˈplɔɪ/" },
  developer: { US: "/dɪˈveləpər/", UK: "/dɪˈveləpə/" },
  everything: { US: "/ˈevriθɪŋ/" },
  expected: { US: "/ɪkˈspektɪd/" },
  explain: { US: "/ɪkˈspleɪn/" },
  figure: { US: "/ˈfɪɡjər/", UK: "/ˈfɪɡə/" },
  figured: { US: "/ˈfɪɡjərd/", UK: "/ˈfɪɡəd/" },
  finished: { US: "/ˈfɪnɪʃt/" },
  focused: { US: "/ˈfoʊkəst/", UK: "/ˈfəʊkəst/" },
  for: { US: "/fər/", UK: "/fə/" },
  from: { US: "/frəm/" },
  getting: { US: "/ˈɡetɪŋ/" },
  gonna: { US: "/ˈɡʌnə/" },
  gotta: { US: "/ˈɡɑːtə/", UK: "/ˈɡɒtə/" },
  happened: { US: "/ˈhæpənd/" },
  have: { US: "/həv/" },
  health: { US: "/helθ/" },
  important: { US: "/ɪmˈpɔːrtənt/", UK: "/ɪmˈpɔːtənt/" },
  later: { US: "/ˈleɪtər/", UK: "/ˈleɪtə/" },
  little: { US: "/ˈlɪtəl/" },
  matter: { US: "/ˈmætər/", UK: "/ˈmætə/" },
  meeting: { US: "/ˈmiːtɪŋ/" },
  missed: { US: "/mɪst/" },
  month: { US: "/mʌnθ/" },
  natural: { US: "/ˈnætʃrəl/" },
  needed: { US: "/ˈniːdɪd/" },
  nothing: { US: "/ˈnʌθɪŋ/" },
  notice: { US: "/ˈnoʊtɪs/", UK: "/ˈnəʊtɪs/" },
  noticed: { US: "/ˈnoʊtɪst/", UK: "/ˈnəʊtɪst/" },
  of: { US: "/əv/" },
  other: { US: "/ˈʌðər/", UK: "/ˈʌðə/" },
  pattern: { US: "/ˈpætərn/", UK: "/ˈpætən/" },
  people: { US: "/ˈpiːpəl/" },
  pipeline: { US: "/ˈpaɪplaɪn/" },
  plan: { US: "/plæn/" },
  planned: { US: "/plænd/" },
  played: { US: "/pleɪd/" },
  point: { US: "/pɔɪnt/" },
  possible: { US: "/ˈpɑːsəbəl/", UK: "/ˈpɒsəbəl/" },
  practice: { US: "/ˈpræktɪs/" },
  prepare: { US: "/prɪˈper/", UK: "/prɪˈpeə/" },
  pretty: { US: "/ˈprɪti/" },
  probably: { US: "/ˈprɑːbəbli/", UK: "/ˈprɒbəbli/" },
  problem: { US: "/ˈprɑːbləm/", UK: "/ˈprɒbləm/" },
  process: { US: "/ˈprɑːses/", UK: "/ˈprəʊses/" },
  product: { US: "/ˈprɑːdʌkt/", UK: "/ˈprɒdʌkt/" },
  project: { US: "/ˈprɑːdʒekt/", UK: "/ˈprɒdʒekt/" },
  pushed: { US: "/pʊʃt/" },
  rather: { US: "/ˈræðər/", UK: "/ˈrɑːðə/" },
  reason: { US: "/ˈriːzən/" },
  review: { US: "/rɪˈvjuː/" },
  "should've": { US: "/ˈʃʊdəv/" },
  something: { US: "/ˈsʌmθɪŋ/" },
  sprint: { US: "/sprɪnt/" },
  started: { US: "/ˈstɑːrtɪd/", UK: "/ˈstɑːtɪd/" },
  stopped: { US: "/stɑːpt/", UK: "/stɒpt/" },
  support: { US: "/səˈpɔːrt/", UK: "/səˈpɔːt/" },
  swamped: { US: "/swɑːmpt/", UK: "/swɒmpt/" },
  system: { US: "/ˈsɪstəm/" },
  talked: { US: "/tɔːkt/" },
  thank: { US: "/θæŋk/" },
  that: { US: "/ðæt/" },
  the: { US: "/ðə/" },
  their: { US: "/ðer/", UK: "/ðeə/" },
  them: { US: "/ðem/" },
  there: { US: "/ðer/", UK: "/ðeə/" },
  they: { US: "/ðeɪ/" },
  think: { US: "/θɪŋk/" },
  this: { US: "/ðɪs/" },
  though: { US: "/ðoʊ/", UK: "/ðəʊ/" },
  thought: { US: "/θɔːt/" },
  thousand: { US: "/ˈθaʊzənd/" },
  three: { US: "/θriː/" },
  through: { US: "/θruː/" },
  thursday: { US: "/ˈθɜːrzdeɪ/", UK: "/ˈθɜːzdeɪ/" },
  to: { US: "/tə/" },
  today: { US: "/təˈdeɪ/" },
  together: { US: "/təˈɡeðər/", UK: "/təˈɡeðə/" },
  tomorrow: { US: "/təˈmɑːroʊ/", UK: "/təˈmɒrəʊ/" },
  understand: { US: "/ˌʌndərˈstænd/", UK: "/ˌʌndəˈstænd/" },
  updated: { US: "/ʌpˈdeɪtɪd/" },
  waited: { US: "/ˈweɪtɪd/" },
  waiting: { US: "/ˈweɪtɪŋ/" },
  walked: { US: "/wɔːkt/" },
  wanna: { US: "/ˈwɑːnə/", UK: "/ˈwɒnə/" },
  wanted: { US: "/ˈwɑːntɪd/", UK: "/ˈwɒntɪd/" },
  was: { US: "/wəz/" },
  water: { US: "/ˈwɔːtər/", UK: "/ˈwɔːtə/" },
  were: { US: "/wər/", UK: "/wə/" },
  whether: { US: "/ˈweðər/", UK: "/ˈweðə/" },
  with: { US: "/wɪð/" },
  worked: { US: "/wɜːrkt/", UK: "/wɜːkt/" },
  "would've": { US: "/ˈwʊdəv/" },
  writing: { US: "/ˈraɪtɪŋ/" },
};

interface ConnectedSpeechRule {
  regex: RegExp;
  label: string;
  explanationAr: string;
}

const CONNECTED_SPEECH_RULES: ConnectedSpeechRule[] = [
  {
    regex: /\b(gonna|going to)\b/i,
    label: "gonna (/ˈɡʌnə/)",
    explanationAr:
      "كلمة going to في الكلام السريع بتتدمج وتطلع gonna (/ˈɡʌnə/) من غير ما توقف بين الكلمتين.",
  },
  {
    regex: /\b(wanna|want to)\b/i,
    label: "wanna (/ˈwɑːnə/)",
    explanationAr:
      "تعبير want to بيتخفف لـ wanna مع خطف حرف الـ t عشان الإيقاع يبقى سلس زي النيتيف.",
  },
  {
    regex: /\b(gotta|got to)\b/i,
    label: "gotta (/ˈɡɑːtə/)",
    explanationAr:
      "got to بتتلزق في بعضها وتتنطق gotta سريعة مع تخفيف الـ t.",
  },
  {
    regex: /\b(would've|would have|should've|should have|could've|could have)\b/i,
    label: "would've / should've / could've",
    explanationAr:
      "كلمة have هنا مش بتتنطق كاملة — بتضعف لصوت /əv/ وتلزق في الفعل اللي قبلها زي woulda / would've.",
  },
  {
    regex: /\b(kind of|sort of|a lot of|out of|cup of)\b/i,
    label: "weak 'of' (/əv/ -> /ə/)",
    explanationAr:
      "حرف الجر of بيتخطف لصوت /ə/ خفيف جداً (زي kinda / sorta / alotta) وبيربط الكلمتين في نفس النَفَس.",
  },
  {
    regex: /\b(did you|would you|could you|don't you)\b/i,
    label: "palatalization (didja / wouldja)",
    explanationAr:
      "لما d أو t يجي بعدهم you، الصوتين بيتدمجوا طبيعي لـ /dʒ/ (زي didja) أو /tʃ/ (زي dontcha).",
  },
  {
    regex: /\b(let me|give me)\b/i,
    label: "lemme / gimme",
    explanationAr:
      "في الكلام اليومي let me و give me بيتقالوا متصلين زي lemme و gimme من غير فصلة.",
  },
  {
    regex: /\b(have to|has to)\b/i,
    label: "hafta / hasta",
    explanationAr:
      "في have to الـ v بتتحول لـ f خفيفة وتلزق في to فتتسمع /ˈhæftə/.",
  },
];

const VOICED_TH_WORDS = new Set([
  "the",
  "this",
  "that",
  "these",
  "those",
  "they",
  "them",
  "their",
  "theirs",
  "there",
  "then",
  "than",
  "though",
  "although",
  "with",
  "within",
  "without",
  "other",
  "another",
  "brother",
  "mother",
  "father",
  "weather",
  "whether",
  "either",
  "neither",
  "together",
  "smooth",
  "breathe",
]);

const NON_TH_FRICATIVE_WORDS = new Set(["thomas", "thailand", "thyme", "lighthouse"]);

const NON_PAST_ED_WORDS = new Set([
  "bed",
  "red",
  "fed",
  "led",
  "bled",
  "fled",
  "shed",
  "wed",
  "need",
  "feed",
  "seed",
  "speed",
  "indeed",
  "proceed",
  "succeed",
  "exceed",
  "hundred",
  "naked",
  "wicked",
  "sacred",
]);

const INTERVOCALIC_FLAP_WORDS = new Set([
  "water",
  "better",
  "matter",
  "little",
  "later",
  "getting",
  "sitting",
  "meeting",
  "waiting",
  "writing",
  "city",
  "pretty",
  "bottle",
  "started",
  "wanted",
  "notice",
  "computer",
  "data",
  "party",
  "button",
  "total",
  "native",
  "pattern",
  "actually",
  "created",
  "updated",
  "needed",
  "decided",
]);

const SCHWA_REDUCTION_WORDS = new Set([
  "about",
  "around",
  "away",
  "again",
  "because",
  "before",
  "today",
  "tomorrow",
  "together",
  "another",
  "important",
  "problem",
  "system",
  "support",
  "control",
  "confirm",
  "consider",
  "understand",
  "common",
  "reason",
  "person",
  "station",
  "communication",
  "definitely",
  "actually",
  "probably",
  "sentence",
  "moment",
  "second",
  "minute",
  "lesson",
  "focus",
  "practice",
  "natural",
]);

interface WordAnalysisMatch {
  word: string;
  targetIpa: string;
  tipAr: string;
  weakSound: {
    phonemeOrPattern: string;
    exampleWord: string;
    tipAr: string;
  };
  priority: number;
}

function normalizeAudioPayload(
  rawBase64?: string,
  rawMimeType?: string,
): { base64: string; mimeType: string } | null {
  const trimmed = rawBase64?.trim();
  if (!trimmed) return null;

  let base64 = trimmed;
  let inferredMime = rawMimeType?.trim() || "audio/webm";

  const dataUrlMatch = /^data:([^;,]+)(?:;[^,]*)?,(.*)$/i.exec(trimmed);
  if (dataUrlMatch) {
    inferredMime = rawMimeType?.trim() || dataUrlMatch[1] || "audio/webm";
    base64 = dataUrlMatch[2]?.trim() ?? "";
  }

  if (!base64) return null;

  const cleanMime =
    inferredMime.split(";")[0]?.trim().toLowerCase() || "audio/webm";
  return { base64, mimeType: cleanMime };
}

function tokenizeWords(text: string): string[] {
  return text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) ?? [];
}

function lookupWordIpa(
  word: string,
  accent: "US" | "UK",
  hintSuffix?: string,
): string {
  const lower = word.toLowerCase();
  const known = KNOWN_WORD_IPA[lower];
  if (known) {
    return (accent === "UK" && known.UK) || known.US;
  }
  if (hintSuffix) {
    return `/${lower} (${hintSuffix})/`;
  }
  return `/${lower}/`;
}

function classifyEdEnding(word: string): "ɪd" | "t" | "d" {
  const stem = word.slice(0, -2).toLowerCase();
  if (stem.endsWith("t") || stem.endsWith("d") || stem.endsWith("te") || stem.endsWith("de")) {
    return "ɪd";
  }
  if (/(p|k|f|s|x|ch|sh|ce|ss|pe|ke|fe)$/.test(stem)) {
    return "t";
  }
  return "d";
}

function findConsonantVowelLinks(words: string[]): string[] {
  const links: string[] = [];
  for (let idx = 0; idx < words.length - 1; idx += 1) {
    const first = words[idx];
    const second = words[idx + 1];
    if (!first || !second) continue;
    const endsConsonant = /[bcdfgjklmnpqrstvwxz]$/i.test(first);
    const startsVowel = /^[aeiou]/i.test(second);
    if (endsConsonant && startsVowel) {
      links.push(`${first}‿${second}`);
    }
  }
  return links;
}

function analyzePhonemeMatches(
  words: string[],
  accent: "US" | "UK",
): WordAnalysisMatch[] {
  const matches: WordAnalysisMatch[] = [];
  const seenWords = new Set<string>();

  const pushMatch = (entry: WordAnalysisMatch) => {
    const key = entry.word.toLowerCase();
    if (seenWords.has(key)) return;
    seenWords.add(key);
    matches.push(entry);
  };

  for (const rawWord of words) {
    const lower = rawWord.toLowerCase();

    // 1. /θ/ and /ð/ (th)
    if (lower.includes("th") && !NON_TH_FRICATIVE_WORDS.has(lower)) {
      const isVoiced = VOICED_TH_WORDS.has(lower);
      pushMatch({
        word: rawWord,
        targetIpa: lookupWordIpa(rawWord, accent, isVoiced ? "ð" : "θ"),
        tipAr: isVoiced
          ? `في "${rawWord}" طلّع طرف لسانك خفيف بين سنانك وهزّ الأحبال الصوتية (/ð/) بدل ما تقلبها Z أو D.`
          : `في "${rawWord}" لمّس طرف لسانك سنانك الفوقانية وطلّع هوا بس (/θ/) من غير ما تقلبها S أو T.`,
        weakSound: {
          phonemeOrPattern: isVoiced
            ? "/ð/ vs /z/ (voiced th)"
            : "/θ/ vs /s/ (voiceless th)",
          exampleWord: rawWord,
          tipAr: isVoiced
            ? `في كلمات زي "${rawWord}"، حط طرف لسانك بين سنانك عشان صوت /ð/ يطلع واضح مش Z أو D.`
            : `في كلمات زي "${rawWord}"، نفّس هوا خفيف بين اللسان والسنان عشان صوت /θ/ ما يقلبش S.`,
        },
        priority: isVoiced ? 4 : 5,
      });
    }

    // 2. /p/ vs /b/ aspiration (skip ph /f/)
    if (
      lower.includes("p") &&
      !lower.includes("ph") &&
      !lower.startsWith("ps") &&
      !lower.startsWith("pn")
    ) {
      const isInitialOrCluster = lower.startsWith("p") || /p[lr]/.test(lower);
      pushMatch({
        word: rawWord,
        targetIpa: lookupWordIpa(rawWord, accent, "pʰ"),
        tipAr: `اضغط شفايفك وطلّع دفعة هوا واضحة مع حرف الـ P في "${rawWord}" (/pʰ/) عشان ما تتسمعش B.`,
        weakSound: {
          phonemeOrPattern: "/p/ vs /b/ aspiration",
          exampleWord: rawWord,
          tipAr: `طلّع هوا خفيف مع حرف P في كلمات زي "${rawWord}" — جرب تحط إيدك قدام بوقك وتحس بالهوا.`,
        },
        priority: isInitialOrCluster ? 5 : 3,
      });
    }

    // 3. Intervocalic flap /ɾ/ (US) vs crisp /t/ (UK)
    if (INTERVOCALIC_FLAP_WORDS.has(lower)) {
      const isUs = accent === "US";
      pushMatch({
        word: rawWord,
        targetIpa: lookupWordIpa(rawWord, accent, isUs ? "ɾ" : "t"),
        tipAr: isUs
          ? `في اللكنة الأمريكي، الـ T في نص "${rawWord}" بتتخفف لصوت flap /ɾ/ سريع (زي لمسة خفيفة بين الدال والراء).`
          : `في اللكنة البريطاني، خلّي حرف الـ T في "${rawWord}" واضح ومشدود (/t/) من غير ما تفرشه زي الدال.`,
        weakSound: {
          phonemeOrPattern: isUs
            ? "American flap /ɾ/"
            : "Crisp British /t/",
          exampleWord: rawWord,
          tipAr: isUs
            ? `خفّف الـ T بين الحروف المتحركة في "${rawWord}" لصوت /ɾ/ سريع عشان الجملة تجري بنعومة.`
            : `انطق الـ T واضحة ونضيفة في "${rawWord}" على الطريقة البريطانية من غير ما تخطفها.`,
        },
        priority: 4,
      });
    }

    // 4. -ed past endings (/t/ vs /d/ vs /ɪd/)
    if (
      lower.length >= 4 &&
      lower.endsWith("ed") &&
      !NON_PAST_ED_WORDS.has(lower)
    ) {
      const edSound = classifyEdEnding(lower);
      const edAdvice =
        edSound === "ɪd"
          ? `في "${rawWord}" الـ -ed بتتنطق مقطع زيادة خفيف /ɪd/ عشان قبلها T أو D.`
          : edSound === "t"
            ? `خد بالك: الـ -ed في "${rawWord}" بتتنطق /t/ واحدة في الآخر — ما تزودش مقطع وراها.`
            : `الـ -ed في "${rawWord}" بتتنطق /d/ ناعمة من غير ما تفصلها كمقطع جديد.`;
      pushMatch({
        word: rawWord,
        targetIpa: lookupWordIpa(rawWord, accent, `-${edSound}`),
        tipAr: edAdvice,
        weakSound: {
          phonemeOrPattern: `-ed ending (/${edSound}/)`,
          exampleWord: rawWord,
          tipAr: edAdvice,
        },
        priority: 4,
      });
    }

    // 5. Schwa /ə/ in unstressed syllables
    if (SCHWA_REDUCTION_WORDS.has(lower)) {
      pushMatch({
        word: rawWord,
        targetIpa: lookupWordIpa(rawWord, accent, "ə"),
        tipAr: `في "${rawWord}" استرخى في المقطع غير المشدد وانطقه شوا /ə/ خفيفة بدل ما تشد كل الحروف المتحركة.`,
        weakSound: {
          phonemeOrPattern: "Schwa /ə/ reduction",
          exampleWord: rawWord,
          tipAr: `خلّي المقاطع غير المشددة في كلمات زي "${rawWord}" خفيفة وسريعة بصوت شوا /ə/ عشان نغمة كلامك تبقى طبيعية.`,
        },
        priority: 3,
      });
    }
  }

  return matches.sort((a, b) => b.priority - a.priority);
}

function computeTranscriptOverlapScore(
  targetWords: string[],
  spokenTranscript?: string,
): { score: number; missedWords: string[] } | null {
  if (!spokenTranscript?.trim() || targetWords.length === 0) {
    return null;
  }
  const spokenSet = new Set(
    tokenizeWords(spokenTranscript).map((w) => w.toLowerCase()),
  );
  const missedWords: string[] = [];
  let hits = 0;

  for (const word of targetWords) {
    if (spokenSet.has(word.toLowerCase())) {
      hits += 1;
    } else {
      missedWords.push(word);
    }
  }

  const ratio = hits / targetWords.length;
  const score = Math.round(Math.min(98, Math.max(42, 42 + ratio * 56)));
  return { score, missedWords };
}

function evaluateDeterministically(params: {
  targetText: string;
  accent: "US" | "UK";
  audioBytesEstimate: number;
  spokenTranscript?: string;
}): ShadowingEvaluationResult {
  const { targetText, accent, audioBytesEstimate, spokenTranscript } = params;
  const words = tokenizeWords(targetText);
  const contentWords = Array.from(
    new Set(
      words.filter(
        (word) => !FUNCTION_WORDS.has(word.toLowerCase()) && word.length >= 3,
      ),
    ),
  );
  const focusContent = (contentWords.length > 0 ? contentWords : words).slice(0, 3);
  const focusListText = focusContent.map((w) => `"${w}"`).join(" و ");

  // 1. Stress feedback (sentence-aware)
  const lightFunctionWords = Array.from(
    new Set(words.filter((w) => FUNCTION_WORDS.has(w.toLowerCase()))),
  ).slice(0, 3);
  const lightPart =
    lightFunctionWords.length > 0
      ? ` بينما الكلمات الوظيفية زي (${lightFunctionWords.join(" / ")}) تتخطف بسرعة وبصوت أهدى.`
      : " وحافظ على تباين واضح بين المقطع المشدد والمقطع الخفيف.";

  const stressFeedbackAr =
    focusContent.length > 0
      ? `الإيقاع الصح في الجملة دي بيقف على الكلمات الأساسية: ${focusListText} — ارفع نبرتك ومدّ الحركة المشددة فيها سنة بسيطة،${lightPart}`
      : `ركّز على نبرة الكلمة الأساسية في الجملة وخطف الكلمات الرابطة عشان تطلع موزونة.`;

  // 2. Connected speech feedback
  const matchedReductions = CONNECTED_SPEECH_RULES.filter((rule) =>
    rule.regex.test(targetText),
  );
  const cvLinks = findConsonantVowelLinks(words);

  let connectedSpeechFeedbackAr: string;
  if (matchedReductions.length > 0) {
    const firstRule = matchedReductions[0];
    const linkExtra =
      cvLinks.length > 0
        ? ` وكمان اربط "${cvLinks[0].replace("‿", " ")}" في نَفَس واحد من غير وقفة.`
        : "";
    connectedSpeechFeedbackAr = `خد بالك من الدمج هنا (${firstRule.label}): ${firstRule.explanationAr}${linkExtra}`;
  } else if (cvLinks.length > 0) {
    const sampleLinks = cvLinks
      .slice(0, 2)
      .map((pair) => `"${pair.replace("‿", " ")}"`)
      .join(" و ");
    connectedSpeechFeedbackAr = `أهم حتة في الربط هنا بين الحرف الساكن والمتحرك في ${sampleLinks} — لزّق نهاية الكلمة الأولى في بداية التانية كأنهم كلمة واحدة بدل ما تقطع الكلام.`;
  } else {
    connectedSpeechFeedbackAr =
      accent === "US"
        ? `اربط الكلمات في جملتك بنَفَس واحد متصل، وخفّف الكلمات الصغيرة زي the / to / for عشان الجملة ما تبانش متقطعة.`
        : `حافظ على سلاسة الانتقال بين الكلمات من غير سكتات، مع الحفاظ على وضوح مخارج الـ T البريطانية في آخر الكلام.`;
  }

  // 3. Intonation feedback (question vs statement + US/UK contour)
  const trimmedTarget = targetText.trim();
  const firstWordLower = words[0]?.toLowerCase() ?? "";
  const isWhQuestion = /^(what|where|when|why|who|whom|whose|which|how)$/.test(
    firstWordLower,
  );
  const isQuestion = trimmedTarget.endsWith("?");
  const hasPauseMarker = /[,;—–-]/.test(trimmedTarget);

  let intonationFeedbackAr: string;
  if (isQuestion && !isWhQuestion) {
    intonationFeedbackAr = `ده سؤال Yes/No، فالنغمة لازم تطلع لفوق في آخر كلمة عشان يبان سؤال حقيقي مش جملة خبرية.`;
  } else if (isQuestion && isWhQuestion) {
    intonationFeedbackAr = `ده سؤال بـ "${words[0]}" (Wh-question): ابدأ بنبرة واضحة على أداة الاستفهام وبعدين انزل بالصوت بهدوء في آخر الجملة.`;
  } else if (hasPauseMarker) {
    intonationFeedbackAr = `عند الفصلة أو الشرطة في النص ارفع نبرتك سنة صغيرة قبل الوقفة الخفيفة، وبعدين اختم الجزء التاني بنزول مريح على آخر كلمة مهمة.`;
  } else {
    intonationFeedbackAr =
      accent === "US"
        ? `انزل بالصوت تدريجياً في آخر الجملة بنغمة واثقة ومرتاحة، وسيب الـ R الأمريكي مسموع وواضح في مقاطعه.`
        : `ابدأ بنبرة متوسطة وارفع الصوت عند أهم كلمة في الجملة وبعدين انزل بنعومة في الآخر على الستايل البريطاني الهادي.`;
  }

  // 4. Phoneme analysis & mispronouncedWords
  const phonemeMatches = analyzePhonemeMatches(words, accent);
  const transcriptEval = computeTranscriptOverlapScore(words, spokenTranscript);

  const mispronouncedMap = new Map<
    string,
    { word: string; targetIpa: string; tipAr: string }
  >();

  if (transcriptEval && transcriptEval.missedWords.length > 0) {
    for (const missed of transcriptEval.missedWords.slice(0, 2)) {
      const matchedRule = phonemeMatches.find(
        (m) => m.word.toLowerCase() === missed.toLowerCase(),
      );
      mispronouncedMap.set(missed.toLowerCase(), {
        word: missed,
        targetIpa: matchedRule?.targetIpa ?? lookupWordIpa(missed, accent),
        tipAr:
          matchedRule?.tipAr ??
          `الكلمة "${missed}" اتخطفت أو ما كانتش واضحة — اسمعها بالبطيء وكرّرها مع التركيز على أول مقطع فيها.`,
      });
    }
  }

  for (const match of phonemeMatches) {
    if (mispronouncedMap.size >= 3) break;
    const key = match.word.toLowerCase();
    if (!mispronouncedMap.has(key)) {
      mispronouncedMap.set(key, {
        word: match.word,
        targetIpa: match.targetIpa,
        tipAr: match.tipAr,
      });
    }
  }

  // Guarantee at least one helpful word tip if sentence had none of the core patterns
  if (mispronouncedMap.size === 0 && focusContent[0]) {
    const anchor = focusContent[0];
    mispronouncedMap.set(anchor.toLowerCase(), {
      word: anchor,
      targetIpa: lookupWordIpa(anchor, accent),
      tipAr: `ركّز على وضوح الحركة المشددة في "${anchor}" ونطق آخر حرف فيها بهدوء من غير قفلة جامدة.`,
    });
  }

  const mispronouncedWords = Array.from(mispronouncedMap.values()).slice(0, 3);
  const primaryWeakness = phonemeMatches[0]?.weakSound;

  // Deterministic score computation
  let score = 84;
  if (transcriptEval) {
    score = transcriptEval.score;
  } else if (audioBytesEstimate > 0) {
    const hashSeed = createHash("sha256")
      .update(`${targetText}::${accent}::${audioBytesEstimate}`)
      .digest()[0];
    if (audioBytesEstimate < 1200) {
      score = 68 + (hashSeed % 8);
    } else {
      const complexityPenalty = Math.min(8, Math.floor(words.length / 4));
      score = Math.min(93, Math.max(74, 80 + (hashSeed % 14) - complexityPenalty));
    }
  } else {
    // Text-only sentence preview check
    const complexityFactor = Math.min(10, phonemeMatches.length * 2);
    score = Math.max(75, 88 - complexityFactor);
  }

  return {
    score,
    stressFeedbackAr,
    connectedSpeechFeedbackAr,
    intonationFeedbackAr,
    mispronouncedWords,
    ...(primaryWeakness ? { detectedWeakSound: primaryWeakness } : {}),
  };
}

function buildGeminiShadowingPrompt(params: {
  targetText: string;
  accent: "US" | "UK";
  spokenTranscript?: string;
}): string {
  return [
    `Evaluate the learner's English shadowing attempt against this exact target sentence:`,
    `Target sentence: "${params.targetText}"`,
    `Target accent: ${params.accent === "UK" ? "British English (UK)" : "American English (US)"}`,
    params.spokenTranscript
      ? `ASR transcript hint: "${params.spokenTranscript}"`
      : "",
    "",
    "Listen closely to the user's audio recording and compare it word-by-word and rhythm-by-rhythm with the target sentence.",
    "Write ALL Arabic feedback in natural conversational Egyptian Arabic (العامية المصرية) — clear, practical, warm, and NOT stiff Modern Standard Arabic.",
    "Return ONLY valid JSON with:",
    "- score (integer 0-100 reflecting accuracy, stress, linking, and clarity)",
    "- stressFeedbackAr (word & sentence stress feedback in Egyptian Arabic)",
    "- connectedSpeechFeedbackAr (linking, weak forms, reductions like gonna/wanna/flap-t in Egyptian Arabic)",
    "- intonationFeedbackAr (rhythm, pitch contour, and accent accuracy in Egyptian Arabic)",
    "- mispronouncedWords (array of up to 4 { word, targetIpa, tipAr } objects for words needing improvement)",
    "- detectedWeakSound (optional { phonemeOrPattern, exampleWord, tipAr } if a recurring sound weakness like /θ/ vs /s/, /p/ vs /b/, schwa /ə/, American flap /ɾ/, or -ed ending stands out)",
  ]
    .filter(Boolean)
    .join("\n");
}

async function evaluateWithGemini(params: {
  targetText: string;
  accent: "US" | "UK";
  audioBase64: string;
  mimeType: string;
  spokenTranscript?: string;
}): Promise<ShadowingEvaluationResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const audioHash = createHash("sha256")
    .update(params.audioBase64)
    .digest("hex");

  const cacheKey = buildAiCacheKey("shadowing_evaluate", params.targetText, {
    accent: params.accent,
    audioHash,
    mimeType: params.mimeType,
  });

  const cacheStore = createRuntimeAiCacheStore("shadowing_evaluate");
  const systemInstruction = buildEgyptianArabicSystemPrompt("speaking");
  const prompt = buildGeminiShadowingPrompt({
    targetText: params.targetText,
    accent: params.accent,
    spokenTranscript: params.spokenTranscript,
  });

  const result = await executeWithCacheAndFallback<ShadowingEvaluationResult>({
    cacheKey,
    cacheStore,
    task: "shadowing_evaluate",
    primaryModel: PRIMARY_GEMINI_MODEL,
    fallbackModel: FALLBACK_GEMINI_MODEL,
    runModel: async (model) => {
      const response = await generateForTask(ai, "shadowing_evaluate", {
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.audioBase64,
                },
              },
              { text: prompt },
            ],
          },
        ],
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: {
            type: "object",
            properties: {
              score: { type: "number", minimum: 0, maximum: 100 },
              stressFeedbackAr: { type: "string" },
              connectedSpeechFeedbackAr: { type: "string" },
              intonationFeedbackAr: { type: "string" },
              mispronouncedWords: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    word: { type: "string" },
                    targetIpa: { type: "string" },
                    tipAr: { type: "string" },
                  },
                  required: ["word", "targetIpa", "tipAr"],
                },
              },
              detectedWeakSound: {
                type: "object",
                properties: {
                  phonemeOrPattern: { type: "string" },
                  exampleWord: { type: "string" },
                  tipAr: { type: "string" },
                },
                required: ["phonemeOrPattern", "exampleWord", "tipAr"],
              },
            },
            required: [
              "score",
              "stressFeedbackAr",
              "connectedSpeechFeedbackAr",
              "intonationFeedbackAr",
              "mispronouncedWords",
            ],
          },
          temperature: 0.25,
        },
      });

      const rawText = response.text ?? "";
      const cleaned = rawText
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();

      const parsedJson = geminiEvaluationResponseSchema.parse(
        JSON.parse(cleaned),
      );

      return {
        score: Math.round(Math.min(100, Math.max(0, parsedJson.score))),
        stressFeedbackAr: parsedJson.stressFeedbackAr,
        connectedSpeechFeedbackAr: parsedJson.connectedSpeechFeedbackAr,
        intonationFeedbackAr: parsedJson.intonationFeedbackAr,
        mispronouncedWords: parsedJson.mispronouncedWords.slice(0, 5),
        ...(parsedJson.detectedWeakSound
          ? { detectedWeakSound: parsedJson.detectedWeakSound }
          : {}),
      };
    },
  });

  return result.data;
}

async function persistDetectedWeakness(
  userId: string,
  weakSound: NonNullable<ShadowingEvaluationResult["detectedWeakSound"]>,
): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();

  if (!isDatabaseConfigured()) {
    const store = getDemoStore() as ExtendedDemoStore;
    if (!Array.isArray(store.pronunciationWeaknesses)) {
      store.pronunciationWeaknesses = [];
    }

    const existing = store.pronunciationWeaknesses.find(
      (entry) =>
        entry.userId === userId &&
        entry.phonemeOrPattern.toLowerCase() ===
          weakSound.phonemeOrPattern.toLowerCase(),
    );

    if (existing) {
      existing.errorCount += 1;
      existing.exampleWord = weakSound.exampleWord;
      existing.tipAr = weakSound.tipAr;
      existing.lastPracticedAt = nowIso;
      existing.updatedAt = nowIso;
    } else {
      store.pronunciationWeaknesses.unshift({
        id: crypto.randomUUID(),
        userId,
        phonemeOrPattern: weakSound.phonemeOrPattern,
        exampleWord: weakSound.exampleWord,
        tipAr: weakSound.tipAr,
        errorCount: 1,
        lastPracticedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    return;
  }

  try {
    const db = getDb();
    const existingRows = await db
      .select()
      .from(schema.pronunciationWeaknesses)
      .where(eq(schema.pronunciationWeaknesses.userId, userId));

    const matched = existingRows.find(
      (row) =>
        row.phonemeOrPattern.toLowerCase() ===
        weakSound.phonemeOrPattern.toLowerCase(),
    );

    if (matched) {
      await db
        .update(schema.pronunciationWeaknesses)
        .set({
          errorCount: matched.errorCount + 1,
          exampleWord: weakSound.exampleWord,
          tipAr: weakSound.tipAr,
          lastPracticedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.pronunciationWeaknesses.id, matched.id));
    } else {
      await db.insert(schema.pronunciationWeaknesses).values({
        id: crypto.randomUUID(),
        userId,
        phonemeOrPattern: weakSound.phonemeOrPattern,
        exampleWord: weakSound.exampleWord,
        tipAr: weakSound.tipAr,
        errorCount: 1,
        lastPracticedAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch {
    // Keep pronunciation coaching usable even if weakness persistence fails transiently.
  }
}

/**
 * POST /api/shadowing/evaluate
 * Evaluates a shadowing audio recording (via Gemini Multimodal) or runs sentence-aware
 * deterministic Egyptian Arabic pronunciation coaching in Local Demo Mode.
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

  const parsed = shadowingEvaluateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid shadowing evaluation payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { targetText, accent, audioBase64, mimeType, spokenTranscript } =
    parsed.data;

  const normalizedAudio = normalizeAudioPayload(audioBase64, mimeType);
  let evaluation: ShadowingEvaluationResult;

  if (isGeminiConfigured() && normalizedAudio) {
    try {
      evaluation = await evaluateWithGemini({
        targetText,
        accent,
        audioBase64: normalizedAudio.base64,
        mimeType: normalizedAudio.mimeType,
        spokenTranscript,
      });
    } catch {
      evaluation = evaluateDeterministically({
        targetText,
        accent,
        audioBytesEstimate: Math.floor((normalizedAudio.base64.length * 3) / 4),
        spokenTranscript,
      });
    }
  } else {
    evaluation = evaluateDeterministically({
      targetText,
      accent,
      audioBytesEstimate: normalizedAudio
        ? Math.floor((normalizedAudio.base64.length * 3) / 4)
        : 0,
      spokenTranscript,
    });
  }

  if (evaluation.detectedWeakSound) {
    await persistDetectedWeakness(user.id, evaluation.detectedWeakSound);
  }

  return NextResponse.json(evaluation, { status: 200 });
}
