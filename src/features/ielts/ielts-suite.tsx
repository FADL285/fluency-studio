"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileUp,
  GraduationCap,
  Headphones,
  Link2,
  Loader2,
  Mic,
  MicOff,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { useStudioSession } from "@/components/layout/studio-session";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { BenchmarkDueStatus } from "@/lib/ielts/scoring";
import type {
  AcademicChartSeriesPoint,
  BandEstimatorDto,
  BenchmarkQuestionSetDto,
  IeltsListeningDrillDto,
  IeltsReadingDrillDto,
  IeltsSpeakingPromptDto,
  IeltsWritingPromptDto,
} from "@/lib/ielts/store";
import type {
  BenchmarkTestDto,
  EfSetMappingResult,
  IeltsAttemptDto,
  IeltsWritingGradingResult,
  WeaknessInsightDto,
} from "@/lib/ielts/types";
import type { IeltsTrack } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

export type IeltsTabKey = "writing" | "speaking" | "placement" | "estimator";

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface BrowserSpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognitionLike;

interface IeltsPayloadResponse {
  track: IeltsTrack;
  targetBand: number;
  prompts: {
    writing: IeltsWritingPromptDto[];
    speaking: IeltsSpeakingPromptDto[];
    reading: IeltsReadingDrillDto[];
    listening: IeltsListeningDrillDto[];
  };
  attempts: IeltsAttemptDto[];
  bandEstimator: BandEstimatorDto;
  topGaps: WeaknessInsightDto[];
}

interface BenchmarksPayloadResponse {
  benchmarks: BenchmarkTestDto[];
  dueInfo: BenchmarkDueStatus;
  questionSets: BenchmarkQuestionSetDto[];
}

interface SpeakingGradeResult {
  overallBand: number;
  criteria: {
    fluencyCoherence: number;
    lexicalResource: number;
    grammaticalRangeAccuracy: number;
    pronunciation: number;
  };
  feedbackAr: string;
  lineByLineFixes: Array<{
    original: string;
    improved: string;
    reasonAr: string;
  }>;
  band85ModelAnswer: string;
}

interface DrillGradeResult {
  section: "reading" | "listening";
  score: number;
  total: number;
  overallBand: number;
  feedbackAr: string;
  results: Array<{
    questionId: string;
    userAnswer: string;
    correctAnswer: string;
    isCorrect: boolean;
    explanationAr: string;
  }>;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ============================================================================
// Academic Task 1 Inline SVG Bar Chart
// ============================================================================

function AcademicPromptChart({
  title,
  unit,
  data,
}: {
  title: string;
  unit: string;
  data: AcademicChartSeriesPoint[];
}) {
  const seriesNames = data[0]?.values.map((v) => v.series) ?? [];
  const maxVal = Math.max(
    10,
    ...data.flatMap((group) => group.values.map((v) => v.value)),
  );
  const yCeiling = Math.ceil(maxVal / 20) * 20;
  const width = 520;
  const height = 210;
  const padLeft = 42;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const groupWidth = plotW / Math.max(1, data.length);
  const barWidth = Math.min(28, (groupWidth * 0.68) / Math.max(1, seriesNames.length));
  const seriesColors = ["var(--primary)", "var(--accent)", "var(--ink-muted)"];

  return (
    <div className="rounded-xl border border-border bg-surface-muted/45 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink">{title}</p>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
          {seriesNames.map((name, idx) => (
            <span key={name} className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-xs"
                style={{ backgroundColor: seriesColors[idx % seriesColors.length] }}
              />
              {name}
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        className="w-full h-auto overflow-visible"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((step) => {
          const val = Math.round(yCeiling * step);
          const y = padTop + plotH - step * plotH;
          return (
            <g key={step}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray={step === 0 ? undefined : "3 3"}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-ink-muted font-mono text-[10px]"
              >
                {val}
                {unit}
              </text>
            </g>
          );
        })}

        {data.map((group, gIdx) => {
          const groupStartX = padLeft + gIdx * groupWidth;
          const totalBarsW = group.values.length * barWidth + (group.values.length - 1) * 6;
          const offsetStart = groupStartX + (groupWidth - totalBarsW) / 2;

          return (
            <g key={group.label}>
              {group.values.map((item, sIdx) => {
                const barH = (item.value / yCeiling) * plotH;
                const x = offsetStart + sIdx * (barWidth + 6);
                const y = padTop + plotH - barH;
                return (
                  <g key={item.series}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={Math.max(2, barH)}
                      rx={4}
                      fill={seriesColors[sIdx % seriesColors.length]}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={y - 4}
                      textAnchor="middle"
                      className="fill-ink font-mono text-[9px] font-medium"
                    >
                      {item.value}
                    </text>
                  </g>
                );
              })}
              <text
                x={groupStartX + groupWidth / 2}
                y={height - 10}
                textAnchor="middle"
                className="fill-ink font-sans text-[11px] font-medium"
              >
                {group.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ============================================================================
// Progress Timeline SVG Chart (Internal + External Benchmarks)
// ============================================================================

function BenchmarkTimelineChart({
  benchmarks,
}: {
  benchmarks: BenchmarkTestDto[];
}) {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  if (benchmarks.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-ink-muted">
        Complete a test or import an EF SET certificate to plot your timeline.
      </p>
    );
  }

  const width = 640;
  const height = 240;
  const padLeft = 44;
  const padRight = 52;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getScore = (b: BenchmarkTestDto) =>
    b.overallScore100 ?? Math.round(b.ieltsEquiv * 10);

  const points = benchmarks.map((b, idx) => {
    const x =
      benchmarks.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (benchmarks.length - 1)) * plotW;
    const score = Math.min(100, Math.max(0, getScore(b)));
    const y = padTop + plotH - (score / 100) * plotH;
    const isExternal =
      b.source === "external_efset" ||
      b.source === "ielts_official" ||
      b.source === "other";
    return { benchmark: b, x, y, score, isExternal };
  });

  const polylineStr = points.map((p) => `${p.x},${p.y}`).join(" ");
  const areaStr = `${points[0].x},${padTop + plotH} ${polylineStr} ${points[points.length - 1].x},${padTop + plotH}`;

  const selectedPoint =
    points.find((p) => p.benchmark.id === selectedId) ?? points[points.length - 1];

  const cefrGuides = [
    { label: "B1", score: 41 },
    { label: "B2", score: 51 },
    { label: "C1", score: 61 },
    { label: "C2", score: 71 },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-primary" />
            Built-in Placement / EF SET
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rotate-45 rounded-xs bg-accent" />
            External Certificate / IELTS Import
          </span>
        </div>
        <span className="font-mono text-[11px]">Scale: EF SET 0–100</span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Benchmark progress timeline showing CEFR and EF SET growth over time"
        className="w-full h-auto overflow-visible"
      >
        <defs>
          <linearGradient id="benchmarkAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {cefrGuides.map((guide) => {
          const y = padTop + plotH - (guide.score / 100) * plotH;
          return (
            <g key={guide.label}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="4 4"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-ink-muted font-mono text-[10px]"
              >
                {guide.score}
              </text>
              <text
                x={width - padRight + 8}
                y={y + 4}
                textAnchor="start"
                className="fill-primary font-mono text-[10px] font-semibold"
              >
                {guide.label}
              </text>
            </g>
          );
        })}

        <line
          x1={padLeft}
          x2={width - padRight}
          y1={padTop + plotH}
          y2={padTop + plotH}
          stroke="var(--border-strong)"
        />

        {points.length > 1 ? (
          <>
            <polygon points={areaStr} fill="url(#benchmarkAreaGrad)" />
            <polyline
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylineStr}
            />
          </>
        ) : null}

        {points.map((pt) => {
          const isSelected = pt.benchmark.id === selectedPoint.benchmark.id;
          return (
            <g
              key={pt.benchmark.id}
              role="button"
              tabIndex={0}
              aria-label={`${pt.benchmark.title}: score ${pt.score}, ${pt.benchmark.cefrLevel}, IELTS ${pt.benchmark.ieltsEquiv.toFixed(1)}`}
              onClick={() => setSelectedId(pt.benchmark.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedId(pt.benchmark.id);
                }
              }}
              className="cursor-pointer focus:outline-none"
            >
              {isSelected ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={11}
                  fill={pt.isExternal ? "var(--accent-soft)" : "var(--primary-soft)"}
                />
              ) : null}

              {pt.isExternal ? (
                <rect
                  x={pt.x - 5.5}
                  y={pt.y - 5.5}
                  width={11}
                  height={11}
                  rx={2}
                  transform={`rotate(45 ${pt.x} ${pt.y})`}
                  fill="var(--accent)"
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              ) : (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={6}
                  fill="var(--primary)"
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              )}

              <text
                x={pt.x}
                y={pt.y - 12}
                textAnchor="middle"
                className="fill-ink font-mono text-[10px] font-semibold"
              >
                {pt.score}
              </text>
              <text
                x={pt.x}
                y={height - 12}
                textAnchor="middle"
                className="fill-ink-muted font-sans text-[10px]"
              >
                {formatShortDate(pt.benchmark.testDate)}
              </text>
            </g>
          );
        })}
      </svg>

      {selectedPoint ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/50 px-4 py-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">
                {selectedPoint.benchmark.title}
              </span>
              <Badge variant={selectedPoint.isExternal ? "accent" : "primary"}>
                {selectedPoint.benchmark.cefrLevel} · IELTS{" "}
                {selectedPoint.benchmark.ieltsEquiv.toFixed(1)}
              </Badge>
            </div>
            <p className="text-xs text-ink-muted">
              {formatShortDate(selectedPoint.benchmark.testDate)} ·{" "}
              {selectedPoint.benchmark.notes || "Verified benchmark snapshot"}
            </p>
          </div>
          {selectedPoint.benchmark.certificateUrl ? (
            <a
              href={selectedPoint.benchmark.certificateUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-primary hover:underline"
            >
              View certificate →
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ============================================================================
// Main IELTS & Benchmarks Studio Component
// ============================================================================

async function fetchWorkspaceData(signal?: AbortSignal): Promise<{
  ielts: IeltsPayloadResponse | null;
  benchmarks: BenchmarksPayloadResponse | null;
  aborted: boolean;
  failed: boolean;
}> {
  try {
    const [ieltsRes, benchRes] = await Promise.all([
      fetch("/api/ielts", { signal }),
      fetch("/api/benchmarks", { signal }),
    ]);
    const ielts = ieltsRes.ok
      ? ((await ieltsRes.json()) as IeltsPayloadResponse)
      : null;
    const benchmarks = benchRes.ok
      ? ((await benchRes.json()) as BenchmarksPayloadResponse)
      : null;
    return { ielts, benchmarks, aborted: false, failed: false };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ielts: null, benchmarks: null, aborted: true, failed: false };
    }
    return { ielts: null, benchmarks: null, aborted: false, failed: true };
  }
}

export function IeltsSuite({
  initialTab = "writing",
}: {
  initialTab?: IeltsTabKey;
}) {
  const { openAiTutor, refreshSession } = useStudioSession();

  const [activeTab, setActiveTab] = React.useState<IeltsTabKey>(initialTab);
  const [loading, setLoading] = React.useState(true);

  const [ieltsData, setIeltsData] = React.useState<IeltsPayloadResponse | null>(
    null,
  );
  const [benchmarksData, setBenchmarksData] =
    React.useState<BenchmarksPayloadResponse | null>(null);

  // Tab 1: Writing Studio state
  const [track, setTrack] = React.useState<IeltsTrack>("general");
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

  const loadAll = React.useCallback(async () => {
    const result = await fetchWorkspaceData();
    if (result.aborted) return;
    if (result.failed) {
      toast.error("Could not load IELTS & Benchmark workspace.");
    } else {
      if (result.ielts) {
        setIeltsData(result.ielts);
        setTrack(result.ielts.track);
      }
      if (result.benchmarks) {
        setBenchmarksData(result.benchmarks);
      }
    }
    setLoading(false);
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    void fetchWorkspaceData(controller.signal).then((result) => {
      if (result.aborted || controller.signal.aborted) return;
      if (result.failed) {
        toast.error("Could not load IELTS & Benchmark workspace.");
      } else {
        if (result.ielts) {
          setIeltsData(result.ielts);
          setTrack(result.ielts.track);
        }
        if (result.benchmarks) {
          setBenchmarksData(result.benchmarks);
        }
      }
      setLoading(false);
    });
    return () => {
      controller.abort();
    };
  }, []);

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

  // Exam countdown interval
  React.useEffect(() => {
    if (!activeExamSet || examTimerSec <= 0) return;
    const id = setInterval(() => {
      setExamTimerSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [activeExamSet, examTimerSec]);

  React.useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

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
      for (let i = 0; i < results.length; i += 1) {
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

  const essayWords = countWords(essayText);
  const bandEstimator = ieltsData?.bandEstimator;
  const benchmarks = benchmarksData?.benchmarks ?? [];
  const dueInfo = benchmarksData?.dueInfo;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      {/* Studio Header */}
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary" className="gap-1">
              <GraduationCap className="size-3" aria-hidden="true" />
              IELTS &amp; EF SET Studio
            </Badge>
            {bandEstimator ? (
              <Badge variant="mono">
                Band {bandEstimator.overallBand.toFixed(1)} →{" "}
                {bandEstimator.targetBand.toFixed(1)}
              </Badge>
            ) : null}
            {dueInfo?.isDue ? (
              <Badge variant="accent" className="gap-1">
                <CalendarClock className="size-3" aria-hidden="true" />
                Monthly EF SET Due
              </Badge>
            ) : null}
          </div>

          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            IELTS Exam Suite &amp; Monthly Benchmarks
          </h1>
          <p className="text-sm leading-relaxed text-ink-muted">
            General Training by default with Academic toggle, timed Speaking &amp;
            Reading/Listening drills, EF SET benchmarking, and weakness-driven
            band coaching.
          </p>
          <ArText as="p" className="text-xs text-ink-muted">
            تمرّن على الـ IELTS General أو Academic بتقييم رسمي من 9 وخطوات عملية بالعامية المصرية، وتابع تقدمك الشهري في EF SET.
          </ArText>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="soft"
            onClick={openAiTutor}
            className="gap-2"
          >
            <Bot className="size-4" aria-hidden="true" />
            Ask AI Tutor
          </Button>
          <Link
            href="/learn"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
          >
            <BookOpen className="size-4 text-primary" aria-hidden="true" />
            A1–C2 Curriculum
          </Link>
        </div>
      </header>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-56 rounded-2xl border border-border bg-surface-muted/50 motion-safe:animate-pulse" />
          <div className="h-56 rounded-2xl border border-border bg-surface-muted/50 motion-safe:animate-pulse" />
        </div>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(next) => setActiveTab(next as IeltsTabKey)}
        >
          <TabsList aria-label="IELTS and Benchmark studio tabs">
            <TabsTrigger value="writing">
              <PenLine className="size-4" aria-hidden="true" />
              Writing Studio
            </TabsTrigger>
            <TabsTrigger value="speaking">
              <Mic className="size-4" aria-hidden="true" />
              Speaking Mock &amp; R/L Drills
            </TabsTrigger>
            <TabsTrigger value="placement">
              <TrendingUp className="size-4" aria-hidden="true" />
              Placement &amp; EF SET
            </TabsTrigger>
            <TabsTrigger value="estimator">
              <Target className="size-4" aria-hidden="true" />
              Band Estimator &amp; Gaps
            </TabsTrigger>
          </TabsList>

          {/* ================================================================
              TAB 1: WRITING STUDIO
             ================================================================ */}
          <TabsContent value="writing" className="space-y-5 pt-2">
            <Card>
              <CardHeader className="border-b border-border/75 bg-surface-muted/35">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        writingSection === "writing_t1" ? "primary" : "outline"
                      }
                      onClick={() => handleWritingSectionChange("writing_t1")}
                    >
                      Task 1 ({track === "general" ? "Letter" : "Data Report"})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        writingSection === "writing_t2" ? "primary" : "outline"
                      }
                      onClick={() => handleWritingSectionChange("writing_t2")}
                    >
                      Task 2 (Essay)
                    </Button>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-1.5">
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        track === "general" ? "text-primary" : "text-ink-muted",
                      )}
                    >
                      General Training
                    </span>
                    <Switch
                      aria-label="Toggle Academic IELTS track"
                      checked={track === "academic"}
                      onCheckedChange={handleTrackSwitch}
                    />
                    <span
                      className={cn(
                        "text-xs font-semibold",
                        track === "academic" ? "text-primary" : "text-ink-muted",
                      )}
                    >
                      Academic
                    </span>
                  </div>
                </div>

                {track === "general" && writingSection === "writing_t1" ? (
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    {(
                      [
                        { id: "all", label: "All Letters" },
                        { id: "formal", label: "Formal" },
                        { id: "semi_formal", label: "Semi-formal" },
                        { id: "informal", label: "Informal" },
                      ] as const
                    ).map((tone) => (
                      <button
                        key={tone.id}
                        type="button"
                        aria-pressed={letterToneFilter === tone.id}
                        onClick={() => setLetterToneFilter(tone.id)}
                        className={cn(
                          "min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                          letterToneFilter === tone.id
                            ? "border-primary bg-primary-soft text-primary"
                            : "border-border bg-surface text-ink-muted hover:text-ink",
                        )}
                      >
                        {tone.label}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2 pt-2">
                  {availableWritingPrompts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedPromptId(p.id);
                        setWritingResult(null);
                      }}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-left text-xs font-medium transition-colors",
                        activeWritingPrompt?.id === p.id
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-ink-muted hover:text-ink",
                      )}
                    >
                      {p.title}
                    </button>
                  ))}
                </div>
              </CardHeader>

              {activeWritingPrompt ? (
                <CardContent className="space-y-5 pt-5">
                  {/* Prompt + Optional Academic Chart */}
                  <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/35 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="outline">
                        Target: {activeWritingPrompt.minWords}+ words ·{" "}
                        {activeWritingPrompt.recommendedMinutes} min
                      </Badge>
                      {activeWritingPrompt.letterTone ? (
                        <Badge variant="accent">
                          {activeWritingPrompt.letterTone.replace("_", "-")}
                        </Badge>
                      ) : null}
                    </div>

                    <InteractiveText
                      text={activeWritingPrompt.prompt}
                      sourceType="ielts_writing_prompt"
                      className="text-sm sm:text-base"
                    />

                    {activeWritingPrompt.chartData ? (
                      <AcademicPromptChart
                        title={activeWritingPrompt.chartTitle || "Visual Data"}
                        unit={activeWritingPrompt.chartUnit || "%"}
                        data={activeWritingPrompt.chartData}
                      />
                    ) : null}

                    <div className="rounded-xl border border-primary/20 bg-primary-soft/50 px-3.5 py-2.5">
                      <ArText as="p" className="text-xs text-ink">
                        {activeWritingPrompt.guidanceAr}
                      </ArText>
                    </div>
                  </div>

                  {/* Timed Editor Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          essayWords >= activeWritingPrompt.minWords
                            ? "success"
                            : "accent"
                        }
                        className="font-mono"
                      >
                        {essayWords} / {activeWritingPrompt.minWords}+ words
                      </Badge>
                      <Badge variant="mono" className="gap-1.5">
                        <Clock className="size-3" aria-hidden="true" />
                        {formatClock(writingTimerSec)}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setWritingTimerRunning((prev) => !prev)
                        }
                        className="gap-1.5"
                      >
                        {writingTimerRunning ? (
                          <>
                            <Pause className="size-3.5" aria-hidden="true" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="size-3.5" aria-hidden="true" />
                            Start Timer
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setWritingTimerRunning(false);
                          setWritingTimerSec(
                            activeWritingPrompt.recommendedMinutes * 60,
                          );
                        }}
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        Reset
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setEssayText(activeWritingPrompt.sampleDraft)
                        }
                      >
                        Load Sample Draft
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="ielts-writing-editor"
                      className="text-sm font-medium text-ink"
                    >
                      Your {writingSection === "writing_t1" ? "Task 1" : "Task 2"}{" "}
                      Response
                    </label>
                    <Textarea
                      id="ielts-writing-editor"
                      value={essayText}
                      onChange={(e) => setEssayText(e.target.value)}
                      placeholder="Write your IELTS response here. Aim for clear paragraphs, accurate tenses, and natural collocations..."
                      className="min-h-60 font-sans text-sm sm:text-base"
                    />
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      onClick={() => void handleGradeWriting()}
                      disabled={gradingWriting}
                      className="gap-2"
                    >
                      {gradingWriting ? (
                        <>
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                          Grading against IELTS criteria…
                        </>
                      ) : (
                        <>
                          <Sparkles className="size-4" aria-hidden="true" />
                          Grade Against 4 Criteria
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              ) : null}
            </Card>

            {/* Writing Grading Result */}
            {writingResult ? (
              <Card className="border-primary/30">
                <CardHeader className="border-b border-border/80 bg-primary-soft/35">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <Badge variant="primary">Official IELTS Estimate</Badge>
                      <CardTitle className="mt-1 text-2xl">
                        Overall Band {writingResult.overallBand.toFixed(1)}
                      </CardTitle>
                    </div>
                    <Badge variant="mono" className="text-base px-4 py-1.5">
                      {writingResult.overallBand.toFixed(1)} / 9.0
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-6 pt-5">
                  {/* 4 Criteria Breakdown */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {(
                      [
                        {
                          label: "Task Achievement / Response",
                          score: writingResult.criteria.taskResponse,
                        },
                        {
                          label: "Coherence & Cohesion",
                          score: writingResult.criteria.coherenceCohesion,
                        },
                        {
                          label: "Lexical Resource",
                          score: writingResult.criteria.lexicalResource,
                        },
                        {
                          label: "Grammar Range & Accuracy",
                          score: writingResult.criteria.grammaticalRangeAccuracy,
                        },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.label}
                        className="rounded-xl border border-border bg-surface-muted/45 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink-muted">
                            {item.label}
                          </span>
                          <span className="font-mono text-sm font-bold text-primary">
                            {item.score.toFixed(1)}
                          </span>
                        </div>
                        <Progress
                          value={item.score}
                          max={9}
                          label={item.label}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Coaching Feedback in Egyptian Arabic */}
                  <div className="rounded-2xl border border-border bg-surface-muted/40 p-4">
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                      Egyptian Arabic Examiner Feedback
                    </p>
                    <ArText as="p" className="text-sm leading-relaxed text-ink">
                      {writingResult.feedbackAr}
                    </ArText>
                  </div>

                  {/* Line-by-Line Fixes */}
                  {writingResult.lineByLineFixes.length > 0 ? (
                    <div className="space-y-2.5">
                      <h3 className="font-display text-base font-semibold text-ink">
                        Line-by-Line Upgrades
                      </h3>
                      <div className="grid gap-3">
                        {writingResult.lineByLineFixes.map((fix, idx) => (
                          <div
                            key={`${fix.original}-${idx}`}
                            className="rounded-xl border border-border bg-surface p-3.5 space-y-2"
                          >
                            <div className="grid gap-2 sm:grid-cols-2">
                              <div className="rounded-lg bg-danger-soft/55 px-3 py-2 text-xs">
                                <span className="font-semibold text-danger">
                                  Original:
                                </span>{" "}
                                <EnText className="text-ink">
                                  {fix.original}
                                </EnText>
                              </div>
                              <div className="rounded-lg bg-success-soft/65 px-3 py-2 text-xs">
                                <span className="font-semibold text-success">
                                  Band 8+ Fix:
                                </span>{" "}
                                <EnText className="font-medium text-ink">
                                  {fix.improved}
                                </EnText>
                              </div>
                            </div>
                            <ArText
                              as="p"
                              className="text-xs text-ink-muted"
                            >
                              {fix.reasonAr}
                            </ArText>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Band 8.5 Personalized Rewrite */}
                  <div className="space-y-3 rounded-2xl border border-primary/25 bg-gradient-to-br from-surface to-primary-soft/40 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Badge variant="primary">Band 8.5 Rewrite</Badge>
                        <p className="mt-1 text-xs text-ink-muted">
                          Tap any word or highlight a phrase to save C1/C2
                          expressions to your FSRS deck.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <AudioButton
                          text={writingResult.band85Rewrite}
                          accent="US"
                          label="Listen US"
                          size="sm"
                        />
                        <AudioButton
                          text={writingResult.band85Rewrite}
                          accent="UK"
                          label="UK"
                          size="sm"
                          variant="outline"
                        />
                      </div>
                    </div>
                    <InteractiveText
                      text={writingResult.band85Rewrite}
                      sourceType="ielts_band85_rewrite"
                      className="text-sm sm:text-base"
                    />
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </TabsContent>

          {/* ================================================================
              TAB 2: SPEAKING MOCK & READING / LISTENING DRILLS
             ================================================================ */}
          <TabsContent value="speaking" className="space-y-5 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "speaking", label: "Speaking Mock (Parts 1–3)", icon: Mic },
                  { id: "reading", label: "Reading Drills", icon: BookOpen },
                  { id: "listening", label: "Listening Drills", icon: Headphones },
                ] as const
              ).map((sub) => {
                const Icon = sub.icon;
                const active = practiceSubMode === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPracticeSubMode(sub.id)}
                    className={cn(
                      "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border-strong bg-surface text-ink hover:bg-surface-muted",
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {sub.label}
                  </button>
                );
              })}
            </div>

            {/* Sub-Mode A: Speaking Mock */}
            {practiceSubMode === "speaking" && activeSpeakingPrompt ? (
              <div className="space-y-5">
                <Card>
                  <CardHeader className="border-b border-border/80 bg-surface-muted/35">
                    <div className="flex flex-wrap gap-2">
                      {(ieltsData?.prompts.speaking ?? []).map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => {
                            setSelectedSpeakingId(sp.id);
                            setSpeakingResult(null);
                            setSpeakingTimerMode("idle");
                          }}
                          className={cn(
                            "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                            activeSpeakingPrompt.id === sp.id
                              ? "border-primary bg-primary-soft text-primary"
                              : "border-border bg-surface text-ink-muted hover:text-ink",
                          )}
                        >
                          {sp.title}
                        </button>
                      ))}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-5 pt-5">
                    <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/40 p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="primary">
                          {activeSpeakingPrompt.part.toUpperCase()}
                        </Badge>
                        <AudioButton
                          text={activeSpeakingPrompt.prompt}
                          accent="UK"
                          label="Hear Examiner"
                          size="sm"
                        />
                      </div>

                      <InteractiveText
                        text={activeSpeakingPrompt.prompt}
                        sourceType="ielts_speaking_prompt"
                        className="text-base font-medium"
                      />

                      {activeSpeakingPrompt.cueBullets ? (
                        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
                          {activeSpeakingPrompt.cueBullets.map((bullet) => (
                            <li key={bullet}>{bullet}</li>
                          ))}
                        </ul>
                      ) : null}

                      <ArText
                        as="p"
                        className="rounded-xl border border-primary/20 bg-primary-soft/45 px-3.5 py-2 text-xs text-ink"
                      >
                        {activeSpeakingPrompt.guidanceAr}
                      </ArText>
                    </div>

                    {/* Speaking Timers & Mic Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {activeSpeakingPrompt.prepSeconds > 0 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              speakingTimerMode === "prep" ? "accent" : "outline"
                            }
                            onClick={() => {
                              setSpeakingTimerMode("prep");
                              setSpeakingTimerSec(
                                activeSpeakingPrompt.prepSeconds,
                              );
                            }}
                          >
                            1m Prep Timer
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            speakingTimerMode === "speech" ? "primary" : "outline"
                          }
                          onClick={() => {
                            setSpeakingTimerMode("speech");
                            setSpeakingTimerSec(
                              activeSpeakingPrompt.speechSeconds,
                            );
                          }}
                        >
                          {Math.round(activeSpeakingPrompt.speechSeconds / 60)}m
                          Speech Timer
                        </Button>
                        {speakingTimerMode !== "idle" ? (
                          <Badge variant="mono" className="gap-1">
                            <Clock className="size-3" aria-hidden="true" />
                            {speakingTimerMode === "prep" ? "Prep " : "Speak "}
                            {formatClock(speakingTimerSec)}
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={isRecordingMic ? "danger" : "soft"}
                          onClick={toggleMicDictation}
                          className="gap-1.5"
                        >
                          {isRecordingMic ? (
                            <>
                              <MicOff className="size-3.5" aria-hidden="true" />
                              Stop Mic
                            </>
                          ) : (
                            <>
                              <Mic className="size-3.5" aria-hidden="true" />
                              Record Answer
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setSpeakingText(activeSpeakingPrompt.sampleResponse)
                          }
                        >
                          Use Sample Answer
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="ielts-speaking-response"
                        className="text-sm font-medium text-ink"
                      >
                        Your Spoken Transcript / Answer
                      </label>
                      <Textarea
                        id="ielts-speaking-response"
                        value={speakingText}
                        onChange={(e) => setSpeakingText(e.target.value)}
                        placeholder="Speak using Record Answer or type your IELTS Speaking answer here..."
                        className="min-h-32"
                      />
                    </div>

                    <div className="flex justify-end">
                      <Button
                        type="button"
                        onClick={() => void handleGradeSpeaking()}
                        disabled={gradingSpeaking}
                        className="gap-2"
                      >
                        {gradingSpeaking ? (
                          <>
                            <Loader2
                              className="size-4 animate-spin"
                              aria-hidden="true"
                            />
                            Evaluating Fluency &amp; Pronunciation…
                          </>
                        ) : (
                          <>
                            <Sparkles className="size-4" aria-hidden="true" />
                            Grade Speaking Response
                          </>
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {speakingResult ? (
                  <Card className="border-primary/30">
                    <CardHeader className="border-b border-border/80 bg-primary-soft/35">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-xl">
                          Speaking Band {speakingResult.overallBand.toFixed(1)}
                        </CardTitle>
                        <Badge variant="mono">
                          {speakingResult.overallBand.toFixed(1)} / 9.0
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-5 pt-5">
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {(
                          [
                            {
                              label: "Fluency & Coherence",
                              score: speakingResult.criteria.fluencyCoherence,
                            },
                            {
                              label: "Lexical Resource",
                              score: speakingResult.criteria.lexicalResource,
                            },
                            {
                              label: "Grammar Range",
                              score:
                                speakingResult.criteria.grammaticalRangeAccuracy,
                            },
                            {
                              label: "Pronunciation",
                              score: speakingResult.criteria.pronunciation,
                            },
                          ] as const
                        ).map((c) => (
                          <div
                            key={c.label}
                            className="rounded-xl border border-border bg-surface-muted/40 p-3 space-y-2"
                          >
                            <div className="flex justify-between text-xs font-semibold">
                              <span className="text-ink-muted">{c.label}</span>
                              <span className="font-mono text-primary">
                                {c.score.toFixed(1)}
                              </span>
                            </div>
                            <Progress value={c.score} max={9} label={c.label} />
                          </div>
                        ))}
                      </div>

                      <ArText
                        as="p"
                        className="rounded-xl border border-border bg-surface-muted/40 p-3.5 text-sm text-ink"
                      >
                        {speakingResult.feedbackAr}
                      </ArText>

                      <div className="space-y-2 rounded-2xl border border-primary/25 bg-primary-soft/35 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge variant="primary">Band 8.5 Spoken Model</Badge>
                          <AudioButton
                            text={speakingResult.band85ModelAnswer}
                            accent="UK"
                            label="Hear Native Delivery"
                            size="sm"
                          />
                        </div>
                        <InteractiveText
                          text={speakingResult.band85ModelAnswer}
                          sourceType="ielts_speaking_model"
                          className="text-sm sm:text-base"
                        />
                      </div>
                    </CardContent>
                  </Card>
                ) : null}
              </div>
            ) : null}

            {/* Sub-Mode B: Reading Drills */}
            {practiceSubMode === "reading" && activeReadingDrill ? (
              <Card>
                <CardHeader className="border-b border-border/80 bg-surface-muted/35">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      {(ieltsData?.prompts.reading ?? []).map((rd) => (
                        <button
                          key={rd.id}
                          type="button"
                          onClick={() => {
                            setSelectedReadingId(rd.id);
                            setReadingAnswers({});
                            setReadingResult(null);
                          }}
                          className={cn(
                            "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                            activeReadingDrill.id === rd.id
                              ? "border-primary bg-primary-soft text-primary"
                              : "border-border bg-surface text-ink-muted hover:text-ink",
                          )}
                        >
                          {rd.title}
                        </button>
                      ))}
                    </div>
                    <Badge variant="mono">
                      {activeReadingDrill.cefrLevel} ·{" "}
                      {activeReadingDrill.recommendedMinutes} min
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-6 pt-5">
                  <div className="rounded-2xl border border-border bg-surface-muted/30 p-4 sm:p-6">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <Badge variant="outline">
                        Interactive IELTS Reading Passage
                      </Badge>
                      <AudioButton
                        text={activeReadingDrill.passage}
                        accent="UK"
                        label="Listen"
                        size="sm"
                        variant="outline"
                      />
                    </div>
                    <InteractiveText
                      text={activeReadingDrill.passage}
                      sourceType="ielts_reading"
                      className="text-sm sm:text-base"
                    />
                  </div>

                  <div className="space-y-4">
                    {activeReadingDrill.questions.map((q, idx) => {
                      const reviewed = readingResult?.results.find(
                        (r) => r.questionId === q.id,
                      );
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-border bg-surface p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-primary">
                              Q{idx + 1} · {q.type.replace("_", " ").toUpperCase()}
                            </span>
                            {reviewed ? (
                              <Badge
                                variant={
                                  reviewed.isCorrect ? "success" : "danger"
                                }
                              >
                                {reviewed.isCorrect ? "Correct" : "Review"}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-sm font-medium text-ink">
                            {q.prompt}
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt) => {
                              const selected = readingAnswers[q.id] === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() =>
                                    setReadingAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: opt,
                                    }))
                                  }
                                  className={cn(
                                    "min-h-11 cursor-pointer rounded-xl border px-3.5 py-2 text-left text-xs font-medium transition-colors",
                                    selected
                                      ? "border-primary bg-primary-soft text-primary"
                                      : "border-border bg-surface-muted/40 text-ink hover:border-border-strong",
                                  )}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {reviewed ? (
                            <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2 space-y-1">
                              <p className="text-xs font-semibold text-ink">
                                Answer: {reviewed.correctAnswer}
                              </p>
                              <ArText
                                as="p"
                                className="text-xs text-ink-muted"
                              >
                                {reviewed.explanationAr}
                              </ArText>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {readingResult ? (
                    <div className="rounded-2xl border border-primary/30 bg-primary-soft/35 p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-lg font-bold text-ink">
                          Score: {readingResult.score}/{readingResult.total}
                        </span>
                        <Badge variant="primary">
                          Estimated Reading Band{" "}
                          {readingResult.overallBand.toFixed(1)}
                        </Badge>
                      </div>
                      <ArText as="p" className="text-sm text-ink">
                        {readingResult.feedbackAr}
                      </ArText>
                    </div>
                  ) : null}

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      onClick={() => void handleGradeDrill("reading")}
                      disabled={gradingReading}
                      className="gap-2"
                    >
                      {gradingReading ? (
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                      )}
                      Check Reading Answers
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {/* Sub-Mode C: Listening Drills */}
            {practiceSubMode === "listening" && activeListeningDrill ? (
              <Card>
                <CardHeader className="border-b border-border/80 bg-surface-muted/35">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      {(ieltsData?.prompts.listening ?? []).map((ld) => (
                        <button
                          key={ld.id}
                          type="button"
                          onClick={() => {
                            setSelectedListeningId(ld.id);
                            setListeningAnswers({});
                            setListeningResult(null);
                            setRevealListeningScript(false);
                          }}
                          className={cn(
                            "min-h-10 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                            activeListeningDrill.id === ld.id
                              ? "border-primary bg-primary-soft text-primary"
                              : "border-border bg-surface text-ink-muted hover:text-ink",
                          )}
                        >
                          {ld.title}
                        </button>
                      ))}
                    </div>
                    <Badge variant="mono">
                      {activeListeningDrill.accent} ·{" "}
                      {activeListeningDrill.cefrLevel}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-6 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary-soft/35 p-4">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-ink">
                        Blind Listen First (Zero Subtitles)
                      </p>
                      <ArText as="p" className="text-xs text-ink-muted">
                        اسمع المقطع الأول من غير نص وحل الأسئلة، وبعدها افتح السكريبت لو حابب تتأكد من الكلمات السريعة.
                      </ArText>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <AudioButton
                        text={activeListeningDrill.audioScript}
                        accent={activeListeningDrill.accent}
                        label="Play IELTS Audio"
                        size="md"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setRevealListeningScript((prev) => !prev)
                        }
                        className="gap-1.5"
                      >
                        {revealListeningScript ? (
                          <>
                            <EyeOff className="size-3.5" aria-hidden="true" />
                            Hide Transcript
                          </>
                        ) : (
                          <>
                            <Eye className="size-3.5" aria-hidden="true" />
                            Reveal Transcript
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {revealListeningScript ? (
                    <div className="rounded-2xl border border-border bg-surface-muted/40 p-4">
                      <InteractiveText
                        text={activeListeningDrill.audioScript}
                        sourceType="ielts_listening"
                        className="text-sm"
                      />
                    </div>
                  ) : null}

                  <div className="space-y-4">
                    {activeListeningDrill.questions.map((q, idx) => {
                      const reviewed = listeningResult?.results.find(
                        (r) => r.questionId === q.id,
                      );
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-border bg-surface p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-semibold text-primary">
                              Q{idx + 1} · {q.type.toUpperCase()}
                            </span>
                            {reviewed ? (
                              <Badge
                                variant={
                                  reviewed.isCorrect ? "success" : "danger"
                                }
                              >
                                {reviewed.isCorrect ? "Correct" : "Missed"}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="text-sm font-medium text-ink">
                            {q.prompt}
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {q.options.map((opt) => {
                              const selected = listeningAnswers[q.id] === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() =>
                                    setListeningAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: opt,
                                    }))
                                  }
                                  className={cn(
                                    "min-h-11 cursor-pointer rounded-xl border px-3.5 py-2 text-left text-xs font-medium transition-colors",
                                    selected
                                      ? "border-primary bg-primary-soft text-primary"
                                      : "border-border bg-surface-muted/40 text-ink hover:border-border-strong",
                                  )}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {reviewed ? (
                            <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2 space-y-1">
                              <p className="text-xs font-semibold text-ink">
                                Answer: {reviewed.correctAnswer}
                              </p>
                              <ArText
                                as="p"
                                className="text-xs text-ink-muted"
                              >
                                {reviewed.explanationAr}
                              </ArText>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {listeningResult ? (
                    <div className="rounded-2xl border border-primary/30 bg-primary-soft/35 p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-lg font-bold text-ink">
                          Score: {listeningResult.score}/{listeningResult.total}
                        </span>
                        <Badge variant="primary">
                          Estimated Listening Band{" "}
                          {listeningResult.overallBand.toFixed(1)}
                        </Badge>
                      </div>
                      <ArText as="p" className="text-sm text-ink">
                        {listeningResult.feedbackAr}
                      </ArText>
                    </div>
                  ) : null}

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      onClick={() => void handleGradeDrill("listening")}
                      disabled={gradingListening}
                      className="gap-2"
                    >
                      {gradingListening ? (
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                      )}
                      Check Listening Answers
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </TabsContent>

          {/* ================================================================
              TAB 3: PLACEMENT & EF SET BENCHMARKS
             ================================================================ */}
          <TabsContent value="placement" className="space-y-5 pt-2">
            {/* Monthly Due Status Banner */}
            {dueInfo ? (
              <Card
                className={cn(
                  dueInfo.isDue
                    ? "border-accent/40 bg-accent-soft/45"
                    : "border-success/35 bg-success-soft/35",
                )}
              >
                <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "inline-flex size-10 shrink-0 items-center justify-center rounded-xl",
                        dueInfo.isDue
                          ? "bg-accent text-white"
                          : "bg-success text-white",
                      )}
                    >
                      <CalendarClock className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {dueInfo.isDue
                          ? `Monthly EF SET Benchmark Due${dueInfo.daysSinceLast !== null ? ` (${dueInfo.daysSinceLast} days since last test)` : ""}`
                          : `Benchmark up to date (${dueInfo.daysSinceLast ?? 0} days ago)`}
                      </p>
                      <ArText as="p" className="text-xs text-ink-muted">
                        {dueInfo.isDue
                          ? "عدّى أكتر من 30 يوم على آخر قياس! خُد Quick Check 15 دقيقة أو استورد شهادة EF SET جديدة عشان نحدث مستواك."
                          : "تقييمك الشهري متحدث! كمل تدريب وارجع قيس تاني الشهر الجاي."}
                      </ArText>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {/* Built-in Exam Modes */}
            {!activeExamSet ? (
              <div className="grid gap-4 md:grid-cols-3">
                {(benchmarksData?.questionSets ?? []).map((set) => (
                  <Card key={set.mode} interactive className="flex flex-col justify-between">
                    <CardHeader>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="mono">{set.durationMinutes} min</Badge>
                        <Badge variant="outline">
                          {set.questions.length} items
                        </Badge>
                      </div>
                      <CardTitle className="mt-1 text-base">
                        {set.title}
                      </CardTitle>
                      <CardDescription>
                        <ArText as="span" className="block text-xs">
                          {set.subtitleAr}
                        </ArText>
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <Button
                        type="button"
                        onClick={() => handleStartExam(set)}
                        className="w-full justify-between"
                      >
                        <span>Start Exam</span>
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              /* Active Exam Runner */
              <Card className="border-primary/35">
                <CardHeader className="border-b border-border/80 bg-primary-soft/30">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <Badge variant="primary">Active Assessment</Badge>
                      <CardTitle className="mt-1 text-xl">
                        {activeExamSet.title}
                      </CardTitle>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="mono" className="gap-1.5">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {formatClock(examTimerSec)}
                      </Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setActiveExamSet(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-6 pt-5">
                  {activeExamSet.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-border bg-surface p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">
                          Q{idx + 1} · {q.skill.toUpperCase()}
                        </span>
                        <Badge variant="outline">{q.cefrBand}</Badge>
                      </div>

                      {q.passageOrAudio ? (
                        q.skill === "listening" ? (
                          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-muted/45 px-3.5 py-2.5">
                            <AudioButton
                              text={q.passageOrAudio}
                              accent="US"
                              label="Play Listening Prompt"
                              size="sm"
                            />
                            <span className="text-xs text-ink-muted">
                              Listen carefully, then choose the best answer.
                            </span>
                          </div>
                        ) : (
                          <blockquote className="rounded-xl border-l-2 border-primary bg-surface-muted/40 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
                            {q.passageOrAudio}
                          </blockquote>
                        )
                      ) : null}

                      <p className="text-sm font-medium text-ink">{q.prompt}</p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt, optIdx) => {
                          const selected = examAnswers[q.id] === optIdx;
                          return (
                            <button
                              key={opt}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setExamAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: optIdx,
                                }))
                              }
                              className={cn(
                                "min-h-11 cursor-pointer rounded-xl border px-3.5 py-2 text-left text-xs font-medium transition-colors",
                                selected
                                  ? "border-primary bg-primary-soft text-primary"
                                  : "border-border bg-surface-muted/40 text-ink hover:border-border-strong",
                              )}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  {activeExamSet.includesWritingSample &&
                  activeExamSet.writingPrompt ? (
                    <div className="space-y-2 rounded-xl border border-border bg-surface-muted/35 p-4">
                      <label
                        htmlFor="benchmark-writing-sample"
                        className="text-sm font-semibold text-ink"
                      >
                        Optional Writing Sample (Boosts Accuracy)
                      </label>
                      <p className="text-xs text-ink-muted">
                        {activeExamSet.writingPrompt}
                      </p>
                      <Textarea
                        id="benchmark-writing-sample"
                        value={examWritingSample}
                        onChange={(e) => setExamWritingSample(e.target.value)}
                        placeholder="Write 2–4 natural sentences here..."
                        className="min-h-24"
                      />
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-ink-muted">
                      Answered {Object.keys(examAnswers).length} of{" "}
                      {activeExamSet.questions.length}
                    </span>
                    <Button
                      type="button"
                      onClick={() => void handleSubmitExam()}
                      disabled={submittingExam}
                      className="gap-2"
                    >
                      {submittingExam ? (
                        <Loader2
                          className="size-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Award className="size-4" aria-hidden="true" />
                      )}
                      Submit &amp; Compute EF SET Score
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Latest Exam Result Card */}
            {examOutcome ? (
              <Card className="border-success/35 bg-success-soft/25">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-xl">
                      {examOutcome.benchmark.title} Complete!
                    </CardTitle>
                    <Badge variant="primary" className="font-mono text-sm">
                      {examOutcome.benchmark.overallScore100}/100 ·{" "}
                      {examOutcome.mapping.cefrLevel} · IELTS{" "}
                      {examOutcome.mapping.ieltsBandEquiv.toFixed(1)}
                    </Badge>
                  </div>
                  <CardDescription>
                    {examOutcome.mapping.description} (
                    {examOutcome.breakdown.correctCount}/
                    {examOutcome.breakdown.totalQuestions} correct)
                  </CardDescription>
                </CardHeader>
                {examOutcome.breakdown.weakAreas.length > 0 ? (
                  <CardContent className="pt-0">
                    <p className="mb-1.5 text-xs font-semibold text-ink">
                      Topics to reinforce next:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {examOutcome.breakdown.weakAreas.map((area) => (
                        <Badge key={area} variant="accent">
                          {area}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                ) : null}
              </Card>
            ) : null}

            {/* Progress Timeline Chart + External Result Importer */}
            <div className="grid gap-5 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <BarChart3 className="size-4 text-primary" aria-hidden="true" />
                    Progress Timeline (Internal + External)
                  </CardTitle>
                  <CardDescription>
                    Click or focus any checkpoint to inspect score, CEFR tier,
                    and IELTS equivalent.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <BenchmarkTimelineChart benchmarks={benchmarks} />
                </CardContent>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <FileUp className="size-4 text-primary" aria-hidden="true" />
                    External Result Importer
                  </CardTitle>
                  <CardDescription>
                    Paste an EF SET certificate URL or upload a screenshot / PDF
                    from any English test.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={handleImportExternal}
                    className="flex flex-col gap-3.5"
                  >
                    <div className="space-y-1.5">
                      <label
                        htmlFor="efset-cert-url"
                        className="flex items-center gap-1.5 text-xs font-semibold text-ink"
                      >
                        <Link2 className="size-3.5 text-ink-muted" aria-hidden="true" />
                        EF SET Certificate URL
                      </label>
                      <Input
                        id="efset-cert-url"
                        type="url"
                        value={importUrl}
                        onChange={(e) => setImportUrl(e.target.value)}
                        placeholder="https://cert.efset.org/your-certificate"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="efset-cert-file"
                        className="text-xs font-semibold text-ink"
                      >
                        Or Upload Screenshot / PDF (Gemini Vision OCR)
                      </label>
                      <input
                        id="efset-cert-file"
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleFileChange}
                        className="block w-full cursor-pointer rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-3 py-2.5 text-xs text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-primary-soft file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
                      />
                      {importFileName ? (
                        <p className="text-[11px] font-medium text-primary">
                          Selected: {importFileName}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="efset-import-notes"
                        className="text-xs font-semibold text-ink"
                      >
                        Notes / Context{" "}
                        <span className="font-normal text-ink-muted">
                          (optional)
                        </span>
                      </label>
                      <Input
                        id="efset-import-notes"
                        value={importNotes}
                        onChange={(e) => setImportNotes(e.target.value)}
                        placeholder="e.g. EF SET 50m C1 — 68/100"
                      />
                    </div>

                    <Button
                      type="submit"
                      disabled={importingResult}
                      className="w-full gap-2"
                    >
                      {importingResult ? (
                        <>
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                          Extracting Score…
                        </>
                      ) : (
                        <>
                          <Sparkles className="size-4" aria-hidden="true" />
                          Import &amp; Sync Timeline
                        </>
                      )}
                    </Button>

                    {importNoteAr ? (
                      <ArText
                        as="p"
                        className="rounded-xl border border-success/30 bg-success-soft/45 px-3 py-2 text-xs text-ink"
                      >
                        {importNoteAr}
                      </ArText>
                    ) : null}
                  </form>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ================================================================
              TAB 4: BAND ESTIMATOR & TOP 3 GAPS
             ================================================================ */}
          <TabsContent value="estimator" className="space-y-5 pt-2">
            {bandEstimator ? (
              <Card className="border-primary/25 bg-gradient-to-br from-surface via-surface to-primary-soft/35">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <Badge variant="primary">IELTS Band Estimator</Badge>
                      <CardTitle className="mt-1 text-2xl">
                        Estimated Overall Band{" "}
                        {bandEstimator.overallBand.toFixed(1)}
                      </CardTitle>
                      <CardDescription>
                        Target Band {bandEstimator.targetBand.toFixed(1)} ·{" "}
                        {bandEstimator.gapToTarget > 0
                          ? `${bandEstimator.gapToTarget.toFixed(1)} band gap remaining`
                          : "Target band reached!"}
                      </CardDescription>
                    </div>
                    <Badge variant="mono" className="text-lg px-4 py-1.5">
                      {bandEstimator.overallBand.toFixed(1)} / 9.0
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {(
                      [
                        {
                          skill: "Reading",
                          band: bandEstimator.bySkill.reading,
                          action: () => {
                            setActiveTab("speaking");
                            setPracticeSubMode("reading");
                          },
                        },
                        {
                          skill: "Listening",
                          band: bandEstimator.bySkill.listening,
                          action: () => {
                            setActiveTab("speaking");
                            setPracticeSubMode("listening");
                          },
                        },
                        {
                          skill: "Writing",
                          band: bandEstimator.bySkill.writing,
                          action: () => setActiveTab("writing"),
                        },
                        {
                          skill: "Speaking",
                          band: bandEstimator.bySkill.speaking,
                          action: () => {
                            setActiveTab("speaking");
                            setPracticeSubMode("speaking");
                          },
                        },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.skill}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-ink">
                            {item.skill}
                          </span>
                          <span className="font-mono text-lg font-bold text-primary">
                            {item.band.toFixed(1)}
                          </span>
                        </div>
                        <Progress
                          value={item.band}
                          max={9}
                          label={`${item.skill} band`}
                        />
                        <button
                          type="button"
                          onClick={item.action}
                          className="text-left text-xs font-semibold text-primary hover:underline cursor-pointer"
                        >
                          Drill {item.skill} →
                        </button>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {/* Top 3 Actionable Gaps */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-semibold text-ink">
                  Top 3 Actionable Gaps (Weakness-First Coaching)
                </h2>
                <Badge variant="accent">Prioritized</Badge>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {(ieltsData?.topGaps ?? []).map((gap, idx) => (
                  <Card key={gap.id} className="flex flex-col justify-between">
                    <CardHeader>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="primary">#{idx + 1} Priority</Badge>
                        <Badge variant="outline" className="uppercase">
                          {gap.category}
                        </Badge>
                      </div>
                      <CardTitle className="mt-1 text-base">
                        {gap.title}
                      </CardTitle>
                    </CardHeader>

                    <CardContent className="space-y-3 pt-0">
                      <ArText
                        as="p"
                        className="text-xs leading-relaxed text-ink-muted"
                      >
                        {gap.summaryAr}
                      </ArText>

                      {gap.exampleMistakes.length > 0 ? (
                        <div className="space-y-1">
                          {gap.exampleMistakes.slice(0, 2).map((ex) => (
                            <p
                              key={ex}
                              className="truncate rounded-lg bg-surface-muted px-2.5 py-1 font-mono text-[11px] text-ink"
                            >
                              {ex}
                            </p>
                          ))}
                        </div>
                      ) : null}

                      {gap.route === "/ielts" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="soft"
                          onClick={() => setActiveTab("writing")}
                          className="w-full justify-between"
                        >
                          <span>{gap.recommendedAction}</span>
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Button>
                      ) : (
                        <Link
                          href={gap.route}
                          className="inline-flex min-h-10 w-full items-center justify-between rounded-xl border border-primary/25 bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                        >
                          <span className="truncate">{gap.recommendedAction}</span>
                          <ArrowRight
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        </Link>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            {/* Recent Graded Attempts */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Recent IELTS Attempts</CardTitle>
                <CardDescription>
                  Every Writing, Speaking, Reading, and Listening drill feeds your
                  live Band Estimator.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {(ieltsData?.attempts ?? []).length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    No IELTS attempts recorded yet — complete a Writing or
                    Speaking prompt to see your history here.
                  </p>
                ) : (
                  (ieltsData?.attempts ?? []).slice(0, 8).map((attempt) => (
                    <div
                      key={attempt.id}
                      className="flex flex-col gap-2 rounded-xl border border-border bg-surface-muted/35 p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="uppercase">
                            {attempt.section.replace("_", " ")}
                          </Badge>
                          <Badge variant="default" className="capitalize">
                            {attempt.track}
                          </Badge>
                          <span className="text-xs text-ink-muted">
                            {formatShortDate(attempt.createdAt)}
                          </span>
                        </div>
                        <p className="truncate text-sm font-semibold text-ink">
                          {attempt.prompt}
                        </p>
                        <ArText
                          as="p"
                          className="text-xs leading-relaxed text-ink-muted"
                        >
                          {attempt.feedbackAr}
                        </ArText>
                      </div>

                      <Badge
                        variant="primary"
                        className="shrink-0 self-start font-mono text-sm"
                      >
                        Band {attempt.bandScore.toFixed(1)}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
