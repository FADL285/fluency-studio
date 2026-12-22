"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  BookOpen,
  Bot,
  CalendarClock,
  GraduationCap,
  Mic,
  PenLine,
  Target,
  TrendingUp,
} from "lucide-react";
import { useStudioSession } from "@/components/layout/studio-session";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { IeltsTrack } from "@/lib/types/domain";
import {
  BenchmarksPayloadResponse,
  IeltsPayloadResponse,
  IeltsShared,
  IeltsTabKey,
} from "@/features/ielts/suite-types";
import { WritingTab } from "@/features/ielts/writing-tab";
import { PracticeTab } from "@/features/ielts/practice-tab";
import { PlacementTab } from "@/features/ielts/placement-tab";
import { EstimatorTab } from "@/features/ielts/estimator-tab";
import { useWritingStudio } from "@/features/ielts/use-writing-studio";
import { usePracticeDrills } from "@/features/ielts/use-practice-drills";
import { usePlacement } from "@/features/ielts/use-placement";
export type { IeltsTabKey } from "@/features/ielts/suite-types";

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

  const [track, setTrack] = React.useState<IeltsTrack>("general");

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

  const bandEstimator = ieltsData?.bandEstimator;
  const benchmarks = benchmarksData?.benchmarks ?? [];
  const dueInfo = benchmarksData?.dueInfo;

  const shared: IeltsShared = {
    ieltsData,
    setIeltsData,
    benchmarksData,
    setBenchmarksData,
    track,
    setTrack,
    loadAll,
    refreshSession,
    openAiTutor,
    setActiveTab,
    bandEstimator,
    benchmarks,
    dueInfo,
  };
  const writing = useWritingStudio(shared);
  const practice = usePracticeDrills(shared);
  const placement = usePlacement(shared);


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
            <WritingTab studio={writing} shared={shared} />
          </TabsContent>

          {/* ================================================================
              TAB 2: SPEAKING MOCK & READING / LISTENING DRILLS
             ================================================================ */}
          <TabsContent value="speaking" className="space-y-5 pt-2">
            <PracticeTab studio={practice} shared={shared} />
          </TabsContent>

          {/* ================================================================
              TAB 3: PLACEMENT & EF SET BENCHMARKS
             ================================================================ */}
          <TabsContent value="placement" className="space-y-5 pt-2">
            <PlacementTab studio={placement} shared={shared} />
          </TabsContent>

          {/* ================================================================
              TAB 4: BAND ESTIMATOR & TOP 3 GAPS
             ================================================================ */}
          <TabsContent value="estimator" className="space-y-5 pt-2">
            <EstimatorTab
              shared={shared}
              setPracticeSubMode={practice.setPracticeSubMode}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
