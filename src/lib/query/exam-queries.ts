"use client";

import type { ExamDto, ExamSummaryDto, LevelTestDto } from "@/lib/exams/types";
import { fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";
import { useStudyQuery } from "./use-study-query";

export function useExamsQuery() {
  return useStudyQuery({
    queryKey: queryKeys.exams(),
    queryFn: ({ signal }) =>
      fetchJson<{ exams: ExamSummaryDto[]; levelTests: LevelTestDto[] }>("/api/exams", {
        signal,
        fallbackMessage: "Could not load your exams.",
      }),
  });
}

export function useExamQuery(examId: string) {
  return useStudyQuery({
    queryKey: queryKeys.exam(examId),
    queryFn: async ({ signal }) =>
      (
        await fetchJson<{ exam: ExamDto }>(`/api/exams/${encodeURIComponent(examId)}`, {
          signal,
          fallbackMessage: "Could not load this exam.",
        })
      ).exam,
  });
}
