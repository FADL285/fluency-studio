import type { CurriculumUnitDto } from "@/lib/curriculum/types";
import { CEFR_LEVELS } from "@/lib/levels";
import type { CefrLevel } from "@/lib/types/domain";

export interface PathLesson {
  unitId: string;
  title: string;
  cefrLevel: CefrLevel;
}

/** The first unfinished lesson of the A1–C2 path at `level` or above, or null when there is none left. */
export function nextPathLesson(
  units: readonly Pick<CurriculumUnitDto, "id" | "title" | "track" | "cefrLevel" | "orderIndex">[],
  level: CefrLevel,
  finishedIds: ReadonlySet<string>,
): PathLesson | null {
  const rank = (unit: { cefrLevel: CefrLevel }) => CEFR_LEVELS.indexOf(unit.cefrLevel);
  const [next] = units
    .filter((unit) => unit.track === "general" && rank(unit) >= CEFR_LEVELS.indexOf(level) && !finishedIds.has(unit.id))
    .sort((a, b) => rank(a) - rank(b) || a.orderIndex - b.orderIndex);
  return next ? { unitId: next.id, title: next.title, cefrLevel: next.cefrLevel } : null;
}
