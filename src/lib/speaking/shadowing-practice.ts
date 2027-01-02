import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { normalizeLemma } from "@/lib/fsrs/dedup";
import { maskTermInSentence } from "@/lib/fsrs/recall-prompts";
import { getMediaItemById, listMediaLibrary } from "@/lib/media/store";
import { getKnownLevel } from "@/lib/profile/known-level";
import type { DetectedWeakSound } from "@/lib/speaking/analysis";
import { getPracticePlan } from "@/lib/speaking/practice-plan";
import { SHADOWING_MODE } from "@/lib/speaking/types";
import { weakSoundKey, weakSoundName, weakSoundQueries } from "@/lib/speaking/weak-sounds";

/**
 * Shadowing held in an assistant: it says a line and the learner repeats it. The app picks the
 * lines and keeps how each one went, so the next set starts with what didn't come out right.
 */

/** Lines in one practice: about five minutes. */
const SET_SIZE = 8;
/** Lines that went wrong before, at the start of a set. */
const MAX_AGAIN = 3;
const MAX_MISTAKES = 2;
const MAX_MEDIA_CHOICES = 20;
/** The longest title a practice is saved under. */
export const MAX_TITLE_LENGTH = 200;
/** The longest line a practice can be saved with. */
export const MAX_LINE_LENGTH = 500;
/** Practices read to know how each line went last time: months of them, a few short rows each. */
const RECENT_PRACTICES = 200;

interface ShadowingLine {
  text: string;
  meaningAr: string | null;
  /** again: it didn't come out right last time. mistake: the right form of something they said wrong. */
  from: "again" | "mistake" | "lesson" | "struggling" | "recent" | "grammar" | "media";
}

interface ShadowingPlan {
  /** Tells two practices of the same lines apart when they are saved. */
  practiceId: string;
  /** What the lines come from, and the topic to save the practice under. */
  title: string;
  lines: ShadowingLine[];
  weakSounds: { sound: string; exampleWord: string; tipAr: string }[];
  /** Set for lines of one Media item, with how many of its lines came out right so far. */
  media: { id: string; title: string; totalLines: number; clearLines: number } | null;
  /** Other things to shadow, when the learner wants to choose. */
  mediaChoices: { mediaId: string; title: string; level: string; accent: string | null }[];
}

type LineResult = "clear" | "again";

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Something to say aloud: a sentence, not a single word, a link or a whole paragraph. An arrow marks
 * a note about a mistake (`Mistake: "…" → Better: "…"`), and nobody should repeat the mistake.
 */
function isSayable(text: string): boolean {
  const line = oneLine(text);
  const words = line.split(" ").length;
  return (
    words >= 3 &&
    words <= 30 &&
    line.length <= MAX_LINE_LENGTH &&
    !/→|https?:|www\./i.test(line)
  );
}

const LINE_LABEL: Record<LineResult, string> = { clear: "Clear", again: "Again" };

function toTranscript(lines: { text: string; result: LineResult }[]): string {
  return lines.map(({ text, result }) => `${LINE_LABEL[result]}: ${oneLine(text)}`).join("\n");
}

/** How each line went the last time it was practiced, the latest practice first. */
async function getLastResults(userId: string): Promise<Map<string, { text: string; result: LineResult }>> {
  const { speakingSessions } = schema;
  const practices = await getDb()
    .select({ transcript: speakingSessions.transcript })
    .from(speakingSessions)
    .where(and(eq(speakingSessions.userId, userId), eq(speakingSessions.mode, SHADOWING_MODE)))
    .orderBy(desc(speakingSessions.createdAt), desc(speakingSessions.id))
    .limit(RECENT_PRACTICES);
  const results = new Map<string, { text: string; result: LineResult }>();
  for (const { transcript } of practices) {
    for (const row of transcript.split("\n")) {
      const [, label, text] = /^(Clear|Again): (.+)$/.exec(row) ?? [];
      const key = text && normalizeLemma(text);
      if (key && !results.has(key)) results.set(key, { text, result: label === LINE_LABEL.clear ? "clear" : "again" });
    }
  }
  return results;
}

/** The lines to shadow now. Null when the Media item asked for doesn't exist or has no lines. */
export async function getShadowingPlan(
  userId: string,
  { mediaId, fromLine }: { mediaId?: string; fromLine?: number } = {},
): Promise<ShadowingPlan | null> {
  return mediaId ? planFromMedia(userId, mediaId, fromLine) : planFromStudy(userId);
}

async function planFromMedia(userId: string, mediaId: string, fromLine?: number): Promise<ShadowingPlan | null> {
  const [item, plan, last] = await Promise.all([
    getMediaItemById({ userId, id: mediaId }),
    getPracticePlan(userId),
    getLastResults(userId),
  ]);
  const segments = item?.segments.filter((segment) => isSayable(segment.textEn)) ?? [];
  if (!item || segments.length === 0) return null;
  // Carries on with the lines that haven't come out right yet, or starts over.
  const open = segments.filter(({ textEn }) => last.get(normalizeLemma(textEn))?.result !== "clear");
  const chosen = fromLine ? segments.slice(Math.min(fromLine, segments.length) - 1) : open.length > 0 ? open : segments;
  return {
    practiceId: crypto.randomUUID(),
    title: item.title.slice(0, MAX_TITLE_LENGTH).trim(),
    lines: chosen
      .slice(0, SET_SIZE)
      .map(({ textEn, translationAr }) => ({ text: oneLine(textEn), meaningAr: translationAr || null, from: "media" })),
    weakSounds: plan?.weakSounds ?? [],
    media: {
      id: item.id,
      title: item.title,
      totalLines: segments.length,
      clearLines: segments.length - open.length,
    },
    mediaChoices: [],
  };
}

async function planFromStudy(userId: string): Promise<ShadowingPlan> {
  const [plan, library, level, last] = await Promise.all([
    getPracticePlan(userId),
    listMediaLibrary({ userId }),
    getKnownLevel(userId),
    getLastResults(userId),
  ]);
  const { vocabItems } = schema;
  const words = plan?.words ?? [];
  const saved =
    words.length > 0
      ? await getDb()
          .select({ term: vocabItems.term, examples: vocabItems.examples, sourceContexts: vocabItems.sourceContexts })
          .from(vocabItems)
          .where(and(eq(vocabItems.userId, userId), inArray(vocabItems.term, words.map((word) => word.term))))
      : [];
  // The lesson's own sentence first: it is the one the learner knows.
  const sentences = new Map(
    saved.map((word) => [
      word.term,
      [
        ...word.sourceContexts.map(({ sentence }) => ({ text: sentence, meaningAr: null })),
        ...word.examples.map(({ sentenceEn, meaningAr }) => ({
          text: sentenceEn,
          // The example of a correction is the correction itself, with the grammar tip as its meaning.
          meaningAr: normalizeLemma(sentenceEn) === normalizeLemma(word.term) ? null : meaningAr || null,
        })),
      ].filter(({ text }) => isSayable(text) && maskTermInSentence(text, word.term) !== null),
    ]),
  );

  const mistakes = [...(plan?.secondRound?.corrections ?? []), ...(plan?.mistakes ?? [])].slice(0, MAX_MISTAKES);
  const playable = library.items.filter((item) => item.segments.some((segment) => isSayable(segment.textEn)));
  const byLevel = [
    ...playable.filter((item) => item.cefrLevel === level),
    ...playable.filter((item) => item.cefrLevel !== level),
  ];
  const candidates: ShadowingLine[] = [
    // The explanation of a mistake is not what the sentence means.
    ...mistakes.map(({ correctedSentence }) => ({ text: correctedSentence, meaningAr: null, from: "mistake" as const })),
    ...words.flatMap(({ term, reason }) =>
      (sentences.get(term) ?? []).slice(0, 1).map((sentence) => ({ ...sentence, from: reason })),
    ),
    ...(plan?.grammar ?? []).flatMap(({ example }) =>
      example ? [{ text: example, meaningAr: null, from: "grammar" as const }] : [],
    ),
    ...byLevel.flatMap((item) => item.segments).map(({ textEn, translationAr }) => ({
      text: textEn,
      meaningAr: translationAr || null,
      from: "media" as const,
    })),
  ];

  const byKey = new Map<string, ShadowingLine>();
  for (const line of candidates) {
    const key = normalizeLemma(line.text);
    if (isSayable(line.text) && !byKey.has(key)) byKey.set(key, { ...line, text: oneLine(line.text) });
  }
  const again = [...last]
    .filter(([, line]) => line.result === "again" && isSayable(line.text))
    .slice(0, MAX_AGAIN)
    .map(([key, { text }]) => ({ key, line: { text, meaningAr: byKey.get(key)?.meaningAr ?? null, from: "again" as const } }));
  const taken = new Set(again.map(({ key }) => key));
  const rest = [...byKey].filter(([key]) => !taken.has(key));
  const isClear = ([key]: [string, ShadowingLine]) => last.get(key)?.result === "clear";

  return {
    practiceId: crypto.randomUUID(),
    title: plan?.lesson ? `Shadowing: ${plan.lesson.title}`.slice(0, MAX_TITLE_LENGTH).trim() : "Shadowing",
    // Lines that already came out right wait behind the new ones.
    lines: [...again.map(({ line }) => line), ...[...rest.filter((row) => !isClear(row)), ...rest.filter(isClear)].map(([, line]) => line)].slice(
      0,
      SET_SIZE,
    ),
    weakSounds: plan?.weakSounds ?? [],
    media: null,
    mediaChoices: byLevel.slice(0, MAX_MEDIA_CHOICES).map((item) => ({
      mediaId: item.id,
      title: item.title,
      level: item.cefrLevel,
      accent: item.accent ?? null,
    })),
  };
}

export interface ShadowingPracticeInput {
  /** The plan's: a retry of the same save has the same one. */
  practiceId: string;
  title: string;
  lines: { text: string; result: LineResult }[];
  durationSec: number;
  summaryAr: string;
  /** Sounds the learner was heard getting wrong. */
  weakSounds: DetectedWeakSound[];
}

/**
 * Saves a shadowing practice with its weak sounds, together or not at all, and the same one only
 * once. Its minutes count as speaking, but it is no conversation: see SHADOWING_MODE.
 */
export async function saveShadowingPractice(
  userId: string,
  input: ShadowingPracticeInput,
): Promise<{ alreadySaved: boolean; clear: number; again: string[]; weakSounds: string[] }> {
  const db = getDb();
  const { speakingSessions, userProfile } = schema;
  // A sentence can come twice in one practice: how it went the last time counts.
  const lines = [...new Map(input.lines.map((line) => [normalizeLemma(line.text), line])).values()];
  const transcript = toTranscript(lines);
  // A retry matches by its line results: the assistant may word the summary, minutes or sounds
  // differently. Other lines or results of the same plan are more practice.
  const key = JSON.stringify([userId, input.practiceId, transcript]);
  const id = `shadowing-${createHash("sha256").update(key).digest("hex")}`;
  const isSaved = async () =>
    (await db.select({ id: speakingSessions.id }).from(speakingSessions).where(eq(speakingSessions.id, id))).length > 0;
  const result = {
    clear: lines.filter((line) => line.result === "clear").length,
    again: lines.filter((line) => line.result === "again").map((line) => oneLine(line.text)),
    weakSounds: [
      ...new Map(
        input.weakSounds.map(({ phonemeOrPattern }) => [weakSoundKey(phonemeOrPattern), weakSoundName(phonemeOrPattern)]),
      ).values(),
    ],
  };
  if (await isSaved()) return { ...result, alreadySaved: true };

  const [profile] = await db
    .select({ accent: userProfile.preferredAccent })
    .from(userProfile)
    .where(eq(userProfile.userId, userId));
  try {
    await db.batch([
      db.insert(speakingSessions).values({
        id,
        userId,
        topic: input.title,
        mode: SHADOWING_MODE,
        accent: profile?.accent ?? "US",
        transcript,
        durationSec: Math.max(1, Math.round(input.durationSec)),
        feedbackAr: input.summaryAr,
        createdAt: new Date(),
      }),
      ...weakSoundQueries(userId, input.weakSounds),
    ]);
  } catch (error) {
    // The assistant sent the same call twice at once and the other one saved it.
    if (await isSaved()) return { ...result, alreadySaved: true };
    throw error;
  }
  return { ...result, alreadySaved: false };
}
