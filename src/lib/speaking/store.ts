import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, like, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { askAi } from "@/lib/ai/ask";
import { saveWords } from "@/lib/capture/save-words";
import { getDb, schema } from "@/lib/db";
import { normalizeLemma, type IncomingVocabPayload } from "@/lib/fsrs/dedup";
import {
  extractRuleBasedSpeakingUpgrades,
  journalSubmitSchema,
  type DetectedWeakSound,
  type RuleBasedSpeakingUpgrade,
} from "@/lib/speaking/analysis";
import { SHADOWING_MODE } from "@/lib/speaking/types";
import type {
  JournalEntryDto,
  SpeakingCorrectionDto,
  SpeakingPersona,
  SpeakingSessionDto,
  SpeakingPersonaId,
  WeakSoundRecordDto,
} from "@/lib/speaking/types";
import { findWeakSounds, getWeakSoundsForUser, weakSoundQueries } from "@/lib/speaking/weak-sounds";
import type { AccentPreference, CefrLevel } from "@/lib/types/domain";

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

async function analyzeJournal(params: {
  userId: string;
  entryText: string;
  promptEn: string;
  mood?: string;
}): Promise<z.infer<typeof journalAiOutputSchema>> {
  const answer = await askAi({
    task: "speaking_journal",
    userId: params.userId,
    context: "speaking",
    prompt: [
      `Prompt: "${params.promptEn}"`,
      params.mood ? `Learner mood: ${params.mood}` : "",
      `Learner's 1-minute journal: "${params.entryText}"`,
      "Rewrite this naturally as a confident native speaker would say it, give warm practical coaching in Egyptian Arabic (العامية المصرية), and extract 2-3 useful phrase/grammar takeaways.",
    ]
      .filter(Boolean)
      .join("\n"),
    shape: journalAiOutputSchema,
  });
  return answer.ok ? answer.data : buildDeterministicJournalAnalysis(params.entryText);
}

/**
 * Lists 1-Minute Daily Journal entries for a user across Neon Drizzle or Demo Store.
 */
export async function getJournalEntriesForUser(
  userId: string,
): Promise<JournalEntryDto[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.journalEntries)
    .where(eq(schema.journalEntries.userId, userId))
    .orderBy(desc(schema.journalEntries.createdAt));

  return rows.map((row) => ({
    id: row.id,
    promptEn: row.promptEn ?? "Explain something you worked on or learned today in 60 seconds.",
    entryText: row.entryText,
    correctedText: row.correctedText ?? row.entryText,
    feedbackAr:
      row.feedbackAr ??
      "محاولة ممتازة للتعبير بالإنجليزي مباشرة — راجع النسخة المصححة واحفظ التعبيرات المهمة.",
    keyTakeaways:
      row.keyTakeaways ?? buildDeterministicJournalAnalysis(row.entryText).keyTakeaways,
    cefrEstimate: row.cefrEstimate ?? "B2",
    mood: row.mood,
    createdAt: row.createdAt.toISOString(),
  }));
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

  const analysis = await analyzeJournal({
    userId,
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

  const db = getDb();
  await db.insert(schema.journalEntries).values({
    id: entry.id,
    userId,
    promptEn: entry.promptEn,
    entryText: entry.entryText,
    correctedText: entry.correctedText,
    feedbackAr: entry.feedbackAr,
    keyTakeaways: entry.keyTakeaways,
    cefrEstimate: entry.cefrEstimate,
    mood: entry.mood,
    createdAt: now,
    updatedAt: now,
  });

  return entry;
}

/** The saved persona, when it is one this build still knows. */
function storedPersonaId(id: string | null): SpeakingPersonaId | null {
  return SPEAKING_PERSONAS.some((persona) => persona.id === id) ? (id as SpeakingPersonaId) : null;
}

/** Sessions saved before the persona was stored: guess it from the topic. */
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
  const db = getDb();
  const rows = await db
    .select({ normalizedLemma: schema.vocabItems.normalizedLemma })
    .from(schema.vocabItems)
    .where(eq(schema.vocabItems.userId, userId));
  return new Set(rows.map((r) => r.normalizedLemma));
}

function toSessionDto(row: typeof schema.speakingSessions.$inferSelect): SpeakingSessionDto {
  return {
    id: row.id,
    topic: row.topic,
    mode: row.mode === "live" || row.mode === "ielts_mock" || row.mode === "text" ? row.mode : "push_to_talk",
    accent: row.accent,
    personaId: storedPersonaId(row.personaId) ?? inferPersonaIdFromTopic(row.topic),
    transcript: row.transcript,
    durationSec: row.durationSec,
    estimatedBand: row.estimatedBand ?? 6.5,
    cefrEstimate: row.cefrEstimate ?? "B2",
    feedbackAr: row.feedbackAr,
    createdAt: row.createdAt.toISOString(),
  };
}

function toCorrectionDto(
  row: typeof schema.speakingCorrections.$inferSelect,
  savedLemmas: ReadonlySet<string>,
): SpeakingCorrectionDto {
  const { errorType, severity } = row;
  return {
    id: row.id,
    sessionId: row.sessionId,
    userSentence: row.userSentence,
    correctedSentence: row.correctedSentence,
    errorType: errorType === "vocab" || errorType === "phrasing" || errorType === "pronunciation" ? errorType : "grammar",
    explanationAr: row.explanationAr,
    severity: severity === "low" || severity === "high" ? severity : "medium",
    savedToFsrs: savedLemmas.has(normalizeLemma(row.correctedSentence)),
    createdAt: row.createdAt.toISOString(),
  };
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

  const db = getDb();
  const [sessionRows, correctionRows] = await Promise.all([
    db
      .select()
      .from(schema.speakingSessions)
      .where(and(eq(schema.speakingSessions.userId, userId), ne(schema.speakingSessions.mode, SHADOWING_MODE)))
      .orderBy(desc(schema.speakingSessions.createdAt))
      .limit(20),
    db
      .select()
      .from(schema.speakingCorrections)
      .where(eq(schema.speakingCorrections.userId, userId))
      .orderBy(desc(schema.speakingCorrections.createdAt))
      .limit(40),
  ]);

  const sessions = sessionRows.map(toSessionDto);
  const corrections = correctionRows.map((row) => toCorrectionDto(row, savedLemmas));

  return { sessions, corrections, weakSounds };
}

/** Starts the id of every session of a conversation. The learner is part of it, so nobody can reach another's. */
export function conversationKey(userId: string, conversationId: string): string {
  return `talk-${createHash("sha256").update(JSON.stringify([userId, conversationId])).digest("hex")}-`;
}

/** The last session saved under an id that starts with `idPrefix`, with its corrections in order. */
export async function findLastSession(userId: string, idPrefix: string) {
  const { speakingCorrections, speakingSessions } = schema;
  const db = getDb();
  const [session] = await db
    .select()
    .from(speakingSessions)
    .where(and(eq(speakingSessions.userId, userId), like(speakingSessions.id, `${idPrefix}%`)))
    .orderBy(desc(speakingSessions.createdAt))
    .limit(1);
  if (!session) return null;
  const corrections = await db
    .select()
    .from(speakingCorrections)
    .where(and(eq(speakingCorrections.userId, userId), eq(speakingCorrections.sessionId, session.id)))
    .orderBy(desc(speakingCorrections.createdAt));
  return { ...session, corrections };
}

/**
 * Finalizes and persists a speaking session, its extracted corrections, and detected weak sounds.
 */
export async function saveSpeakingSessionForUser(params: {
  /** Set to make a repeated save fail instead of adding the session twice. */
  id?: string;
  /** With `id`: a repeated save replaces the session and its corrections instead of failing. */
  replace?: boolean;
  /** When the learner spoke, if not now. */
  createdAt?: Date;
  /**
   * The conversationKey this session belongs to. Its sounds count once, however often and however
   * close together it is saved: when it is first saved as spoken. A typed one has no sounds yet.
   */
  conversation?: string;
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
  /** Corrections to save as review cards with the session. */
  cards?: IncomingVocabPayload[];
}): Promise<{
  session: SpeakingSessionDto;
  corrections: SpeakingCorrectionDto[];
  detectedWeakSounds: WeakSoundRecordDto[];
  /** The vault items of `cards`. */
  cardItemIds: string[];
}> {
  const now = new Date();
  const spokenAt = params.createdAt ?? now;
  const persona = getPersonaById(params.personaId);
  const sessionId = params.id ?? crypto.randomUUID();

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
    createdAt: spokenAt.toISOString(),
  };

  const savedLemmas = await getSavedCorrectionLemmaSet(params.userId);
  // The cards land with the session, so by the time this returns they are in the vault too.
  for (const card of params.cards ?? []) savedLemmas.add(normalizeLemma(card.term));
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
      // Lists show the newest first, so this keeps them in the order they were reported.
      createdAt: new Date(spokenAt.getTime() - idx).toISOString(),
    }),
  );

  const db = getDb();
  const { speakingCorrections, speakingSessions } = schema;
  const sessionRow = {
    id: session.id,
    userId: params.userId,
    topic: session.topic,
    mode: session.mode,
    accent: session.accent,
    personaId: session.personaId,
    transcript: session.transcript,
    durationSec: session.durationSec,
    estimatedBand: session.estimatedBand,
    cefrEstimate: session.cefrEstimate,
    feedbackAr: session.feedbackAr,
    createdAt: spokenAt,
  };
  const sessionInsert = params.replace
    ? db
        .insert(speakingSessions)
        .values(sessionRow)
        .onConflictDoUpdate({
          target: speakingSessions.id,
          // Spoken stays spoken, also when an earlier typed save arrives late: its sounds were counted.
          set: {
            ...sessionRow,
            mode: sql`case when ${sessionRow.mode}::text = 'text' then ${speakingSessions.mode} else ${sessionRow.mode}::text end`,
          },
          // A save that arrives late, after a longer one of the same conversation, changes nothing.
          setWhere: and(
            eq(speakingSessions.userId, params.userId),
            sql`not (starts_with(${speakingSessions.transcript}, ${sessionRow.transcript}::text)
              and length(${speakingSessions.transcript}) > length(${sessionRow.transcript}::text))`,
          ),
        })
    : db.insert(speakingSessions).values(sessionRow);
  // Runs after the session is written, and is false when a longer save was there already.
  const isWritten = sql`exists (
    select 1 from ${speakingSessions}
    where ${speakingSessions.id} = ${session.id} and ${speakingSessions.userId} = ${params.userId}
      and ${speakingSessions.transcript} = ${session.transcript}::text
  )`;
  const oldCorrections = params.replace
    ? [
        db
          .delete(speakingCorrections)
          .where(
            and(
              eq(speakingCorrections.sessionId, session.id),
              eq(speakingCorrections.userId, params.userId),
              isWritten,
            ),
          ),
      ]
    : [];

  const correctionInserts = correctionDtos.map((item) =>
    db
      .insert(speakingCorrections)
      // The table's own column order.
      .select(sql`select
        ${item.id}::text, ${session.id}::text, ${params.userId}::text, ${item.userSentence}::text,
        ${item.correctedSentence}::text, ${item.errorType}::text, ${item.explanationAr}::text,
        ${item.severity}::text, ${item.createdAt}::timestamp
        where ${isWritten}`),
  );

  // All or nothing, so a retry never finds a session without its corrections, sounds and cards.
  const inserts = [...oldCorrections, ...correctionInserts];
  let cardItemIds: string[] = [];
  if (params.cards && params.cards.length > 0) {
    const saved = await saveWords({
      userId: params.userId,
      words: params.cards,
      now,
      alongside: [sessionInsert, ...inserts, ...weakSoundQueries(params.userId, params.detectedWeakSounds)],
    });
    cardItemIds = saved.map((item) => item.id);
  } else if (params.conversation) {
    const { conversation } = params;
    const neverSpoken = sql`not exists (
      select 1 from ${speakingSessions}
      where ${speakingSessions.userId} = ${params.userId} and ${speakingSessions.mode} <> 'text'
        and starts_with(${speakingSessions.id}, ${conversation}::text)
    )`;
    await db.batch([
      // A second save of the conversation waits here until the first one is done, then sees it.
      db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${conversation}::text, 0))`),
      // Before the session: its own row would say the sounds were counted.
      ...weakSoundQueries(params.userId, params.detectedWeakSounds, neverSpoken),
      sessionInsert,
      ...inserts,
    ]);
  } else {
    await db.batch([sessionInsert, ...inserts, ...weakSoundQueries(params.userId, params.detectedWeakSounds)]);
  }
  // Everything is saved by now: failing here would make the caller save it again.
  const detectedWeakSounds = await findWeakSounds(params.userId, params.detectedWeakSounds).catch((error: unknown) => {
    console.error("Could not read back the saved weak sounds:", error);
    return [];
  });

  // A longer save was there already: answer with what is really saved.
  const stored = params.replace ? await findLastSession(params.userId, session.id).catch(() => null) : null;
  if (stored && stored.transcript !== session.transcript) {
    return {
      session: toSessionDto(stored),
      corrections: stored.corrections.map((row) => toCorrectionDto(row, savedLemmas)),
      detectedWeakSounds,
      cardItemIds,
    };
  }

  return {
    session,
    corrections: correctionDtos,
    detectedWeakSounds,
    cardItemIds,
  };
}
