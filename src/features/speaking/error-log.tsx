"use client";

import * as React from "react";
import {
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  Flame,
  Loader2,
  Sparkles,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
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
import type { SpeakingSessionDto } from "@/lib/speaking/store";
import type {
  SpeakingCorrectionDto,
  WeakSoundRecordDto,
} from "@/lib/speaking/types";
import type { AccentPreference, CaptureResponse } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

export interface ErrorLogProps {
  activeSession?: SpeakingSessionDto | null;
  activeCorrections?: SpeakingCorrectionDto[] | null;
  detectedWeakSounds?: WeakSoundRecordDto[] | null;
  accent?: AccentPreference;
  refreshTrigger?: number;
}

const SEVERITY_META: Record<
  SpeakingCorrectionDto["severity"],
  { label: string; variant: "danger" | "accent" | "outline" }
> = {
  high: { label: "High Impact", variant: "danger" },
  medium: { label: "Natural Upgrade", variant: "accent" },
  low: { label: "Subtle Polish", variant: "outline" },
};

const ERROR_TYPE_LABELS: Record<SpeakingCorrectionDto["errorType"], string> = {
  grammar: "Grammar",
  phrasing: "Phrasing",
  vocab: "Vocabulary",
  pronunciation: "Pronunciation",
};

export function ErrorLog({
  activeSession = null,
  activeCorrections = null,
  detectedWeakSounds = null,
  accent = "US",
  refreshTrigger = 0,
}: ErrorLogProps) {
  const [sessions, setSessions] = React.useState<SpeakingSessionDto[]>([]);
  const [historyCorrections, setHistoryCorrections] = React.useState<
    SpeakingCorrectionDto[]
  >([]);
  const [loading, setLoading] = React.useState(true);
  const [filterType, setFilterType] = React.useState<
    "all" | SpeakingCorrectionDto["errorType"]
  >("all");
  const [savingMap, setSavingMap] = React.useState<Record<string, boolean>>({});
  const [savedOverrides, setSavedOverrides] = React.useState<
    Record<string, { saved: boolean; struggleCount?: number }>
  >({});

  React.useEffect(() => {
    let cancelled = false;

    async function loadHistory() {
      setLoading(true);
      try {
        const res = await fetch("/api/speaking/session");
        if (!res.ok) return;
        const data = (await res.json()) as {
          sessions?: SpeakingSessionDto[];
          corrections?: SpeakingCorrectionDto[];
        };
        if (cancelled) return;
        if (Array.isArray(data.sessions)) {
          setSessions(data.sessions);
        }
        if (Array.isArray(data.corrections)) {
          setHistoryCorrections(data.corrections);
        }
      } catch {
        // Keep previously loaded history on transient errors
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [refreshTrigger]);

  const displayedSession = activeSession ?? sessions[0] ?? null;

  const mergedCorrections = React.useMemo(() => {
    const map = new Map<string, SpeakingCorrectionDto>();
    for (const item of activeCorrections ?? []) {
      map.set(item.id, item);
    }
    for (const item of historyCorrections) {
      if (!map.has(item.id)) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  }, [activeCorrections, historyCorrections]);

  const filteredCorrections = React.useMemo(() => {
    if (filterType === "all") return mergedCorrections;
    return mergedCorrections.filter((item) => item.errorType === filterType);
  }, [mergedCorrections, filterType]);

  const handleAddToFlashcards = async (correction: SpeakingCorrectionDto) => {
    if (savingMap[correction.id]) return;

    setSavingMap((prev) => ({ ...prev, [correction.id]: true }));
    try {
      const response = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: correction.correctedSentence,
          type: "correction",
          register: "work_safe",
          region: accent,
          primaryMeaningAr: correction.explanationAr,
          nuanceAr: `بدل الجملة دي: "${correction.userSentence}"`,
          examples: [
            {
              sentenceEn: correction.correctedSentence,
              meaningAr: correction.explanationAr,
              contextTag: "everyday",
            },
          ],
          cefrLevel: displayedSession?.cefrEstimate ?? "B2",
          tags: ["speaking", "correction", correction.errorType],
          sourceType: "speaking",
          contextSentence: `What you said: "${correction.userSentence}" → Native speaker: "${correction.correctedSentence}"`,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | CaptureResponse
        | { error?: string }
        | null;

      if (!response.ok || !body || !("item" in body)) {
        toast.error(
          (body && "error" in body && body.error) ||
            "Could not save this phrase to flashcards.",
        );
        return;
      }

      setSavedOverrides((prev) => ({
        ...prev,
        [correction.id]: {
          saved: true,
          struggleCount: body.item.lookupStruggleCount,
        },
      }));

      toast.success(
        body.status === "deduplicated"
          ? body.toastMessage ||
              "Already in your vault — boosted FSRS review priority!"
          : "Added to FSRS Flashcards! You'll review this native upgrade soon.",
      );
      window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
    } catch {
      toast.error("Network error while adding to flashcards.");
    } finally {
      setSavingMap((prev) => ({ ...prev, [correction.id]: false }));
    }
  };

  return (
    <section aria-labelledby="native-upgrade-heading" className="space-y-4">
      <Card className="border-border bg-surface">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <Badge variant="primary" className="gap-1">
                <Sparkles className="size-3" aria-hidden="true" />
                Native Upgrade Report
              </Badge>
              <CardTitle id="native-upgrade-heading" className="text-xl">
                Post-Session Error Log &amp; Native Phrasing
              </CardTitle>
              <CardDescription>
                Compare what you said against natural native phrasing and push
                upgrades straight into your FSRS review deck.
              </CardDescription>
            </div>

            {displayedSession ? (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="mono" className="px-3 py-1">
                  CEFR {displayedSession.cefrEstimate}
                </Badge>
                <Badge variant="accent" className="px-3 py-1">
                  Est. IELTS {displayedSession.estimatedBand.toFixed(1)}
                </Badge>
              </div>
            ) : null}
          </div>
        </CardHeader>

        {displayedSession ? (
          <CardContent className="space-y-3 pt-0">
            <div className="rounded-xl border border-primary/20 bg-primary-soft/45 p-3.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span className="font-medium text-ink">
                  Latest session: {displayedSession.topic}
                </span>
                <span>
                  {displayedSession.accent} Accent ·{" "}
                  {Math.max(1, Math.round(displayedSession.durationSec / 60))}m
                </span>
              </div>
              <ArText as="p" className="text-sm text-ink">
                {displayedSession.feedbackAr}
              </ArText>
            </div>

            {detectedWeakSounds && detectedWeakSounds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-muted/50 p-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                  <Volume2 className="size-3.5 text-primary" aria-hidden="true" />
                  Sounds flagged this session:
                </span>
                {detectedWeakSounds.map((ws) => (
                  <Badge key={ws.id} variant="accent">
                    {ws.phonemeOrPattern} ({ws.exampleWord})
                  </Badge>
                ))}
              </div>
            ) : null}
          </CardContent>
        ) : null}
      </Card>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter corrections by type"
        >
          {(
            [
              { value: "all", label: "All" },
              { value: "grammar", label: "Grammar" },
              { value: "phrasing", label: "Phrasing" },
              { value: "vocab", label: "Vocab" },
              { value: "pronunciation", label: "Pronunciation" },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setFilterType(option.value)}
              className={cn(
                "inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors [@media(pointer:coarse)]:min-h-11",
                filterType === option.value
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-medium text-ink-muted">
          {filteredCorrections.length}{" "}
          {filteredCorrections.length === 1 ? "upgrade" : "upgrades"}
        </span>
      </div>

      {/* Corrections List */}
      {loading && mergedCorrections.length === 0 ? (
        <div className="space-y-3">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-44 rounded-2xl border border-border bg-surface-muted motion-safe:animate-pulse"
            />
          ))}
        </div>
      ) : filteredCorrections.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-8 text-center">
            <p className="text-sm font-medium text-ink">
              No upgrades in this category yet.
            </p>
            <ArText as="p" className="mt-1 text-sm text-ink-muted">
              اعمل محادثة مع الكوتش واختم الجلسة، وهنطلعلك هنا مقارنة واضحة بين كلامك والصياغة الطبيعية لأهل اللغة.
            </ArText>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3.5">
          {filteredCorrections.map((correction) => {
            const severityMeta = SEVERITY_META[correction.severity];
            const override = savedOverrides[correction.id];
            const isSaved = override?.saved ?? Boolean(correction.savedToFsrs);
            const struggleCount = override?.struggleCount ?? 0;
            const isSaving = Boolean(savingMap[correction.id]);

            return (
              <Card
                key={correction.id}
                className="overflow-hidden border-border bg-surface"
              >
                <CardContent className="space-y-3.5 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={severityMeta.variant}>
                        {severityMeta.label}
                      </Badge>
                      <Badge variant="default">
                        {ERROR_TYPE_LABELS[correction.errorType]}
                      </Badge>
                      {isSaved ? (
                        <Badge variant="success" className="gap-1">
                          <BookmarkCheck className="size-3" aria-hidden="true" />
                          In FSRS Vault
                          {struggleCount > 0 ? ` · Struggle ×${struggleCount}` : ""}
                        </Badge>
                      ) : null}
                    </div>

                    <AudioButton
                      text={correction.correctedSentence}
                      accent={accent}
                      label="Hear native"
                      size="sm"
                      variant="soft"
                    />
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-danger/25 bg-danger-soft/45 p-3.5">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold tracking-wide text-danger uppercase">
                          What you said
                        </span>
                      </div>
                      <EnText
                        as="p"
                        className="text-sm font-medium leading-relaxed text-ink/90"
                      >
                        &ldquo;{correction.userSentence}&rdquo;
                      </EnText>
                    </div>

                    <div className="rounded-xl border border-primary/25 bg-primary-soft/50 p-3.5">
                      <div className="mb-1.5 flex items-center gap-1.5">
                        <ArrowRight
                          className="size-3.5 text-primary"
                          aria-hidden="true"
                        />
                        <span className="text-[11px] font-semibold tracking-wide text-primary uppercase">
                          How a native speaker says it
                        </span>
                      </div>
                      <InteractiveText
                        text={correction.correctedSentence}
                        sourceType="speaking"
                        className="text-sm font-semibold leading-relaxed text-ink [&_p]:m-0"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    <ArText as="p" className="text-sm text-ink-muted">
                      {correction.explanationAr}
                    </ArText>

                    <Button
                      type="button"
                      variant={isSaved ? "secondary" : "primary"}
                      size="sm"
                      disabled={isSaving}
                      onClick={() => handleAddToFlashcards(correction)}
                      className="shrink-0"
                    >
                      {isSaving ? (
                        <>
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          Saving…
                        </>
                      ) : isSaved ? (
                        <>
                          <Flame
                            className="size-3.5 text-accent"
                            aria-hidden="true"
                          />
                          Boost Priority (+Struggle)
                        </>
                      ) : (
                        <>
                          <BookmarkPlus
                            className="size-3.5"
                            aria-hidden="true"
                          />
                          Add to Flashcards
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
