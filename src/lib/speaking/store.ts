import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  buildAiCacheKey,
  createRuntimeAiCacheStore,
  executeWithCacheAndFallback,
} from "@/lib/ai/cache";
import {
  FALLBACK_GEMINI_MODEL,
  getGeminiClient,
  PRIMARY_GEMINI_MODEL,
} from "@/lib/ai/client";
import { generateForTask } from "@/lib/ai/generate";
import { buildEgyptianArabicSystemPrompt } from "@/lib/ai/prompts";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import {
  aggregateWeakSoundHit,
  extractRuleBasedSpeakingUpgrades,
  journalSubmitSchema,
  recordWeakSoundPractice,
  type DetectedWeakSound,
  type RuleBasedSpeakingUpgrade,
  type WeakSoundHitInput,
} from "@/lib/speaking/analysis";
import type {
  JournalEntryDto,
  SpeakingCorrectionDto,
  SpeakingPersona,
  SpeakingPersonaId,
  WeakSoundRecordDto,
} from "@/lib/speaking/types";
import type { AccentPreference, CefrLevel } from "@/lib/types/domain";

export interface SpeakingSessionDto {
  id: string;
  topic: string;
  mode: "live" | "push_to_talk" | "ielts_mock" | "text";
  accent: AccentPreference;
  personaId: SpeakingPersonaId;
  transcript: string;
  durationSec: number;
  estimatedBand: number;
  cefrEstimate: CefrLevel;
  feedbackAr: string;
  createdAt: string;
}

interface UserSpeakingBucket {
  sessions: SpeakingSessionDto[];
  corrections: SpeakingCorrectionDto[];
  weakSounds: WeakSoundRecordDto[];
  journalEntries: JournalEntryDto[];
}

interface SpeakingDemoStoreState {
  users: Record<string, UserSpeakingBucket>;
}

const globalForSpeakingStore = globalThis as typeof globalThis & {
  __fluencyStudioSpeakingStore?: SpeakingDemoStoreState;
};

const SPEAKING_PERSONAS: SpeakingPersona[] = [
  {
    id: "casual_friend",
    name: "Casual Native Friend",
    subtitleAr: "صاحبك النيتيف — كلام يومي، تعبيرات طبيعية، وidioms خفيفة",
    defaultAccent: "US",
    cefrFocus: "B2–C1 Natural Flow",
    systemPromptHint:
      "You are a warm, witty native friend grabbing coffee with the learner. Use natural everyday idioms, contractions, and keep replies concise (2-4 sentences) with a natural follow-up question so the learner speaks most of the time.",
    starterPromptEn:
      "Hey! Good to catch up — how has your week been going so far? Anything fun or chaotic happening lately?",
  },
  {
    id: "swe_interviewer",
    name: "Senior Software Engineer Interviewer",
    subtitleAr: "انترفيو سينيور — System Design، PR reviews، و Tradeoffs",
    defaultAccent: "US",
    cefrFocus: "B2–C1 Tech & Leadership",
    systemPromptHint:
      "You are a Staff Software Engineer interviewing a senior candidate. Ask realistic technical and behavioral follow-up questions about tradeoffs, latency bottlenecks, caching, mentoring, and stakeholder alignment. Keep responses focused and conversational.",
    starterPromptEn:
      "Thanks for joining today! To kick things off, tell me about a tricky bottleneck or architecture tradeoff you navigated recently.",
  },
  {
    id: "everyday_life",
    name: "Everyday Life",
    subtitleAr: "مواقف الحياة اليومية — سفر، مطاعم، ومناقشات سريعة",
    defaultAccent: "UK",
    cefrFocus: "B1–B2 Practical Situations",
    systemPromptHint:
      "You are a friendly native speaker in everyday real-world scenarios such as a coffee shop, apartment viewing, airport desk, or neighborhood chat. Speak clearly in natural everyday English and invite a practical reply.",
    starterPromptEn:
      "Hi there! Imagine we just met at a busy coworking cafe in London — what brings you to this neighborhood today?",
  },
  {
    id: "ielts_examiner",
    name: "IELTS Speaking Examiner",
    subtitleAr: "ممتحن IELTS — أسئلة Part 1 و 2 و 3 وتجهيز لباند 8+",
    defaultAccent: "UK",
    cefrFocus: "Band 7.5–8.5+ Exam",
    systemPromptHint:
      "You are a calm, polite certified IELTS Speaking Examiner. Run authentic Part 1, Part 2 cue-card, and Part 3 discussion prompts one turn at a time. Prompt the learner to elaborate with reasons and examples without lecturing mid-exam.",
    starterPromptEn:
      "Good morning. Let's start with Part 1 of the speaking test. Can you tell me about the area where you live and what you like most about it?",
  },
];

export function getPersonaById(id?: string | null): SpeakingPersona {
  return (
    SPEAKING_PERSONAS.find((persona) => persona.id === id) ??
    SPEAKING_PERSONAS[0]
  );
}

interface WeakSoundMetadataCache {
  label: string;
  masteryScore: number;
  drillSentences: string[];
}

interface JournalMetaCache {
  keyTakeaways: JournalEntryDto["keyTakeaways"];
}

export const WEAK_SOUND_PRESETS: Array<{
  matchTokens: string[];
  label: string;
  defaultMastery: number;
  drillSentences: string[];
}> = [
  {
    matchTokens: ["θ", "/th", "voiceless th"],
    label: "Voiceless TH (/θ/) vs /s/",
    defaultMastery: 52,
    drillSentences: [
      "I think we should rethink all three options before Thursday.",
      "Thanks for walking through everything so thoroughly.",
      "Nothing beats a thoughtful walkthrough on a tough problem.",
    ],
  },
  {
    matchTokens: ["/p/", "p/ vs", "aspirated p"],
    label: "Aspirated P (/pʰ/) vs /b/",
    defaultMastery: 48,
    drillSentences: [
      "Please prepare the deployment plan and put the paper on the desk.",
      "Our pipeline processes public payloads properly.",
      "People prefer predictable performance over flashy patches.",
    ],
  },
  {
    matchTokens: ["schwa", "ə"],
    label: "Unstressed Schwa (/ə/)",
    defaultMastery: 61,
    drillSentences: [
      "Let's talk about another important developer problem tomorrow.",
      "The support system can confirm the common reason in a second.",
      "A professional communication plan makes everyone comfortable.",
    ],
  },
  {
    matchTokens: ["stress", "linking"],
    label: "Word Stress & Connected Linking",
    defaultMastery: 58,
    drillSentences: [
      "We need to figure it out before the rest of the team logs on.",
      "It's actually a comfortable setup once you get used to it.",
      "Let's pick it up right after we wrap up an early standup.",
    ],
  },
  {
    matchTokens: ["/v/", "v/ vs", "voiced v"],
    label: "Voiced Labiodental V (/v/) vs /f/",
    defaultMastery: 55,
    drillSentences: [
      "We verify every server invoice before we leave the office.",
      "Very few visitors noticed five subtle visual improvements.",
      "Review our valid environment variables on the live drive.",
    ],
  },
  {
    matchTokens: ["/æ/", "æ/ vs", "short a"],
    label: "Open-Mid Front Vowel (/æ/) vs /e/",
    defaultMastery: 57,
    drillSentences: [
      "Dan plans to send back a compact crash track sample.",
      "Ten talented managers sat and chatted about exact test metrics.",
      "Check whether the patched badge matches every active tab.",
    ],
  },
];

function findWeakSoundPreset(phonemeOrPattern: string) {
  const lower = phonemeOrPattern.toLowerCase();
  return WEAK_SOUND_PRESETS.find((preset) =>
    preset.matchTokens.some((token) => lower.includes(token)),
  );
}

function createSeededWeakSounds(): WeakSoundRecordDto[] {
  const now = Date.now();
  const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const twoDaysAgo = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString();

  return [
    {
      id: "seed-ws-th",
      phonemeOrPattern: "/θ/ vs /s/",
      label: "Voiceless TH (/θ/) vs /s/",
      exampleWord: "think / three",
      tipAr:
        "طلع طرف لسانك خفيف بين سنانك وانفخ هوا من غير صوت عشان كلمات زي think و Thursday ما تقلبش S.",
      errorCount: 4,
      masteryScore: 52,
      drillSentences: [...WEAK_SOUND_PRESETS[0].drillSentences],
      lastPracticedAt: twoDaysAgo,
    },
    {
      id: "seed-ws-p-b",
      phonemeOrPattern: "/p/ vs /b/",
      label: "Aspirated P (/pʰ/) vs /b/",
      exampleWord: "deploy / paper",
      tipAr:
        "اضغط شفايفك وطلّع دفعة هوا خفيفة قدام بقك مع حرف P في أول الكلمة أو المقاطع المشددة عشان ما يتسمعش B.",
      errorCount: 5,
      masteryScore: 48,
      drillSentences: [...WEAK_SOUND_PRESETS[1].drillSentences],
      lastPracticedAt: oneDayAgo,
    },
    {
      id: "seed-ws-schwa",
      phonemeOrPattern: "Schwa /ə/",
      label: "Unstressed Schwa (/ə/)",
      exampleWord: "about / developer",
      tipAr:
        "في الإنجليزي الطبيعي، المقاطع غير المشددة بتسترخي لصوت شوا /ə/ خفيف وسريع بدل ما ننطق كل حرف متحرك بقوة.",
      errorCount: 3,
      masteryScore: 61,
      drillSentences: [...WEAK_SOUND_PRESETS[2].drillSentences],
      lastPracticedAt: null,
    },
    {
      id: "seed-ws-stress-linking",
      phonemeOrPattern: "Word Stress & Linking",
      label: "Word Stress & Connected Linking",
      exampleWord: "figure it out / comfortable",
      tipAr:
        "اربط نهاية الكلمة الساكنة ببداية الكلمة المتحركة في نفس النَفَس (figure‿it‿out) وركز التشديد على مقطع واحد أساسي.",
      errorCount: 3,
      masteryScore: 58,
      drillSentences: [...WEAK_SOUND_PRESETS[3].drillSentences],
      lastPracticedAt: null,
    },
    {
      id: "seed-ws-v-f",
      phonemeOrPattern: "/v/ vs /f/",
      label: "Voiced Labiodental V (/v/) vs /f/",
      exampleWord: "verify / server / leave",
      tipAr:
        "خلّي سنانك اللي فوق تلمس شفتك اللي تحت وهزّ أحبالك الصوتية في /v/ (زي verify و five) عشان ما تطلعش /f/ ناشفة.",
      errorCount: 3,
      masteryScore: 55,
      drillSentences: [...WEAK_SOUND_PRESETS[4].drillSentences],
      lastPracticedAt: null,
    },
    {
      id: "seed-ws-ae-e",
      phonemeOrPattern: "/æ/ vs /e/",
      label: "Open-Mid Front Vowel (/æ/) vs /e/",
      exampleWord: "bad / bed, man / men",
      tipAr:
        "افتح بقك لتحت شوية مع صوت /æ/ (زي bad و track) واسحبه بالعرض خفيف مع /e/ (زي bed و test) عشان الكلمتين ما يتلخبطوش.",
      errorCount: 2,
      masteryScore: 57,
      drillSentences: [...WEAK_SOUND_PRESETS[5].drillSentences],
      lastPracticedAt: null,
    },
  ];
}

function createSeededCorrections(): SpeakingCorrectionDto[] {
  const now = Date.now();
  return [
    {
      id: "seed-corr-1",
      sessionId: "seed-session-1",
      userSentence: "I am agree with you on moving the cache layer.",
      correctedSentence: "I completely agree with you on moving the cache layer.",
      errorType: "grammar",
      explanationAr:
        "في الإنجليزي بنقول I agree أو I completely agree على طول من غير am لأن agree فعل مش صفة.",
      severity: "medium",
      savedToFsrs: false,
      createdAt: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "seed-corr-2",
      sessionId: "seed-session-1",
      userSentence: "Yesterday we discuss about the database bottleneck.",
      correctedSentence: "Yesterday we discussed the database bottleneck.",
      errorType: "grammar",
      explanationAr:
        "طالما الجملة فيها yesterday يبقى نستخدم الماضي (discussed)، والفعل discuss بيجي وراه المفعول على طول من غير about.",
      severity: "high",
      savedToFsrs: false,
      createdAt: new Date(now - 3 * 60 * 60 * 1000 - 1000).toISOString(),
    },
    {
      id: "seed-corr-3",
      sessionId: "seed-session-1",
      userSentence: "I very like how fast the onboarding feels now.",
      correctedSentence: "I really like how smooth the onboarding feels now.",
      errorType: "phrasing",
      explanationAr:
        "قبل الأفعال زي like أو enjoy بنقول really مش very، وكلمة smooth بتدي وصف أشيك لتجربة المستخدم.",
      severity: "medium",
      savedToFsrs: false,
      createdAt: new Date(now - 3 * 60 * 60 * 1000 - 2000).toISOString(),
    },
    {
      id: "seed-corr-4",
      sessionId: "seed-session-1",
      userSentence: "Can you share more informations before tomorrow's standup?",
      correctedSentence: "Can you share a bit more context before tomorrow's standup?",
      errorType: "vocab",
      explanationAr:
        "كلمة information ما بتتجمعش بـ s أبداً، وفي كلام الشغل النيتيف بيحبوا يقولوا more context أو more details.",
      severity: "low",
      savedToFsrs: false,
      createdAt: new Date(now - 3 * 60 * 60 * 1000 - 3000).toISOString(),
    },
  ];
}

function createSeededSessions(): SpeakingSessionDto[] {
  const now = Date.now();
  return [
    {
      id: "seed-session-1",
      topic: "Senior Software Engineer Interviewer",
      mode: "push_to_talk",
      accent: "US",
      personaId: "swe_interviewer",
      transcript: [
        "Coach: Thanks for joining today! Tell me about a tricky bottleneck you navigated recently.",
        "User: Yesterday we discuss about the database bottleneck. I am agree with you on moving the cache layer because I very like how fast the onboarding feels now. Can you share more informations before tomorrow's standup?",
      ].join("\n"),
      durationSec: 185,
      estimatedBand: 6.5,
      cefrEstimate: "B2",
      feedbackAr:
        "بداية قوية وواضحة جداً! قدرت تشرح المشكلة التقنية بثقة، ومع شوية تظبيط في الأزمنة وحروف الجر (زي discussed من غير about) مستواك هينط لـ B2+/C1 بسهولة.",
      createdAt: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
    },
  ];
}

function createSeededJournalEntries(): JournalEntryDto[] {
  const now = Date.now();
  return [
    {
      id: "seed-journal-1",
      promptEn: "Explain one technical tradeoff you made this week in 60 seconds.",
      entryText:
        "Today I explained to my team why we should add Redis caching. In the same time, I was worried about stale data, so we decided to keep TTL short.",
      correctedText:
        "Earlier today, I walked my team through why adding a Redis cache made sense. At the same time, I wanted to guard against stale reads, so we kept the TTL fairly short.",
      feedbackAr:
        "فكرتك ممتازة ومرتبة! التغيير الأهم هنا إننا استبدلنا explained to بـ walked my team through (أشهر تعبير في اجتماعات السوفتوير)، وكمان at the same time بدل in the same time.",
      keyTakeaways: [
        {
          phrase: "walked my team through",
          meaningAr: "شرحت للفريق خطوة بخطوة",
          explanationAr:
            "أشيك وطبيعي أكتر بكتير في الـ standups وdesign reviews من explained to.",
        },
        {
          phrase: "at the same time",
          meaningAr: "في نفس الوقت",
          explanationAr:
            "دايماً بنستخدم حرف الجر at مش in مع the same time.",
        },
      ],
      cefrEstimate: "B2",
      mood: "focused",
      createdAt: new Date(now - 18 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "seed-journal-2",
      promptEn: "Describe a small win or funny moment from your day without translating.",
      entryText:
        "Yesterday I go to a new coffee place near the office and I very like their iced latte, even though it was a bit crowded.",
      correctedText:
        "Yesterday I checked out a new coffee spot near the office and I really liked their iced latte, even though the place was packed.",
      feedbackAr:
        "حكاية لطيفة وسريعة! خد بالك بس إن طالما بدأت بـ Yesterday يبقى الفعل في الماضي (went / checked out)، وكمان really liked بدل very like.",
      keyTakeaways: [
        {
          phrase: "checked out a new spot",
          meaningAr: "جرّبت مكان جديد",
          explanationAr:
            "تعبير كاجوال طبيعي جداً بدل go to a new place لما تحكي لحد عن كافيه أو مطعم.",
        },
        {
          phrase: "the place was packed",
          meaningAr: "المكان كان زحمة جداً",
          explanationAr:
            "packed بتدي إحساس نيتيف حيوي أكتر من a bit crowded.",
        },
      ],
      cefrEstimate: "B2",
      mood: "energized",
      createdAt: new Date(now - 42 * 60 * 60 * 1000).toISOString(),
    },
  ];
}

function getSpeakingStoreState(): SpeakingDemoStoreState {
  if (!globalForSpeakingStore.__fluencyStudioSpeakingStore) {
    globalForSpeakingStore.__fluencyStudioSpeakingStore = {
      users: {},
    };
  }
  return globalForSpeakingStore.__fluencyStudioSpeakingStore;
}

function getUserSpeakingBucket(userId: string): UserSpeakingBucket {
  const store = getSpeakingStoreState();
  if (!store.users[userId]) {
    store.users[userId] = {
      sessions: createSeededSessions(),
      corrections: createSeededCorrections(),
      weakSounds: createSeededWeakSounds(),
      journalEntries: createSeededJournalEntries(),
    };
  }
  return store.users[userId];
}

async function getWeakSoundMeta(
  userId: string,
  rowId: string,
): Promise<WeakSoundMetadataCache | null> {
  const store = createRuntimeAiCacheStore("weak_sound_meta");
  const key = buildAiCacheKey("weak_sound_meta", `${userId}::${rowId}`);
  const raw = await store.get(key);
  if (!raw || typeof raw !== "object") return null;
  return raw as WeakSoundMetadataCache;
}

async function setWeakSoundMeta(
  userId: string,
  rowId: string,
  meta: WeakSoundMetadataCache,
): Promise<void> {
  const store = createRuntimeAiCacheStore("weak_sound_meta");
  const key = buildAiCacheKey("weak_sound_meta", `${userId}::${rowId}`);
  await store.set(key, meta, { task: "weak_sound_meta", model: "system" });
}

async function getJournalMeta(entryId: string): Promise<JournalMetaCache | null> {
  const store = createRuntimeAiCacheStore("journal_meta");
  const key = buildAiCacheKey("journal_meta", entryId);
  const raw = await store.get(key);
  if (!raw || typeof raw !== "object") return null;
  return raw as JournalMetaCache;
}

async function setJournalMeta(
  entryId: string,
  meta: JournalMetaCache,
): Promise<void> {
  const store = createRuntimeAiCacheStore("journal_meta");
  const key = buildAiCacheKey("journal_meta", entryId);
  await store.set(key, meta, { task: "journal_meta", model: "system" });
}

function mapWeaknessRowToDto(
  row: typeof schema.pronunciationWeaknesses.$inferSelect,
  meta: WeakSoundMetadataCache | null,
): WeakSoundRecordDto {
  const preset = findWeakSoundPreset(row.phonemeOrPattern);
  const fallbackMastery = Math.max(
    20,
    Math.min(85, (preset?.defaultMastery ?? 58) - Math.max(0, row.errorCount - 1) * 4),
  );

  return {
    id: row.id,
    phonemeOrPattern: row.phonemeOrPattern,
    label: meta?.label ?? preset?.label ?? row.phonemeOrPattern,
    exampleWord: row.exampleWord,
    tipAr: row.tipAr,
    errorCount: row.errorCount,
    // An untried sound (no errors, never practiced) has no mastery yet,
    // whatever the best-effort metadata cache says.
    masteryScore:
      row.errorCount === 0 && row.lastPracticedAt === null
        ? 0
        : (meta?.masteryScore ?? fallbackMastery),
    drillSentences:
      meta?.drillSentences && meta.drillSentences.length > 0
        ? meta.drillSentences
        : preset?.drillSentences ?? [
            `Practice saying "${row.exampleWord}" slowly and clearly in a full sentence.`,
          ],
    lastPracticedAt: row.lastPracticedAt
      ? row.lastPracticedAt.toISOString()
      : null,
  };
}

/**
 * Returns tracked pronunciation weaknesses for a user across Neon Drizzle or Demo Store.
 */
export async function getWeakSoundsForUser(
  userId: string,
): Promise<WeakSoundRecordDto[]> {
  if (!isDatabaseConfigured()) {
    const bucket = getUserSpeakingBucket(userId);
    return bucket.weakSounds.map((item) => ({
      ...item,
      drillSentences: [...item.drillSentences],
    }));
  }

  const db = getDb();
  let rows = await db
    .select()
    .from(schema.pronunciationWeaknesses)
    .where(eq(schema.pronunciationWeaknesses.userId, userId))
    .orderBy(desc(schema.pronunciationWeaknesses.errorCount));

  // Real accounts start with the common Egyptian-learner sounds as untried
  // starter drills (0 errors). Only real hits from Voice Lab add errors, so the
  // coaching never claims mistakes the learner did not make.
  const seeds = createSeededWeakSounds();
  const seedByPattern = new Map(
    seeds.map((seed) => [seed.phonemeOrPattern.trim().toLowerCase(), seed]),
  );

  // Older builds inserted the demo seeds with fake error counts. Reset only rows
  // that were never written to after insertion (updatedAt still equals
  // createdAt) and still hold the seed's count, so real hits are never erased.
  const untouchedSeedRows = rows.filter((row) => {
    const seed = seedByPattern.get(row.phonemeOrPattern.trim().toLowerCase());
    return Boolean(
      seed &&
        row.errorCount > 0 &&
        row.errorCount === seed.errorCount &&
        row.updatedAt.getTime() === row.createdAt.getTime(),
    );
  });

  const existingPatterns = new Set(
    rows.map((row) => row.phonemeOrPattern.trim().toLowerCase()),
  );
  const missingSeeds = seeds.filter(
    (seed) => !existingPatterns.has(seed.phonemeOrPattern.trim().toLowerCase()),
  );

  if (missingSeeds.length > 0 || untouchedSeedRows.length > 0) {
    const now = new Date();
    try {
      for (const row of untouchedSeedRows) {
        const seed = seedByPattern.get(row.phonemeOrPattern.trim().toLowerCase());
        // Re-check count and updatedAt in the write so a hit logged meanwhile is kept.
        const resetRows = await db
          .update(schema.pronunciationWeaknesses)
          .set({ errorCount: 0, lastPracticedAt: null, updatedAt: now })
          .where(
            and(
              eq(schema.pronunciationWeaknesses.id, row.id),
              eq(schema.pronunciationWeaknesses.errorCount, row.errorCount),
              eq(schema.pronunciationWeaknesses.updatedAt, row.updatedAt),
            ),
          )
          .returning({ id: schema.pronunciationWeaknesses.id });
        if (resetRows.length === 0) continue;
        await setWeakSoundMeta(userId, row.id, {
          label: seed?.label ?? row.phonemeOrPattern,
          masteryScore: 0,
          drillSentences: seed?.drillSentences ?? [],
        });
      }
      for (const seed of missingSeeds) {
        const newId = crypto.randomUUID();
        await db.insert(schema.pronunciationWeaknesses).values({
          id: newId,
          userId,
          phonemeOrPattern: seed.phonemeOrPattern,
          exampleWord: seed.exampleWord,
          tipAr: seed.tipAr,
          errorCount: 0,
          lastPracticedAt: null,
          createdAt: now,
          updatedAt: now,
        });
        await setWeakSoundMeta(userId, newId, {
          label: seed.label,
          masteryScore: 0,
          drillSentences: seed.drillSentences,
        });
      }
      rows = await db
        .select()
        .from(schema.pronunciationWeaknesses)
        .where(eq(schema.pronunciationWeaknesses.userId, userId))
        .orderBy(desc(schema.pronunciationWeaknesses.errorCount));
    } catch {
      // Some resets may have succeeded before the failure: reload so this
      // response matches the database.
      rows = await db
        .select()
        .from(schema.pronunciationWeaknesses)
        .where(eq(schema.pronunciationWeaknesses.userId, userId))
        .orderBy(desc(schema.pronunciationWeaknesses.errorCount))
        .catch(() => rows);
      if (rows.length === 0) {
        return seeds.map((seed) => ({
          ...seed,
          errorCount: 0,
          masteryScore: 0,
          lastPracticedAt: null,
        }));
      }
    }
  }

  return Promise.all(
    rows.map(async (row) => {
      const meta = await getWeakSoundMeta(userId, row.id);
      return mapWeaknessRowToDto(row, meta);
    }),
  );
}

/**
 * Logs a detected weak-sound hit (case-insensitive pattern match) and returns the updated list.
 */
async function logWeakSoundHitForUser(
  userId: string,
  hit: WeakSoundHitInput,
): Promise<WeakSoundRecordDto[]> {
  if (!isDatabaseConfigured()) {
    const bucket = getUserSpeakingBucket(userId);
    bucket.weakSounds = aggregateWeakSoundHit(bucket.weakSounds, hit);
    return bucket.weakSounds.map((item) => ({
      ...item,
      drillSentences: [...item.drillSentences],
    }));
  }

  const db = getDb();
  const current = await getWeakSoundsForUser(userId);
  const updated = aggregateWeakSoundHit(current, hit);
  const normalizedTarget = hit.phonemeOrPattern.trim().toLowerCase();
  const matched = updated.find(
    (item) => item.phonemeOrPattern.trim().toLowerCase() === normalizedTarget,
  );

  if (matched) {
    const existed = current.some((item) => item.id === matched.id);
    const now = new Date();
    if (existed) {
      await db
        .update(schema.pronunciationWeaknesses)
        .set({
          errorCount: matched.errorCount,
          exampleWord: matched.exampleWord,
          tipAr: matched.tipAr,
          updatedAt: now,
        })
        .where(eq(schema.pronunciationWeaknesses.id, matched.id));
    } else {
      await db.insert(schema.pronunciationWeaknesses).values({
        id: matched.id,
        userId,
        phonemeOrPattern: matched.phonemeOrPattern,
        exampleWord: matched.exampleWord,
        tipAr: matched.tipAr,
        errorCount: matched.errorCount,
        lastPracticedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }
    await setWeakSoundMeta(userId, matched.id, {
      label: matched.label,
      masteryScore: matched.masteryScore,
      drillSentences: matched.drillSentences,
    });
  }

  return updated;
}

/**
 * Records a completed pronunciation drill for a weak sound and updates mastery score & timestamp.
 */
export async function practiceWeakSoundForUser(
  userId: string,
  id: string,
  score: number,
): Promise<WeakSoundRecordDto[]> {
  if (!isDatabaseConfigured()) {
    const bucket = getUserSpeakingBucket(userId);
    bucket.weakSounds = recordWeakSoundPractice(bucket.weakSounds, id, score);
    return bucket.weakSounds.map((item) => ({
      ...item,
      drillSentences: [...item.drillSentences],
    }));
  }

  const db = getDb();
  const current = await getWeakSoundsForUser(userId);
  const updated = recordWeakSoundPractice(current, id, score);
  const target = updated.find((item) => item.id === id);

  if (target) {
    const now = new Date();
    await db
      .update(schema.pronunciationWeaknesses)
      .set({
        lastPracticedAt: target.lastPracticedAt
          ? new Date(target.lastPracticedAt)
          : now,
        updatedAt: now,
      })
      .where(eq(schema.pronunciationWeaknesses.id, target.id));

    await setWeakSoundMeta(userId, target.id, {
      label: target.label,
      masteryScore: target.masteryScore,
      drillSentences: target.drillSentences,
    });
  }

  return updated;
}

const journalAiOutputSchema = z.object({
  correctedText: z.string().trim().min(1),
  feedbackAr: z.string().trim().min(1),
  keyTakeaways: z
    .array(
      z.object({
        phrase: z.string().trim().min(1),
        meaningAr: z.string().trim().min(1),
        explanationAr: z.string().trim().min(1),
      }),
    )
    .default([]),
  cefrEstimate: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).default("B2"),
});

function buildDeterministicJournalAnalysis(entryText: string): z.infer<
  typeof journalAiOutputSchema
> {
  const upgrades = extractRuleBasedSpeakingUpgrades(entryText);
  let rewritten = entryText.trim();

  if (upgrades.length > 0) {
    for (const upgrade of upgrades) {
      if (rewritten.includes(upgrade.userSentence)) {
        rewritten = rewritten.replace(
          upgrade.userSentence,
          upgrade.correctedSentence,
        );
      }
    }
  }

  // Light natural editorial polish without distorting meaning
  rewritten = rewritten
    .replace(/\bso much people\b/gi, "so many people")
    .replace(/\bevery days\b/gi, "every day")
    .replace(/\bin my opinion,?\s*I think\b/gi, "In my view,")
    .replace(/\s+/g, " ")
    .trim();

  if (rewritten.length > 0) {
    rewritten = rewritten[0].toUpperCase() + rewritten.slice(1);
    if (!/[.!?]$/.test(rewritten)) {
      rewritten += ".";
    }
  }

  const takeaways: JournalEntryDto["keyTakeaways"] = upgrades
    .slice(0, 3)
    .map((upgrade) => ({
      phrase: upgrade.correctedSentence,
      meaningAr: `تصحيح طبيعي بدل "${upgrade.userSentence}"`,
      explanationAr: upgrade.explanationAr,
    }));

  if (takeaways.length === 0) {
    takeaways.push({
      phrase:
        rewritten.split(/[.!?]/)[0]?.trim() ||
        "walk through the key takeaway",
      meaningAr: "صياغة متماسكة وواضحة زي كلام النيتيف",
      explanationAr:
        "الأسلوب هنا مباشر وسلس — احفظ التعبير ده أو اسمعه بصوت نيتيف عشان يثبت في كلامك التلقائي.",
    });
  }

  const wordCount = entryText.trim().split(/\s+/).filter(Boolean).length;
  const cefrEstimate: CefrLevel =
    wordCount >= 35 && upgrades.length === 0
      ? "C1"
      : wordCount >= 18
        ? "B2"
        : "B1";

  const feedbackAr =
    upgrades.length > 0
      ? `عاش جداً إنك بتفكر وبتكتب بالإنجليزي مباشرة! ظبطنا ${upgrades.length} حتت صغيرة عشان الصياغة تطلع ناعمة وطبيعية زي أهل اللغة.`
      : "ممتاز! كلامك طبيعي ومرتب جداً من غير ترجمة حرفية — خُد الصياغة المتلمّعة دي ورددها بصوت عالي مرة عشان تثبت.";

  return {
    correctedText: rewritten,
    feedbackAr,
    keyTakeaways: takeaways,
    cefrEstimate,
  };
}

async function analyzeJournalWithGeminiOrFallback(params: {
  entryText: string;
  promptEn: string;
  mood?: string;
}): Promise<z.infer<typeof journalAiOutputSchema>> {
  const ai = getGeminiClient();
  if (!ai) {
    return buildDeterministicJournalAnalysis(params.entryText);
  }

  try {
    const cacheKey = buildAiCacheKey("speaking_journal", params.entryText, {
      promptEn: params.promptEn,
    });
    const cacheStore = createRuntimeAiCacheStore("speaking_journal");
    const systemInstruction = buildEgyptianArabicSystemPrompt("speaking");

    const result = await executeWithCacheAndFallback({
      cacheKey,
      cacheStore,
      task: "speaking_journal",
      primaryModel: PRIMARY_GEMINI_MODEL,
      fallbackModel: FALLBACK_GEMINI_MODEL,
      runModel: async (model) => {
        const response = await generateForTask(ai, "speaking_journal", {
          model,
          contents: [
            `Prompt: "${params.promptEn}"`,
            params.mood ? `Learner mood: ${params.mood}` : "",
            `Learner's 1-minute journal: "${params.entryText}"`,
            "Rewrite this naturally as a confident native speaker would say it, give warm practical coaching in Egyptian Arabic (العامية المصرية), and extract 2-3 useful phrase/grammar takeaways.",
          ]
            .filter(Boolean)
            .join("\n"),
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseJsonSchema: {
              type: "object",
              properties: {
                correctedText: { type: "string" },
                feedbackAr: { type: "string" },
                cefrEstimate: {
                  type: "string",
                  enum: ["A1", "A2", "B1", "B2", "C1", "C2"],
                },
                keyTakeaways: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      phrase: { type: "string" },
                      meaningAr: { type: "string" },
                      explanationAr: { type: "string" },
                    },
                    required: ["phrase", "meaningAr", "explanationAr"],
                  },
                },
              },
              required: [
                "correctedText",
                "feedbackAr",
                "cefrEstimate",
                "keyTakeaways",
              ],
            },
            temperature: 0.3,
          },
        });

        const cleaned = (response.text ?? "")
          .trim()
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/```$/i, "")
          .trim();

        return journalAiOutputSchema.parse(JSON.parse(cleaned));
      },
    });

    return result.data;
  } catch {
    return buildDeterministicJournalAnalysis(params.entryText);
  }
}

/**
 * Lists 1-Minute Daily Journal entries for a user across Neon Drizzle or Demo Store.
 */
export async function getJournalEntriesForUser(
  userId: string,
): Promise<JournalEntryDto[]> {
  if (!isDatabaseConfigured()) {
    const bucket = getUserSpeakingBucket(userId);
    return [...bucket.journalEntries].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.journalEntries)
    .where(eq(schema.journalEntries.userId, userId))
    .orderBy(desc(schema.journalEntries.createdAt));

  if (rows.length === 0) {
    return [];
  }

  return Promise.all(
    rows.map(async (row) => {
      const meta = await getJournalMeta(row.id);
      return {
        id: row.id,
        promptEn:
          row.promptEn ??
          "Explain something you worked on or learned today in 60 seconds.",
        entryText: row.entryText,
        correctedText: row.correctedText ?? row.entryText,
        feedbackAr:
          row.feedbackAr ??
          "محاولة ممتازة للتعبير بالإنجليزي مباشرة — راجع النسخة المصححة واحفظ التعبيرات المهمة.",
        keyTakeaways:
          meta?.keyTakeaways ??
          buildDeterministicJournalAnalysis(row.entryText).keyTakeaways,
        cefrEstimate: row.cefrEstimate ?? "B2",
        mood: row.mood,
        createdAt: row.createdAt.toISOString(),
      };
    }),
  );
}

/**
 * Creates, analyzes, and persists a 1-Minute Daily Journal entry.
 */
export async function createJournalEntryForUser(
  userId: string,
  input: { entryText: string; promptEn?: string; mood?: string },
): Promise<JournalEntryDto> {
  const validated = journalSubmitSchema.parse(input);
  const promptEn =
    validated.promptEn?.trim() ||
    "Explain one thing you worked on, learned, or noticed today in 60 seconds.";
  const mood = validated.mood?.trim() || null;

  const analysis = await analyzeJournalWithGeminiOrFallback({
    entryText: validated.entryText,
    promptEn,
    mood: mood ?? undefined,
  });

  const now = new Date();
  const entry: JournalEntryDto = {
    id: crypto.randomUUID(),
    promptEn,
    entryText: validated.entryText,
    correctedText: analysis.correctedText,
    feedbackAr: analysis.feedbackAr,
    keyTakeaways: analysis.keyTakeaways,
    cefrEstimate: analysis.cefrEstimate,
    mood,
    createdAt: now.toISOString(),
  };

  if (!isDatabaseConfigured()) {
    const bucket = getUserSpeakingBucket(userId);
    bucket.journalEntries.unshift(entry);
    return entry;
  }

  const db = getDb();
  await db.insert(schema.journalEntries).values({
    id: entry.id,
    userId,
    promptEn: entry.promptEn,
    entryText: entry.entryText,
    correctedText: entry.correctedText,
    feedbackAr: entry.feedbackAr,
    cefrEstimate: entry.cefrEstimate,
    mood: entry.mood,
    createdAt: now,
    updatedAt: now,
  });

  await setJournalMeta(entry.id, {
    keyTakeaways: entry.keyTakeaways,
  });

  return entry;
}

function inferPersonaIdFromTopic(topic: string): SpeakingPersonaId {
  const lower = topic.toLowerCase();
  if (lower.includes("interview") || lower.includes("engineer")) {
    return "swe_interviewer";
  }
  if (lower.includes("ielts")) return "ielts_examiner";
  if (lower.includes("everyday")) return "everyday_life";
  return "casual_friend";
}

async function getSavedCorrectionLemmaSet(userId: string): Promise<Set<string>> {
  if (!isDatabaseConfigured()) {
    const demoVocab = getDemoStore().vocab;
    return new Set(demoVocab.map((item) => item.normalizedLemma));
  }
  const db = getDb();
  const rows = await db
    .select({ normalizedLemma: schema.vocabItems.normalizedLemma })
    .from(schema.vocabItems)
    .where(eq(schema.vocabItems.userId, userId));
  return new Set(rows.map((r) => r.normalizedLemma));
}

/**
 * Returns recent speaking sessions, Native Upgrade corrections, and weak sounds for a user.
 */
export async function getSpeakingOverviewForUser(userId: string): Promise<{
  sessions: SpeakingSessionDto[];
  corrections: SpeakingCorrectionDto[];
  weakSounds: WeakSoundRecordDto[];
}> {
  const [savedLemmas, weakSounds] = await Promise.all([
    getSavedCorrectionLemmaSet(userId),
    getWeakSoundsForUser(userId),
  ]);

  if (!isDatabaseConfigured()) {
    const bucket = getUserSpeakingBucket(userId);
    return {
      sessions: [...bucket.sessions].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
      corrections: bucket.corrections
        .map((c) => ({
          ...c,
          savedToFsrs:
            Boolean(c.savedToFsrs) ||
            savedLemmas.has(normalizeLemma(c.correctedSentence)),
        }))
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        ),
      weakSounds,
    };
  }

  const db = getDb();
  const [sessionRows, correctionRows] = await Promise.all([
    db
      .select()
      .from(schema.speakingSessions)
      .where(eq(schema.speakingSessions.userId, userId))
      .orderBy(desc(schema.speakingSessions.createdAt))
      .limit(20),
    db
      .select()
      .from(schema.speakingCorrections)
      .where(eq(schema.speakingCorrections.userId, userId))
      .orderBy(desc(schema.speakingCorrections.createdAt))
      .limit(40),
  ]);

  const sessions: SpeakingSessionDto[] =
    sessionRows.length > 0
      ? sessionRows.map((row) => ({
          id: row.id,
          topic: row.topic,
          mode:
            row.mode === "live" ||
            row.mode === "ielts_mock" ||
            row.mode === "text"
              ? row.mode
              : "push_to_talk",
          accent: row.accent,
          personaId: inferPersonaIdFromTopic(row.topic),
          transcript: row.transcript,
          durationSec: row.durationSec,
          estimatedBand: row.estimatedBand ?? 6.5,
          cefrEstimate: row.cefrEstimate ?? "B2",
          feedbackAr: row.feedbackAr,
          createdAt: row.createdAt.toISOString(),
        }))
      : [];

  const corrections: SpeakingCorrectionDto[] =
    correctionRows.length > 0
      ? correctionRows.map((row) => ({
          id: row.id,
          sessionId: row.sessionId,
          userSentence: row.userSentence,
          correctedSentence: row.correctedSentence,
          errorType:
            row.errorType === "vocab" ||
            row.errorType === "phrasing" ||
            row.errorType === "pronunciation"
              ? row.errorType
              : "grammar",
          explanationAr: row.explanationAr,
          severity:
            row.severity === "low" || row.severity === "high"
              ? row.severity
              : "medium",
          savedToFsrs: savedLemmas.has(normalizeLemma(row.correctedSentence)),
          createdAt: row.createdAt.toISOString(),
        }))
      : [];

  return { sessions, corrections, weakSounds };
}

/**
 * Finalizes and persists a speaking session, its extracted corrections, and detected weak sounds.
 */
export async function saveSpeakingSessionForUser(params: {
  userId: string;
  personaId: SpeakingPersonaId;
  mode: "live" | "push_to_talk" | "ielts_mock" | "text";
  accent: AccentPreference;
  topic?: string;
  transcript: string;
  durationSec: number;
  summaryAr: string;
  estimatedBand: number;
  cefrEstimate: CefrLevel;
  corrections: RuleBasedSpeakingUpgrade[];
  detectedWeakSounds: DetectedWeakSound[];
}): Promise<{
  session: SpeakingSessionDto;
  corrections: SpeakingCorrectionDto[];
  detectedWeakSounds: WeakSoundRecordDto[];
}> {
  const now = new Date();
  const persona = getPersonaById(params.personaId);
  const sessionId = crypto.randomUUID();

  const session: SpeakingSessionDto = {
    id: sessionId,
    topic: params.topic?.trim() || persona.name,
    mode: params.mode,
    accent: params.accent,
    personaId: persona.id,
    transcript: params.transcript,
    durationSec: Math.max(1, Math.round(params.durationSec)),
    estimatedBand: params.estimatedBand,
    cefrEstimate: params.cefrEstimate,
    feedbackAr: params.summaryAr,
    createdAt: now.toISOString(),
  };

  const savedLemmas = await getSavedCorrectionLemmaSet(params.userId);
  const correctionDtos: SpeakingCorrectionDto[] = params.corrections.map(
    (item, idx) => ({
      id: crypto.randomUUID(),
      sessionId,
      userSentence: item.userSentence,
      correctedSentence: item.correctedSentence,
      errorType: item.errorType,
      explanationAr: item.explanationAr,
      severity: item.severity,
      savedToFsrs: savedLemmas.has(normalizeLemma(item.correctedSentence)),
      createdAt: new Date(now.getTime() + idx).toISOString(),
    }),
  );

  if (!isDatabaseConfigured()) {
    const bucket = getUserSpeakingBucket(params.userId);
    bucket.sessions.unshift(session);
    if (correctionDtos.length > 0) {
      bucket.corrections = [...correctionDtos, ...bucket.corrections];
    }
  } else {
    const db = getDb();
    await db.insert(schema.speakingSessions).values({
      id: session.id,
      userId: params.userId,
      topic: session.topic,
      mode: session.mode,
      accent: session.accent,
      transcript: session.transcript,
      durationSec: session.durationSec,
      estimatedBand: session.estimatedBand,
      cefrEstimate: session.cefrEstimate,
      feedbackAr: session.feedbackAr,
      createdAt: now,
    });

    if (correctionDtos.length > 0) {
      await db.insert(schema.speakingCorrections).values(
        correctionDtos.map((item) => ({
          id: item.id,
          sessionId: session.id,
          userId: params.userId,
          userSentence: item.userSentence,
          correctedSentence: item.correctedSentence,
          errorType: item.errorType,
          explanationAr: item.explanationAr,
          severity: item.severity,
          createdAt: now,
        })),
      );
    }
  }

  let updatedWeakSounds: WeakSoundRecordDto[] =
    await getWeakSoundsForUser(params.userId);
  for (const hit of params.detectedWeakSounds) {
    updatedWeakSounds = await logWeakSoundHitForUser(params.userId, hit);
  }

  const detectedPatterns = new Set(
    params.detectedWeakSounds.map((d) => d.phonemeOrPattern.trim().toLowerCase()),
  );
  const matchedWeakSoundDtos = updatedWeakSounds.filter((ws) =>
    detectedPatterns.has(ws.phonemeOrPattern.trim().toLowerCase()),
  );

  return {
    session,
    corrections: correctionDtos,
    detectedWeakSounds: matchedWeakSoundDtos,
  };
}
