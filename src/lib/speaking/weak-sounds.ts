import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { buildAiCacheKey, createRuntimeAiCacheStore } from "@/lib/ai/cache";
import { getDb, schema } from "@/lib/db";
import type { WeakSoundRecordDto } from "@/lib/speaking/types";

/**
 * The sounds a learner gets wrong: what each one is called, how errors are counted and how
 * mastery moves. Callers report only a sound somebody heard the learner get wrong. A guess from
 * the spelling of a sentence is a tip, not an error, and must not be reported here.
 */

interface KnownSound {
  /** The one name this sound is saved under. */
  name: string;
  /** Other names for it, as the AI and the pronunciation rules write them (lower case). */
  matches: RegExp;
  label: string;
  drillSentences: string[];
  /** Mastery to start estimating from when no saved value is found. */
  mastery: number;
  /** Set for the sounds every learner starts with as untried drills. */
  starter?: {
    exampleWord: string;
    tipAr: string;
    /** The error count older builds invented for this row; it is reset to zero. */
    madeUpCount: number;
  };
}

/** Matches `sound`, alone or against `other`. Against any third sound it is a different mistake. */
const contrast = (sound: string, other: string): RegExp =>
  new RegExp(`^(?!.*/(?!(?:${sound}|${other})/)[^/\\s]+/).*/${sound}/`);

/** The first match wins, so a name that mentions both "th" sounds is the voiceless one. */
const KNOWN_SOUNDS: KnownSound[] = [
  {
    name: "/θ/ vs /s/",
    matches: /θ|voiceless th/,
    label: "Voiceless TH (/θ/) vs /s/",
    drillSentences: [
      "I think we should rethink all three options before Thursday.",
      "Thanks for walking through everything so thoroughly.",
      "Nothing beats a thoughtful walkthrough on a tough problem.",
    ],
    mastery: 52,
    starter: {
      exampleWord: "think / three",
      tipAr:
        "طلع طرف لسانك خفيف بين سنانك وانفخ هوا من غير صوت عشان كلمات زي think و Thursday ما تقلبش S.",
      madeUpCount: 4,
    },
  },
  {
    name: "/p/ vs /b/",
    matches: new RegExp(`${contrast("pʰ?", "b").source}|aspirated p`),
    label: "Aspirated P (/pʰ/) vs /b/",
    drillSentences: [
      "Please prepare the deployment plan and put the paper on the desk.",
      "Our pipeline processes public payloads properly.",
      "People prefer predictable performance over flashy patches.",
    ],
    mastery: 48,
    starter: {
      exampleWord: "deploy / paper",
      tipAr:
        "اضغط شفايفك وطلّع دفعة هوا خفيفة قدام بقك مع حرف P في أول الكلمة أو المقاطع المشددة عشان ما يتسمعش B.",
      madeUpCount: 5,
    },
  },
  {
    name: "Schwa /ə/",
    matches: /schwa|\/ə\//,
    label: "Unstressed Schwa (/ə/)",
    drillSentences: [
      "Let's talk about another important developer problem tomorrow.",
      "The support system can confirm the common reason in a second.",
      "A professional communication plan makes everyone comfortable.",
    ],
    mastery: 61,
    starter: {
      exampleWord: "about / developer",
      tipAr:
        "في الإنجليزي الطبيعي، المقاطع غير المشددة بتسترخي لصوت شوا /ə/ خفيف وسريع بدل ما ننطق كل حرف متحرك بقوة.",
      madeUpCount: 3,
    },
  },
  {
    name: "Word Stress & Linking",
    matches: /stress|linking/,
    label: "Word Stress & Connected Linking",
    drillSentences: [
      "We need to figure it out before the rest of the team logs on.",
      "It's actually a comfortable setup once you get used to it.",
      "Let's pick it up right after we wrap up an early standup.",
    ],
    mastery: 58,
    starter: {
      exampleWord: "figure it out / comfortable",
      tipAr:
        "اربط نهاية الكلمة الساكنة ببداية الكلمة المتحركة في نفس النَفَس (figure‿it‿out) وركز التشديد على مقطع واحد أساسي.",
      madeUpCount: 3,
    },
  },
  {
    name: "/v/ vs /f/",
    matches: contrast("v", "f"),
    label: "Voiced Labiodental V (/v/) vs /f/",
    drillSentences: [
      "We verify every server invoice before we leave the office.",
      "Very few visitors noticed five subtle visual improvements.",
      "Review our valid environment variables on the live drive.",
    ],
    mastery: 55,
    starter: {
      exampleWord: "verify / server / leave",
      tipAr:
        "خلّي سنانك اللي فوق تلمس شفتك اللي تحت وهزّ أحبالك الصوتية في /v/ (زي verify و five) عشان ما تطلعش /f/ ناشفة.",
      madeUpCount: 3,
    },
  },
  {
    name: "/æ/ vs /e/",
    matches: contrast("æ", "[eɛ]"),
    label: "Open-Mid Front Vowel (/æ/) vs /e/",
    drillSentences: [
      "Dan plans to send back a compact crash track sample.",
      "Ten talented managers sat and chatted about exact test metrics.",
      "Check whether the patched badge matches every active tab.",
    ],
    mastery: 57,
    starter: {
      exampleWord: "bad / bed, man / men",
      tipAr:
        "افتح بقك لتحت شوية مع صوت /æ/ (زي bad و track) واسحبه بالعرض خفيف مع /e/ (زي bed و test) عشان الكلمتين ما يتلخبطوش.",
      madeUpCount: 2,
    },
  },
  {
    name: "/ð/ vs /z/",
    matches: /ð|voiced th/,
    label: "Voiced TH (/ð/) vs /z/",
    drillSentences: [
      "They gathered together with their mother and father.",
      "This is the other weather report that I mentioned.",
    ],
    mastery: 55,
  },
  {
    name: "American flap /ɾ/",
    matches: /ɾ|flap/,
    label: "American Flap T (/ɾ/)",
    drillSentences: [
      "I'd better get a bottle of water a little later.",
      "Put it on the waiting list and get back to me.",
    ],
    mastery: 55,
  },
  {
    name: "-ed ending",
    matches: /-ed\b/,
    label: "Past -ed Endings (/t/, /d/, /ɪd/)",
    drillSentences: [
      "We planned it, tested it and shipped it on Friday.",
      "She asked why they decided to change what worked.",
    ],
    mastery: 55,
  },
];

function findKnownSound(name: string): KnownSound | undefined {
  const lower = name.toLowerCase();
  return KNOWN_SOUNDS.find((sound) => sound.matches.test(lower));
}

/** The name a sound is saved and shown under. A sound this module does not know keeps its own. */
export function weakSoundName(reported: string): string {
  return findKnownSound(reported)?.name ?? reported.trim();
}

interface WeakSoundMetadataCache {
  label: string;
  masteryScore: number;
  drillSentences: string[];
}

function createStarterSounds() {
  return KNOWN_SOUNDS.flatMap((sound) =>
    sound.starter
      ? [{ ...sound.starter, phonemeOrPattern: sound.name, label: sound.label, drillSentences: sound.drillSentences }]
      : [],
  );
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

function mapWeaknessRowToDto(
  row: typeof schema.pronunciationWeaknesses.$inferSelect,
  meta: WeakSoundMetadataCache | null,
): WeakSoundRecordDto {
  const known = findKnownSound(row.phonemeOrPattern);
  const fallbackMastery = Math.max(
    20,
    Math.min(85, (known?.mastery ?? 58) - Math.max(0, row.errorCount - 1) * 4),
  );

  return {
    id: row.id,
    phonemeOrPattern: row.phonemeOrPattern,
    label: meta?.label ?? known?.label ?? row.phonemeOrPattern,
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
        : known?.drillSentences ?? [
            `Practice saying "${row.exampleWord}" slowly and clearly in a full sentence.`,
          ],
    lastPracticedAt: row.lastPracticedAt
      ? row.lastPracticedAt.toISOString()
      : null,
  };
}

/**
 * Returns tracked pronunciation weaknesses for a user.
 */
export async function getWeakSoundsForUser(
  userId: string,
): Promise<WeakSoundRecordDto[]> {
  const db = getDb();
  let rows = await db
    .select()
    .from(schema.pronunciationWeaknesses)
    .where(eq(schema.pronunciationWeaknesses.userId, userId))
    .orderBy(desc(schema.pronunciationWeaknesses.errorCount));

  // Real accounts start with the common Egyptian-learner sounds as untried
  // starter drills (0 errors). Only real hits from Voice Lab add errors, so the
  // coaching never claims mistakes the learner did not make.
  const seeds = createStarterSounds();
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
        row.errorCount === seed.madeUpCount &&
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
        // Another request may add the same starter sound at the same moment: keep theirs.
        const inserted = await db
          .insert(schema.pronunciationWeaknesses)
          .values({
            id: newId,
            userId,
            phonemeOrPattern: seed.phonemeOrPattern,
            exampleWord: seed.exampleWord,
            tipAr: seed.tipAr,
            errorCount: 0,
            lastPracticedAt: null,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: schema.pronunciationWeaknesses.id });
        if (inserted.length === 0) continue;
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
          id: `starter-${seed.phonemeOrPattern}`,
          phonemeOrPattern: seed.phonemeOrPattern,
          label: seed.label,
          exampleWord: seed.exampleWord,
          tipAr: seed.tipAr,
          drillSentences: seed.drillSentences,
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
 * Adds one error for each sound somebody heard the learner get wrong, and returns those sounds.
 * An error is not practice, so it lowers mastery and leaves the last practice date alone.
 */
export async function recordWeakSounds(
  userId: string,
  heard: { phonemeOrPattern: string; label?: string; exampleWord: string; tipAr: string }[],
): Promise<WeakSoundRecordDto[]> {
  if (heard.length === 0) return [];
  // One report can name the same sound twice.
  const byName = new Map(heard.map((sound) => [weakSoundName(sound.phonemeOrPattern).toLowerCase(), sound]));
  const before = new Map((await getWeakSoundsForUser(userId)).map((sound) => [sound.id, sound]));
  const pw = schema.pronunciationWeaknesses;
  const savedIds = new Set<string>();

  for (const sound of byName.values()) {
    const name = weakSoundName(sound.phonemeOrPattern);
    const newId = crypto.randomUUID();
    const now = new Date();
    // One statement, so two reports at the same moment both count and never make two rows.
    const [saved] = await getDb()
      .insert(pw)
      .values({
        id: newId,
        userId,
        phonemeOrPattern: name,
        exampleWord: sound.exampleWord,
        tipAr: sound.tipAr,
        errorCount: 1,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [pw.userId, pw.patternKey],
        set: {
          errorCount: sql`${pw.errorCount} + 1`,
          exampleWord: sound.exampleWord,
          tipAr: sound.tipAr,
          updatedAt: now,
        },
      })
      .returning({ id: pw.id });
    savedIds.add(saved.id);

    const known = before.get(saved.id);
    // Another request added this sound after the read above: leave its mastery to that request.
    if (!known && saved.id !== newId) continue;
    const untried = !known || (known.errorCount === 0 && known.lastPracticedAt === null);
    await setWeakSoundMeta(userId, saved.id, {
      label: known?.label ?? findKnownSound(name)?.label ?? sound.label ?? name,
      masteryScore: untried ? 45 : Math.max(10, known.masteryScore - 6),
      drillSentences: known?.drillSentences ??
        findKnownSound(name)?.drillSentences ?? [
          `Try saying "${sound.exampleWord}" clearly in a natural full sentence.`,
          `Practice linking "${sound.exampleWord}" smoothly with the words around it.`,
        ],
    });
  }

  return (await getWeakSoundsForUser(userId)).filter((sound) => savedIds.has(sound.id));
}

/**
 * Updates `lastPracticedAt` and increases `masteryScore` (bounded <= 100) after a drill attempt.
 */
function recordWeakSoundPractice(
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

/**
 * Records a completed pronunciation drill for a weak sound and updates mastery score & timestamp.
 */
export async function practiceWeakSoundForUser(
  userId: string,
  id: string,
  score: number,
): Promise<WeakSoundRecordDto[] | null> {
  const db = getDb();
  const current = await getWeakSoundsForUser(userId);
  // An unknown id (for example a copy merged away by migration 0003 while the page was open):
  // report it instead of a silent success, so the page keeps the attempt.
  if (!current.some((item) => item.id === id)) return null;
  const updated = recordWeakSoundPractice(current, id, score);
  const target = updated.find((item) => item.id === id);

  if (target) {
    const now = new Date();
    const saved = await db
      .update(schema.pronunciationWeaknesses)
      .set({
        lastPracticedAt: target.lastPracticedAt
          ? new Date(target.lastPracticedAt)
          : now,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.pronunciationWeaknesses.id, target.id),
          eq(schema.pronunciationWeaknesses.userId, userId),
        ),
      )
      .returning({ id: schema.pronunciationWeaknesses.id });
    // The row went away after the read above (for example merged by migration 0003).
    if (saved.length === 0) return null;

    await setWeakSoundMeta(userId, target.id, {
      label: target.label,
      masteryScore: target.masteryScore,
      drillSentences: target.drillSentences,
    });
  }

  return updated;
}
