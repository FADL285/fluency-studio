import "server-only";
import { and, eq } from "drizzle-orm";
import type {
  BusinessWritingPrompt,
  CurriculumUnitDto,
  LearningTrackId,
} from "@/lib/curriculum/types";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import {
  ALL_SEED_UNITS,
  BUSINESS_WRITING_PROMPTS,
} from "@/lib/db/seed-data";
import type { CefrLevel } from "@/lib/types/domain";

export type CurriculumStatus = "not_started" | "in_progress" | "completed";

interface CurriculumProgressRecord {
  unitId: string;
  status: CurriculumStatus;
  percentComplete: number;
  quizScore: number | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface CurriculumLevelSummary {
  cefrLevel: CefrLevel;
  totalUnits: number;
  completedUnits: number;
  inProgressUnits: number;
  percentComplete: number;
}

const CEFR_LEVELS: CefrLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
const TRACK_SORT_ORDER: Record<LearningTrackId, number> = {
  general: 0,
  business_tech: 1,
  slang: 2,
};

const globalForCurriculum = globalThis as typeof globalThis & {
  __fluencyStudioCurriculumStore?: Map<
    string,
    Map<string, CurriculumProgressRecord>
  >;
};

function getGlobalStore(): Map<string, Map<string, CurriculumProgressRecord>> {
  if (!globalForCurriculum.__fluencyStudioCurriculumStore) {
    globalForCurriculum.__fluencyStudioCurriculumStore = new Map();
  }
  return globalForCurriculum.__fluencyStudioCurriculumStore;
}

function getUserDemoProgressMap(
  userId: string,
): Map<string, CurriculumProgressRecord> {
  const store = getGlobalStore();
  let userMap = store.get(userId);
  if (!userMap) {
    const nowIso = new Date().toISOString();
    userMap = new Map<string, CurriculumProgressRecord>([
      [
        "gen-a1-1",
        {
          unitId: "gen-a1-1",
          status: "completed",
          percentComplete: 100,
          quizScore: 100,
          completedAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      [
        "gen-a1-2",
        {
          unitId: "gen-a1-2",
          status: "in_progress",
          percentComplete: 45,
          quizScore: null,
          completedAt: null,
          updatedAt: nowIso,
        },
      ],
    ]);
    store.set(userId, userMap);
  }
  return userMap;
}

function normalizeStatus(raw: string): CurriculumStatus {
  if (raw === "completed" || raw === "in_progress") {
    return raw;
  }
  return "not_started";
}

function findSeedUnit(unitIdOrSlug: string): CurriculumUnitDto | null {
  const target = unitIdOrSlug.trim();
  if (!target) return null;
  return (
    ALL_SEED_UNITS.find(
      (unit) => unit.id === target || unit.slug === target,
    ) ?? null
  );
}

function attachProgress(
  unit: CurriculumUnitDto,
  progress?: CurriculumProgressRecord,
): CurriculumUnitDto {
  if (!progress) {
    return {
      ...unit,
      status: "not_started",
      percentComplete: 0,
      quizScore: null,
    };
  }
  return {
    ...unit,
    status: progress.status,
    percentComplete: progress.percentComplete,
    quizScore: progress.quizScore,
  };
}

function buildSummaryByLevel(
  units: CurriculumUnitDto[],
): CurriculumLevelSummary[] {
  return CEFR_LEVELS.map((cefrLevel) => {
    const levelUnits = units.filter((u) => u.cefrLevel === cefrLevel);
    const totalUnits = levelUnits.length;
    const completedUnits = levelUnits.filter(
      (u) => u.status === "completed",
    ).length;
    const inProgressUnits = levelUnits.filter(
      (u) => u.status === "in_progress",
    ).length;
    const percentComplete =
      totalUnits > 0
        ? Math.round(
            levelUnits.reduce(
              (acc, unit) => acc + (unit.percentComplete ?? 0),
              0,
            ) / totalUnits,
          )
        : 0;

    return {
      cefrLevel,
      totalUnits,
      completedUnits,
      inProgressUnits,
      percentComplete,
    };
  });
}

async function loadProgressMapForUser(
  userId: string,
): Promise<Map<string, CurriculumProgressRecord>> {
  if (!isDatabaseConfigured()) {
    return getUserDemoProgressMap(userId);
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.curriculumProgress)
    .where(eq(schema.curriculumProgress.userId, userId));

  const memoryCache = getGlobalStore().get(userId);
  const progressMap = new Map<string, CurriculumProgressRecord>();

  for (const row of rows) {
    const status = normalizeStatus(row.status);
    const cachedScore = memoryCache?.get(row.unitId)?.quizScore ?? null;
    progressMap.set(row.unitId, {
      unitId: row.unitId,
      status,
      percentComplete: row.percentComplete,
      quizScore:
        cachedScore ?? (status === "completed" ? row.percentComplete : null),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
    });
  }

  return progressMap;
}

/**
 * Lists seeded curriculum units enriched with per-user progress and level summaries.
 */
export async function listCurriculumUnitsForUser(params: {
  userId: string;
  track?: LearningTrackId;
  cefrLevel?: CefrLevel;
}): Promise<{
  units: CurriculumUnitDto[];
  writingPrompts: BusinessWritingPrompt[];
  summaryByLevel: CurriculumLevelSummary[];
}> {
  const progressMap = await loadProgressMapForUser(params.userId);

  const sortedAll = [...ALL_SEED_UNITS].sort((a, b) => {
    const trackDiff = TRACK_SORT_ORDER[a.track] - TRACK_SORT_ORDER[b.track];
    if (trackDiff !== 0) return trackDiff;
    const cefrDiff =
      CEFR_LEVELS.indexOf(a.cefrLevel) - CEFR_LEVELS.indexOf(b.cefrLevel);
    if (cefrDiff !== 0) return cefrDiff;
    return a.orderIndex - b.orderIndex;
  });

  const enrichedAll = sortedAll.map((unit) =>
    attachProgress(unit, progressMap.get(unit.id)),
  );

  const trackScoped = params.track
    ? enrichedAll.filter((unit) => unit.track === params.track)
    : enrichedAll;

  const summarySource = params.track
    ? trackScoped
    : enrichedAll.filter((unit) => unit.track === "general");

  const summaryByLevel = buildSummaryByLevel(summarySource);

  const filteredUnits = params.cefrLevel
    ? trackScoped.filter((unit) => unit.cefrLevel === params.cefrLevel)
    : trackScoped;

  return {
    units: filteredUnits,
    writingPrompts: BUSINESS_WRITING_PROMPTS,
    summaryByLevel,
  };
}

/**
 * Loads a single curriculum unit by ID or slug along with the user's progress.
 */
export async function getCurriculumUnitForUser(params: {
  userId: string;
  unitId: string;
}): Promise<CurriculumUnitDto | null> {
  const seedUnit = findSeedUnit(params.unitId);
  if (!seedUnit) {
    return null;
  }

  const progressMap = await loadProgressMapForUser(params.userId);
  return attachProgress(seedUnit, progressMap.get(seedUnit.id));
}

/**
 * Updates progress or records mastery quiz completion for a unit in Demo Mode or Neon Postgres.
 */
export async function updateCurriculumProgressForUser(params: {
  userId: string;
  unitId: string;
  status?: CurriculumStatus;
  quizScore?: number | null;
  percentComplete?: number;
}): Promise<CurriculumUnitDto | null> {
  const seedUnit = findSeedUnit(params.unitId);
  if (!seedUnit) {
    return null;
  }

  const now = new Date();
  const nowIso = now.toISOString();

  const normalizedScore =
    typeof params.quizScore === "number" && Number.isFinite(params.quizScore)
      ? Math.max(0, Math.min(100, Math.round(params.quizScore)))
      : null;

  const resolvedStatus: CurriculumStatus =
    seedUnit.quiz.length > 0
      ? normalizedScore !== null
        ? normalizedScore >= 60
          ? "completed"
          : "in_progress"
        : params.status === "not_started"
          ? "not_started"
          : "in_progress"
      : params.status ??
        (normalizedScore !== null
          ? normalizedScore >= 60
            ? "completed"
            : "in_progress"
          : "in_progress");

  const resolvedPercent =
    resolvedStatus === "completed"
      ? 100
      : resolvedStatus === "not_started"
        ? 0
        : Math.max(
            15,
            Math.min(
              95,
              params.percentComplete ?? normalizedScore ?? 50,
            ),
          );

  const completedAtIso = resolvedStatus === "completed" ? nowIso : null;

  const nextRecord: CurriculumProgressRecord = {
    unitId: seedUnit.id,
    status: resolvedStatus,
    percentComplete: resolvedPercent,
    quizScore: normalizedScore,
    completedAt: completedAtIso,
    updatedAt: nowIso,
  };

  if (!isDatabaseConfigured()) {
    const userMap = getUserDemoProgressMap(params.userId);
    userMap.set(seedUnit.id, nextRecord);
    return attachProgress(seedUnit, nextRecord);
  }

  const db = getDb();

  // Ensure the curriculum unit exists in curriculum_units before inserting FK-linked progress.
  await db
    .insert(schema.curriculumUnits)
    .values({
      id: seedUnit.id,
      slug: seedUnit.slug,
      title: seedUnit.title,
      descriptionAr: seedUnit.descriptionAr,
      cefrLevel: seedUnit.cefrLevel,
      orderIndex: seedUnit.orderIndex,
      objectives: [seedUnit.track, seedUnit.grammarFocus, seedUnit.ipaFocus],
      vocabIds: seedUnit.vocab.map((item) => item.term),
      grammarIds: seedUnit.quiz.map((item) => item.id),
    })
    .onConflictDoNothing({ target: schema.curriculumUnits.id });

  const [existing] = await db
    .select()
    .from(schema.curriculumProgress)
    .where(
      and(
        eq(schema.curriculumProgress.userId, params.userId),
        eq(schema.curriculumProgress.unitId, seedUnit.id),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(schema.curriculumProgress)
      .set({
        status: resolvedStatus,
        percentComplete: resolvedPercent,
        completedAt: resolvedStatus === "completed" ? now : null,
        updatedAt: now,
      })
      .where(eq(schema.curriculumProgress.id, existing.id));
  } else {
    await db.insert(schema.curriculumProgress).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      unitId: seedUnit.id,
      status: resolvedStatus,
      percentComplete: resolvedPercent,
      completedAt: resolvedStatus === "completed" ? now : null,
      updatedAt: now,
    });
  }

  // Keep per-process quizScore memoized for immediate UI display.
  const store = getGlobalStore();
  let userMap = store.get(params.userId);
  if (!userMap) {
    userMap = new Map();
    store.set(params.userId, userMap);
  }
  userMap.set(seedUnit.id, nextRecord);

  return attachProgress(seedUnit, nextRecord);
}
