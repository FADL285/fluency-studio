"use client";

import type { BusinessWritingPrompt, CurriculumUnitDto, LearningTrackId } from "@/lib/curriculum/types";
import { fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";
import { useStudyQuery } from "./use-study-query";

interface CurriculumResponse {
  units?: CurriculumUnitDto[];
  writingPrompts?: BusinessWritingPrompt[];
}

/** One Learn track. Cached, so Back from a lesson finds the list, and the place in it, still there. */
export function useCurriculum(track: LearningTrackId) {
  return useStudyQuery({
    queryKey: queryKeys.curriculum(track),
    queryFn: ({ signal }) =>
      fetchJson<CurriculumResponse>(`/api/curriculum?track=${track}`, {
        signal,
        fallbackMessage: "Could not load the lessons.",
      }),
  });
}
