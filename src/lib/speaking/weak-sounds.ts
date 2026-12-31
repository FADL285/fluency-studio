import "server-only";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type { SoundPair, WeakSoundRecordDto } from "@/lib/speaking/types";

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
  /** Common words the device voice reads differently. At least four, or none. */
  pairs?: SoundPair[];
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
    pairs: [
      ["think", "sink"], ["thank", "sank"], ["thick", "sick"], ["thumb", "some"],
      ["thing", "sing"], ["path", "pass"], ["mouth", "mouse"], ["worth", "worse"],
    ],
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
    pairs: [
      ["park", "bark"], ["pack", "back"], ["pig", "big"], ["pear", "bear"],
      ["pie", "buy"], ["pay", "bay"], ["cap", "cab"], ["rope", "robe"],
    ],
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
    pairs: [
      ["van", "fan"], ["vine", "fine"], ["very", "ferry"], ["view", "few"],
      ["save", "safe"], ["leave", "leaf"], ["prove", "proof"], ["vast", "fast"],
    ],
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
    pairs: [
      ["bad", "bed"], ["man", "men"], ["pan", "pen"], ["sat", "set"],
      ["bag", "beg"], ["had", "head"], ["dad", "dead"], ["sad", "said"],
    ],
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
    pairs: [
      ["then", "zen"], ["breathe", "breeze"], ["clothing", "closing"], ["seethe", "seize"],
    ],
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
    pairs: [
      ["walked", "walk"], ["worked", "work"], ["planned", "plan"], ["asked", "ask"],
      ["needed", "need"], ["wanted", "want"], ["called", "call"], ["started", "start"],
    ],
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

/** What makes two reports the same sound. */
export function weakSoundKey(reported: string): string {
  return weakSoundName(reported).toLowerCase();
}

function createStarterSounds() {
  return KNOWN_SOUNDS.flatMap((sound) =>
    sound.starter
      ? [{ ...sound.starter, phonemeOrPattern: sound.name, label: sound.label, pairs: sound.pairs ?? [], drillSentences: sound.drillSentences }]
      : [],
  );
}

function mapWeaknessRowToDto(
  row: typeof schema.pronunciationWeaknesses.$inferSelect,
): WeakSoundRecordDto {
  const known = findKnownSound(row.phonemeOrPattern);
  const fallbackMastery = Math.max(
    20,
    Math.min(85, (known?.mastery ?? 58) - Math.max(0, row.errorCount - 1) * 4),
  );

  return {
    id: row.id,
    phonemeOrPattern: row.phonemeOrPattern,
    label: known?.label ?? row.label ?? row.phonemeOrPattern,
    exampleWord: row.exampleWord,
    tipAr: row.tipAr,
    errorCount: row.errorCount,
    // An untried sound (no errors, never practiced) has no mastery yet.
    masteryScore:
      row.errorCount === 0 && row.lastPracticedAt === null
        ? 0
        : (row.masteryScore ?? fallbackMastery),
    pairs: known?.pairs ?? [],
    // The app has no sentences for a sound it does not know: the word itself is the drill.
    drillSentences: known?.drillSentences ?? [row.exampleWord],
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
  const missingSeeds = seeds
    .filter((seed) => !existingPatterns.has(seed.phonemeOrPattern.trim().toLowerCase()))
    // The order weakSoundQueries uses, so a report saved at the same moment can't deadlock with this.
    .sort((a, b) => (weakSoundKey(a.phonemeOrPattern) < weakSoundKey(b.phonemeOrPattern) ? -1 : 1));

  if (missingSeeds.length > 0 || untouchedSeedRows.length > 0) {
    const now = new Date();
    try {
      for (const row of untouchedSeedRows) {
        // Re-check count and updatedAt in the write so a hit logged meanwhile is kept.
        await db
          .update(schema.pronunciationWeaknesses)
          .set({ errorCount: 0, lastPracticedAt: null, updatedAt: now })
          .where(
            and(
              eq(schema.pronunciationWeaknesses.id, row.id),
              eq(schema.pronunciationWeaknesses.errorCount, row.errorCount),
              eq(schema.pronunciationWeaknesses.updatedAt, row.updatedAt),
            ),
          );
      }
      if (missingSeeds.length > 0) {
        // Another request may add the same starter sound at the same moment: keep theirs.
        await db
          .insert(schema.pronunciationWeaknesses)
          .values(
            missingSeeds.map((seed) => ({
              id: crypto.randomUUID(),
              userId,
              phonemeOrPattern: seed.phonemeOrPattern,
              exampleWord: seed.exampleWord,
              tipAr: seed.tipAr,
              errorCount: 0,
              createdAt: now,
              updatedAt: now,
            })),
          )
          .onConflictDoNothing();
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
          pairs: seed.pairs,
          drillSentences: seed.drillSentences,
          errorCount: 0,
          masteryScore: 0,
          lastPracticedAt: null,
        }));
      }
    }
  }

  return rows.map(mapWeaknessRowToDto);
}

/** Where mastery starts the first time a learner gets a sound wrong. */
const FIRST_ERROR_MASTERY = 45;

type HeardSound = { phonemeOrPattern: string; label?: string; exampleWord: string; tipAr: string };

/**
 * One query per sound somebody heard the learner get wrong, each adding one error. Run them in
 * a batch, with what they belong to if it must not be saved without them. `onlyIf` is checked
 * as each query runs, and a query it rules out counts nothing.
 */
export function weakSoundQueries(userId: string, heard: HeardSound[], onlyIf: SQL = sql`true`) {
  // One report can name the same sound twice.
  const byName = new Map(heard.map((sound) => [weakSoundKey(sound.phonemeOrPattern), sound]));
  const pw = schema.pronunciationWeaknesses;
  const now = new Date();
  const savedAt = sql`${now.toISOString()}::timestamp`;

  // Sorted, so two reports at the same moment lock their rows in the same order.
  return [...byName].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, sound]) =>
    // One statement, so two reports at the same moment both count and never make two rows.
    getDb()
      .insert(pw)
      // The table's own column order, without the generated pattern_key.
      .select(sql`select
        ${crypto.randomUUID()}::text, ${userId}::text, ${weakSoundName(sound.phonemeOrPattern)}::text,
        ${sound.exampleWord}::text, ${sound.tipAr}::text, ${sound.label ?? null}::text,
        ${FIRST_ERROR_MASTERY}::integer, 1, null::timestamp, ${savedAt}, ${savedAt}
        where ${onlyIf}`)
      .onConflictDoUpdate({
        target: [pw.userId, pw.patternKey],
        set: {
          errorCount: sql`${pw.errorCount} + 1`,
          // A row without a saved mastery keeps none: the estimate drops with the error count.
          masteryScore: sql`case
            when ${pw.errorCount} = 0 and ${pw.lastPracticedAt} is null then ${FIRST_ERROR_MASTERY}::integer
            when ${pw.masteryScore} is not null then greatest(10, ${pw.masteryScore} - 6)
          end`,
          exampleWord: sound.exampleWord,
          tipAr: sound.tipAr,
          updatedAt: now,
        },
      }),
  );
}

/** The learner's saved rows for these sounds. */
export async function findWeakSounds(userId: string, heard: HeardSound[]): Promise<WeakSoundRecordDto[]> {
  if (heard.length === 0) return [];
  const names = new Set(heard.map((sound) => weakSoundKey(sound.phonemeOrPattern)));
  return (await getWeakSoundsForUser(userId)).filter((sound) => names.has(sound.phonemeOrPattern.trim().toLowerCase()));
}

/**
 * Adds one error for each sound somebody heard the learner get wrong, and returns those sounds.
 * An error is not practice, so it lowers mastery and leaves the last practice date alone.
 */
export async function recordWeakSounds(userId: string, heard: HeardSound[]): Promise<WeakSoundRecordDto[]> {
  const [first, ...rest] = weakSoundQueries(userId, heard);
  if (!first) return [];
  await getDb().batch([first, ...rest]);
  return findWeakSounds(userId, heard);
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
 *
 * A try is sent again when its answer got lost, and it may have been saved the first time. For
 * that, `retryAfter` is the last practice date the learner's page knew (null for none): a newer
 * date in the database means the try already counted, and nothing changes.
 */
export async function practiceWeakSoundForUser(
  userId: string,
  id: string,
  score: number,
  retryAfter?: string | null,
): Promise<WeakSoundRecordDto[] | null> {
  const db = getDb();
  const current = await getWeakSoundsForUser(userId);
  // An unknown id (for example a copy merged away by migration 0003 while the page was open):
  // report it instead of a silent success, so the page keeps the attempt.
  const before = current.find((item) => item.id === id);
  if (!before) return null;
  if (retryAfter !== undefined && before.lastPracticedAt !== retryAfter) return current;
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
        masteryScore: target.masteryScore,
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
  }

  return updated;
}
