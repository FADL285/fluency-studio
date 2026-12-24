import "server-only";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { correctionCard } from "@/lib/capture/capture-service";
import { getDb, schema } from "@/lib/db";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import type { DetectedWeakSound, RuleBasedSpeakingUpgrade } from "@/lib/speaking/analysis";
import { saveSpeakingSessionForUser } from "@/lib/speaking/store";
import type { SpeakingPersonaId } from "@/lib/speaking/types";
import { weakSoundKey, weakSoundName } from "@/lib/speaking/weak-sounds";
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
  /** True when this transcript was saved before: then nothing was written now. */
  alreadySaved: boolean;
  correctionsSaved: number;
  /** Corrected sentences that became review cards. */
  cards: string[];
  /** The cards' vault items, for the search index. */
  cardItemIds: string[];
  weakSounds: string[];
}

/** Each correction once, as its most serious report, without the ones that change nothing. */
function realCorrections(corrections: RuleBasedSpeakingUpgrade[]): RuleBasedSpeakingUpgrade[] {
  const bySentence = new Map<string, RuleBasedSpeakingUpgrade>();
  for (const item of corrections) {
    const key = normalizeLemma(item.correctedSentence);
    if (normalizeLemma(item.userSentence) === key) continue;
    const known = bySentence.get(key);
    if (!known || SEVERITY_ORDER[item.severity] < SEVERITY_ORDER[known.severity]) bySentence.set(key, item);
  }
  return [...bySentence.values()];
}

/**
 * Saves a speaking practice that took place in an assistant, as if it was held on the Speak
 * page. The session, its corrections, cards and weak sounds are saved together or not at all,
 * and the same transcript only once.
 */
export async function saveAssistantSession(
  userId: string,
  input: AssistantSessionInput,
): Promise<AssistantSessionResult> {
  const db = getDb();
  const { speakingSessions, userProfile } = schema;
  const sessionId = `assistant-${createHash("sha256").update(JSON.stringify([userId, input.transcript])).digest("hex")}`;
  const isSaved = async () =>
    (await db.select({ id: speakingSessions.id }).from(speakingSessions).where(eq(speakingSessions.id, sessionId))).length > 0;
  const savedBefore = { sessionId, alreadySaved: true, correctionsSaved: 0, cards: [], cardItemIds: [], weakSounds: [] };
  if (await isSaved()) return savedBefore;

  const corrections = realCorrections(input.corrections);
  const weakSounds = input.spoken ? input.weakSounds : [];
  const top = corrections
    .toSorted((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .slice(0, MAX_CARDS_PER_SESSION);
  const [profile] = await db
    .select({ accent: userProfile.preferredAccent })
    .from(userProfile)
    .where(eq(userProfile.userId, userId));
  try {
    const saved = await saveSpeakingSessionForUser({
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
      corrections,
      detectedWeakSounds: weakSounds,
      cards: top.map(correctionCard),
    });
    return {
      sessionId,
      alreadySaved: false,
      correctionsSaved: corrections.length,
      cards: top.map((item) => item.correctedSentence),
      cardItemIds: saved.cardItemIds,
      weakSounds: [
        ...new Map(
          weakSounds.map(({ phonemeOrPattern }) => [weakSoundKey(phonemeOrPattern), weakSoundName(phonemeOrPattern)]),
        ).values(),
      ],
    };
  } catch (error) {
    // The assistant sent the same call twice at once and the other one saved it.
    if (await isSaved()) return savedBefore;
    throw error;
  }
}
