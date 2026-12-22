import * as React from "react";
import { toast } from "sonner";
import type { BandEstimatorDto } from "@/lib/ielts/types";
import type {
  IeltsAttemptDto,
  IeltsWritingGradingResult,
  WeaknessInsightDto,
} from "@/lib/ielts/types";
import type { IeltsTrack } from "@/lib/types/domain";
import type { IeltsShared } from "@/features/ielts/suite-types";
import { countWords } from "@/features/ielts/suite-types";

/** Writing Studio state: prompt choice, timed essay and its grading. */
export function useWritingStudio(shared: IeltsShared) {
  const { ieltsData, refreshSession, setIeltsData, setTrack, track } = shared;
  // Tab 1: Writing Studio state

  const [writingSection, setWritingSection] = React.useState<
    "writing_t1" | "writing_t2"
  >("writing_t1");
  const [letterToneFilter, setLetterToneFilter] = React.useState<
    "all" | "formal" | "semi_formal" | "informal"
  >("all");
  const [selectedPromptId, setSelectedPromptId] = React.useState<string>("");
  const [essayText, setEssayText] = React.useState("");
  const [writingTimerSec, setWritingTimerSec] = React.useState(20 * 60);
  const [writingTimerRunning, setWritingTimerRunning] = React.useState(false);
  const [gradingWriting, setGradingWriting] = React.useState(false);
  const [writingResult, setWritingResult] =
    React.useState<IeltsWritingGradingResult | null>(null);

  // Writing countdown interval
  React.useEffect(() => {
    if (!writingTimerRunning) return;
    const id = setInterval(() => {
      setWritingTimerSec((prev) => {
        if (prev <= 1) {
          setWritingTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [writingTimerRunning]);

  // Filtered Writing prompts
  const availableWritingPrompts = React.useMemo(() => {
    const all = ieltsData?.prompts.writing ?? [];
    return all.filter((p) => {
      if (p.section !== writingSection) return false;
      if (writingSection === "writing_t1" && p.track !== track) return false;
      if (
        track === "general" &&
        writingSection === "writing_t1" &&
        letterToneFilter !== "all"
      ) {
        return p.letterTone === letterToneFilter;
      }
      return true;
    });
  }, [ieltsData, writingSection, track, letterToneFilter]);

  const activeWritingPrompt = React.useMemo(() => {
    return (
      availableWritingPrompts.find((p) => p.id === selectedPromptId) ??
      availableWritingPrompts[0] ??
      null
    );
  }, [availableWritingPrompts, selectedPromptId]);

  const handleTrackSwitch = (isAcademic: boolean) => {
    const nextTrack: IeltsTrack = isAcademic ? "academic" : "general";
    setTrack(nextTrack);
    setWritingResult(null);
  };

  const handleWritingSectionChange = (section: "writing_t1" | "writing_t2") => {
    setWritingSection(section);
    setWritingTimerRunning(false);
    setWritingTimerSec(section === "writing_t1" ? 20 * 60 : 40 * 60);
    setWritingResult(null);
  };

  const handleGradeWriting = async () => {
    if (!activeWritingPrompt) return;
    if (essayText.trim().length < 20) {
      toast.error("Write at least a few sentences before requesting IELTS grading.");
      return;
    }

    setGradingWriting(true);
    try {
      const response = await fetch("/api/ielts/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section: writingSection,
          track,
          prompt: activeWritingPrompt.prompt,
          response: essayText,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | {
            grading: IeltsWritingGradingResult;
            attempt: IeltsAttemptDto;
            bandEstimator: BandEstimatorDto;
            topGaps: WeaknessInsightDto[];
            error?: string;
          }
        | null;

      if (!response.ok || !body?.grading) {
        toast.error(body?.error || "Could not grade writing response.");
        return;
      }

      setWritingResult(body.grading);
      setIeltsData((prev) =>
        prev
          ? {
              ...prev,
              attempts: [body.attempt, ...prev.attempts],
              bandEstimator: body.bandEstimator,
              topGaps: body.topGaps,
            }
          : prev,
      );
      toast.success(
        `Graded! Overall Band ${body.grading.overallBand.toFixed(1)}`,
      );
      void refreshSession();
    } catch {
      toast.error("Network error while grading IELTS Writing.");
    } finally {
      setGradingWriting(false);
    }
  };

  const essayWords = countWords(essayText);

  return {
    writingSection,
    setWritingSection,
    letterToneFilter,
    setLetterToneFilter,
    selectedPromptId,
    setSelectedPromptId,
    essayText,
    setEssayText,
    writingTimerSec,
    setWritingTimerSec,
    writingTimerRunning,
    setWritingTimerRunning,
    gradingWriting,
    setGradingWriting,
    writingResult,
    setWritingResult,
    availableWritingPrompts,
    activeWritingPrompt,
    handleTrackSwitch,
    handleWritingSectionChange,
    handleGradeWriting,
    essayWords,
  };
}

export type WritingStudio = ReturnType<typeof useWritingStudio>;
