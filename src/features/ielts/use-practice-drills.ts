import * as React from "react";
import { toast } from "sonner";
import type { BandEstimatorDto } from "@/lib/ielts/types";
import type { IeltsAttemptDto, WeaknessInsightDto } from "@/lib/ielts/types";
import type { IeltsShared } from "@/features/ielts/suite-types";
import {
  BrowserSpeechRecognitionLike,
  DrillGradeResult,
  SpeakingGradeResult,
  SpeechRecognitionCtor,
} from "@/features/ielts/suite-types";

/** Speaking mock (with browser dictation) and reading/listening drill state. */
export function usePracticeDrills(shared: IeltsShared) {
  const { ieltsData, refreshSession, setIeltsData, track } = shared;
  // Tab 2: Speaking Mock & Reading/Listening Drills state
  const [practiceSubMode, setPracticeSubMode] = React.useState<
    "speaking" | "reading" | "listening"
  >("speaking");
  const [selectedSpeakingId, setSelectedSpeakingId] =
    React.useState<string>("sp-part2-skill");
  const [speakingText, setSpeakingText] = React.useState("");
  const [speakingTimerMode, setSpeakingTimerMode] = React.useState<
    "idle" | "prep" | "speech"
  >("idle");
  const [speakingTimerSec, setSpeakingTimerSec] = React.useState(60);
  const [isRecordingMic, setIsRecordingMic] = React.useState(false);
  const recognitionRef = React.useRef<BrowserSpeechRecognitionLike | null>(null);
  const [gradingSpeaking, setGradingSpeaking] = React.useState(false);
  const [speakingResult, setSpeakingResult] =
    React.useState<SpeakingGradeResult | null>(null);

  const [selectedReadingId, setSelectedReadingId] = React.useState(
    "read-async-engineering",
  );
  const [readingAnswers, setReadingAnswers] = React.useState<
    Record<string, string>
  >({});
  const [gradingReading, setGradingReading] = React.useState(false);
  const [readingResult, setReadingResult] =
    React.useState<DrillGradeResult | null>(null);

  const [selectedListeningId, setSelectedListeningId] = React.useState(
    "list-library-membership",
  );
  const [listeningAnswers, setListeningAnswers] = React.useState<
    Record<string, string>
  >({});
  const [revealListeningScript, setRevealListeningScript] =
    React.useState(false);
  const [gradingListening, setGradingListening] = React.useState(false);
  const [listeningResult, setListeningResult] =
    React.useState<DrillGradeResult | null>(null);

  // Speaking prep/speech countdown interval
  React.useEffect(() => {
    if (speakingTimerMode === "idle") return;
    const id = setInterval(() => {
      setSpeakingTimerSec((prev) => {
        if (prev <= 1) {
          setSpeakingTimerMode("idle");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [speakingTimerMode]);

  React.useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  // Speaking Mock handlers
  const activeSpeakingPrompt = React.useMemo(() => {
    const list = ieltsData?.prompts.speaking ?? [];
    return list.find((p) => p.id === selectedSpeakingId) ?? list[0] ?? null;
  }, [ieltsData, selectedSpeakingId]);

  const toggleMicDictation = () => {
    if (isRecordingMic) {
      recognitionRef.current?.stop();
      setIsRecordingMic(false);
      return;
    }

    const win =
      typeof window !== "undefined"
        ? (window as Window & {
            SpeechRecognition?: SpeechRecognitionCtor;
            webkitSpeechRecognition?: SpeechRecognitionCtor;
          })
        : null;
    const Ctor = win?.SpeechRecognition ?? win?.webkitSpeechRecognition;

    if (!Ctor) {
      toast.info(
        "Browser voice dictation is unavailable here — type or paste your spoken answer below.",
      );
      return;
    }

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-US";
    recognition.onresult = (event) => {
      const results = event.results;
      if (!results) return;
      const chunks: string[] = [];
      // In continuous mode `results` holds the whole session, so only read the
      // entries this event added; earlier ones were appended already.
      for (let i = event.resultIndex ?? 0; i < results.length; i += 1) {
        const transcript = results[i]?.[0]?.transcript;
        if (transcript) chunks.push(transcript);
      }
      if (chunks.length > 0) {
        setSpeakingText((prev) =>
          [prev.trim(), chunks.join(" ").trim()].filter(Boolean).join(" "),
        );
      }
    };
    recognition.onerror = () => {
      setIsRecordingMic(false);
    };
    recognition.onend = () => {
      setIsRecordingMic(false);
    };

    recognitionRef.current = recognition;
    setIsRecordingMic(true);
    recognition.start();
  };

  const handleGradeSpeaking = async () => {
    if (!activeSpeakingPrompt) return;
    if (speakingText.trim().length < 10) {
      toast.error("Record or enter your spoken response first.");
      return;
    }

    setGradingSpeaking(true);
    try {
      const response = await fetch("/api/ielts/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section: "speaking",
          track,
          part: activeSpeakingPrompt.part,
          prompt: activeSpeakingPrompt.prompt,
          response: speakingText,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | {
            grading: SpeakingGradeResult;
            attempt: IeltsAttemptDto;
            bandEstimator: BandEstimatorDto;
            topGaps: WeaknessInsightDto[];
            error?: string;
          }
        | null;

      if (!response.ok || !body?.grading) {
        toast.error(body?.error || "Could not grade speaking answer.");
        return;
      }

      setSpeakingResult(body.grading);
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
        `Speaking Band ${body.grading.overallBand.toFixed(1)} saved!`,
      );
      void refreshSession();
    } catch {
      toast.error("Network error while grading IELTS Speaking.");
    } finally {
      setGradingSpeaking(false);
    }
  };

  // Reading / Listening drill handlers
  const activeReadingDrill = React.useMemo(() => {
    const list = ieltsData?.prompts.reading ?? [];
    return list.find((d) => d.id === selectedReadingId) ?? list[0] ?? null;
  }, [ieltsData, selectedReadingId]);

  const activeListeningDrill = React.useMemo(() => {
    const list = ieltsData?.prompts.listening ?? [];
    return list.find((d) => d.id === selectedListeningId) ?? list[0] ?? null;
  }, [ieltsData, selectedListeningId]);

  const handleGradeDrill = async (section: "reading" | "listening") => {
    const drill =
      section === "reading" ? activeReadingDrill : activeListeningDrill;
    const answers = section === "reading" ? readingAnswers : listeningAnswers;
    if (!drill) return;

    if (section === "reading") setGradingReading(true);
    else setGradingListening(true);

    try {
      const response = await fetch("/api/ielts/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          section,
          track,
          drillId: drill.id,
          answers,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | (DrillGradeResult & {
            attempt: IeltsAttemptDto;
            bandEstimator: BandEstimatorDto;
            topGaps: WeaknessInsightDto[];
            error?: string;
          })
        | null;

      if (!response.ok || !body) {
        toast.error(body?.error || "Could not score drill.");
        return;
      }

      if (section === "reading") setReadingResult(body);
      else setListeningResult(body);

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
        `Scored ${body.score}/${body.total} (Band ${body.overallBand.toFixed(1)})`,
      );
      void refreshSession();
    } catch {
      toast.error("Network error while grading drill.");
    } finally {
      if (section === "reading") setGradingReading(false);
      else setGradingListening(false);
    }
  };

  return {
    practiceSubMode,
    setPracticeSubMode,
    selectedSpeakingId,
    setSelectedSpeakingId,
    speakingText,
    setSpeakingText,
    speakingTimerMode,
    setSpeakingTimerMode,
    speakingTimerSec,
    setSpeakingTimerSec,
    isRecordingMic,
    setIsRecordingMic,
    recognitionRef,
    gradingSpeaking,
    setGradingSpeaking,
    speakingResult,
    setSpeakingResult,
    selectedReadingId,
    setSelectedReadingId,
    readingAnswers,
    setReadingAnswers,
    gradingReading,
    setGradingReading,
    readingResult,
    setReadingResult,
    selectedListeningId,
    setSelectedListeningId,
    listeningAnswers,
    setListeningAnswers,
    revealListeningScript,
    setRevealListeningScript,
    gradingListening,
    setGradingListening,
    listeningResult,
    setListeningResult,
    activeSpeakingPrompt,
    toggleMicDictation,
    handleGradeSpeaking,
    activeReadingDrill,
    activeListeningDrill,
    handleGradeDrill,
  };
}

export type PracticeDrills = ReturnType<typeof usePracticeDrills>;
