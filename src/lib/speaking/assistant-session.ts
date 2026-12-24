import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { correctionCard } from "@/lib/capture/capture-service";
import { saveWords } from "@/lib/capture/save-words";
import { getDb, schema } from "@/lib/db";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import type { DetectedWeakSound, RuleBasedSpeakingUpgrade } from "@/lib/speaking/analysis";
import { saveSpeakingSessionForUser } from "@/lib/speaking/store";
import type { SpeakingPersonaId } from "@/lib/speaking/types";
import { recordWeakSounds } from "@/lib/speaking/weak-sounds";
import type { CefrLevel } from "@/lib/types/domain";

/** Only a session's most serious corrections become cards, so one talk can't flood the reviews. */
export const MAX_CARDS_PER_SESSION = 3;

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

export interface AssistantSessionInput {
  topic: string;
  personaId: SpeakingPersonaId;
  /** False for a typed conversation. */
  spoken: boolean;
  transcript: string;
  durationSec: number;
  summaryAr: string;
  estimatedBand: number;
  cefrEstimate: CefrLevel;
  corrections: RuleBasedSpeakingUpgrade[];
  /** Sounds the learner was heard getting wrong. */
  weakSounds: DetectedWeakSound[];
}

export interface AssistantSessionResult {
  sessionId: string;
  alreadySaved: boolean;
  correctionsSaved: number;
  /** Corrected sentences that are now review cards because of this call. */
  cards: string[];
  /** The new cards' items, for the search index. */
  cardItemIds: string[];
  weakSounds: string[];
  /** What could not be saved. */
  failed: ("cards" | "weak_sounds")[];
}

/** Each correction once, without the ones that change nothing. */
function realCorrections(corrections: RuleBasedSpeakingUpgrade[]): RuleBasedSpeakingUpgrade[] {
  const seen = new Set<string>();
  return corrections.filter((item) => {
    const key = normalizeLemma(item.correctedSentence);
    if (seen.has(key) || normalizeLemma(item.userSentence) === key) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Saves a speaking practice that took place in an assistant, as if it was held on the Speak
 * page. The same transcript is saved once: repeating the call only adds cards that are missing.
 */
export async function saveAssistantSession(
  userId: string,
  input: AssistantSessionInput,
): Promise<AssistantSessionResult> {
  const db = getDb();
  const { speakingSessions, speakingCorrections, userProfile, vocabItems } = schema;
  const sessionId = `assistant-${createHash("sha256").update(JSON.stringify([userId, input.transcript])).digest("hex")}`;
  const isSaved = async () =>
    (await db.select({ id: speakingSessions.id }).from(speakingSessions).where(eq(speakingSessions.id, sessionId))).length > 0;

  let alreadySaved = await isSaved();
  if (!alreadySaved) {
    const [profile] = await db
      .select({ accent: userProfile.preferredAccent })
      .from(userProfile)
      .where(eq(userProfile.userId, userId));
    try {
      await saveSpeakingSessionForUser({
        id: sessionId,
        userId,
        personaId: input.personaId,
        mode: input.spoken ? "live" : "text",
        accent: profile?.accent ?? "US",
        topic: input.topic,
        transcript: input.transcript,
        durationSec: input.durationSec,
        summaryAr: input.summaryAr,
        estimatedBand: input.estimatedBand,
        cefrEstimate: input.cefrEstimate,
        corrections: realCorrections(input.corrections),
        detectedWeakSounds: [],
      });
    } catch (error) {
      // The assistant sent the same call twice at once and the other one saved it.
      if (!(await isSaved())) throw error;
      alreadySaved = true;
    }
  }

  const failed: AssistantSessionResult["failed"] = [];
  const stored = await db
    .select()
    .from(speakingCorrections)
    .where(and(eq(speakingCorrections.userId, userId), eq(speakingCorrections.sessionId, sessionId)))
    .orderBy(desc(speakingCorrections.createdAt));
  const rank = (severity: string) => SEVERITY_ORDER[severity as keyof typeof SEVERITY_ORDER] ?? SEVERITY_ORDER.medium;
  let top = stored.sort((a, b) => rank(a.severity) - rank(b.severity)).slice(0, MAX_CARDS_PER_SESSION);

  let cardItemIds: string[] = [];
  try {
    if (alreadySaved && top.length > 0) {
      // Saving a card again would count as a new struggle with it.
      const lemmas = top.map((item) => normalizeLemma(item.correctedSentence));
      const existing = await db
        .select({ lemma: vocabItems.normalizedLemma })
        .from(vocabItems)
        .where(and(eq(vocabItems.userId, userId), inArray(vocabItems.normalizedLemma, lemmas)));
      const have = new Set(existing.map((row) => row.lemma));
      top = top.filter((item) => !have.has(normalizeLemma(item.correctedSentence)));
    }
    const saved = await saveWords({ userId, words: top.map(correctionCard), repeatable: alreadySaved });
    cardItemIds = saved.map((item) => item.id);
  } catch (error) {
    console.error("[speaking] saving correction cards failed", error);
    failed.push("cards");
    top = [];
  }

  let weakSounds: string[] = [];
  if (!alreadySaved && input.spoken && input.weakSounds.length > 0) {
    try {
      weakSounds = (await recordWeakSounds(userId, input.weakSounds)).map((sound) => sound.phonemeOrPattern);
    } catch (error) {
      console.error("[speaking] saving weak sounds failed", error);
      failed.push("weak_sounds");
    }
  }

  return {
    sessionId,
    alreadySaved,
    correctionsSaved: stored.length,
    cards: top.map((item) => item.correctedSentence),
    cardItemIds,
    weakSounds,
    failed,
  };
}
