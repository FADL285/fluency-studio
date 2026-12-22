import * as React from "react";
import { toast } from "sonner";
import type { BenchmarkDueStatus } from "@/lib/ielts/scoring";
import type { BenchmarkQuestionSetDto } from "@/lib/ielts/content";
import type { BenchmarkTestDto, EfSetMappingResult } from "@/lib/ielts/types";
import type { IeltsShared } from "@/features/ielts/suite-types";


/** Placement and EF SET state: timed benchmark exam and certificate import. */
export function usePlacement(shared: IeltsShared) {
  const { loadAll, refreshSession, setBenchmarksData } = shared;
  // Tab 3: Placement & EF SET state
  const [activeExamSet, setActiveExamSet] =
    React.useState<BenchmarkQuestionSetDto | null>(null);
  const [examAnswers, setExamAnswers] = React.useState<Record<string, number>>(
    {},
  );
  const [examWritingSample, setExamWritingSample] = React.useState("");
  const [examTimerSec, setExamTimerSec] = React.useState(0);
  const [submittingExam, setSubmittingExam] = React.useState(false);
  const [examOutcome, setExamOutcome] = React.useState<{
    benchmark: BenchmarkTestDto;
    mapping: EfSetMappingResult;
    breakdown: {
      correctCount: number;
      totalQuestions: number;
      weakAreas: string[];
      skillScores: Record<string, number>;
    };
  } | null>(null);

  const [importUrl, setImportUrl] = React.useState("");
  const [importNotes, setImportNotes] = React.useState("");
  const [importFileBase64, setImportFileBase64] = React.useState<string>("");
  const [importFileMime, setImportFileMime] = React.useState<string>("");
  const [importFileName, setImportFileName] = React.useState<string>("");
  const [importingResult, setImportingResult] = React.useState(false);
  const [importNoteAr, setImportNoteAr] = React.useState<string | null>(null);

  // Exam countdown interval
  React.useEffect(() => {
    if (!activeExamSet || examTimerSec <= 0) return;
    const id = setInterval(() => {
      setExamTimerSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [activeExamSet, examTimerSec]);

  // Placement & EF SET handlers
  const handleStartExam = (set: BenchmarkQuestionSetDto) => {
    setActiveExamSet(set);
    setExamAnswers({});
    setExamWritingSample("");
    setExamTimerSec(set.durationMinutes * 60);
    setExamOutcome(null);
  };

  const handleSubmitExam = async () => {
    if (!activeExamSet) return;
    setSubmittingExam(true);
    try {
      const response = await fetch("/api/benchmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: activeExamSet.mode,
          answers: examAnswers,
          writingSample: examWritingSample.trim() || undefined,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | {
            benchmark: BenchmarkTestDto;
            mapping: EfSetMappingResult;
            breakdown: {
              correctCount: number;
              totalQuestions: number;
              weakAreas: string[];
              skillScores: Record<string, number>;
            };
            dueInfo: BenchmarkDueStatus;
            error?: string;
          }
        | null;

      if (!response.ok || !body?.benchmark) {
        toast.error(body?.error || "Could not score benchmark test.");
        return;
      }

      setExamOutcome({
        benchmark: body.benchmark,
        mapping: body.mapping,
        breakdown: body.breakdown,
      });
      setActiveExamSet(null);
      setBenchmarksData((prev) =>
        prev
          ? {
              ...prev,
              benchmarks: [...prev.benchmarks, body.benchmark],
              dueInfo: body.dueInfo,
            }
          : prev,
      );
      toast.success(
        `Benchmark saved: ${body.benchmark.overallScore100}/100 (${body.benchmark.cefrLevel})`,
      );
      void loadAll();
      void refreshSession();
    } catch {
      toast.error("Network error while submitting benchmark.");
    } finally {
      setSubmittingExam(false);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setImportFileMime(file.type || "image/png");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImportFileBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImportExternal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!importUrl.trim() && !importFileBase64) {
      toast.error("Paste an EF SET certificate URL or select a screenshot/PDF.");
      return;
    }

    setImportingResult(true);
    setImportNoteAr(null);
    try {
      const response = await fetch("/api/benchmarks/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          certificateUrl: importUrl.trim() || undefined,
          fileBase64: importFileBase64 || undefined,
          mimeType: importFileMime || undefined,
          fileName: importFileName || undefined,
          manualNotes: importNotes.trim() || undefined,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | {
            benchmark: BenchmarkTestDto;
            extractionNoteAr: string;
            dueInfo: BenchmarkDueStatus;
            error?: string;
          }
        | null;

      if (!response.ok || !body?.benchmark) {
        toast.error(body?.error || "Could not import certificate.");
        return;
      }

      setBenchmarksData((prev) =>
        prev
          ? {
              ...prev,
              benchmarks: [...prev.benchmarks, body.benchmark],
              dueInfo: body.dueInfo,
            }
          : prev,
      );
      setImportNoteAr(body.extractionNoteAr);
      setImportUrl("");
      setImportNotes("");
      setImportFileBase64("");
      setImportFileName("");
      toast.success(
        `Imported ${body.benchmark.title} (${body.benchmark.cefrLevel})`,
      );
      void loadAll();
      void refreshSession();
    } catch {
      toast.error("Network error while importing external result.");
    } finally {
      setImportingResult(false);
    }
  };

  return {
    activeExamSet,
    setActiveExamSet,
    examAnswers,
    setExamAnswers,
    examWritingSample,
    setExamWritingSample,
    examTimerSec,
    setExamTimerSec,
    submittingExam,
    setSubmittingExam,
    examOutcome,
    setExamOutcome,
    importUrl,
    setImportUrl,
    importNotes,
    setImportNotes,
    importFileBase64,
    setImportFileBase64,
    importFileMime,
    setImportFileMime,
    importFileName,
    setImportFileName,
    importingResult,
    setImportingResult,
    importNoteAr,
    setImportNoteAr,
    handleStartExam,
    handleSubmitExam,
    handleFileChange,
    handleImportExternal,
  };
}

export type Placement = ReturnType<typeof usePlacement>;
